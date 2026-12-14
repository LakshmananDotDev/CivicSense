import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Modal } from './ui/modal';
import { cn } from '../lib/utils';
import { type Crew, type Specialty, SPECIALTY_LABEL, hours, rupees } from '../lib/resources';

interface WardBudget { wardId: string; wardName: string; monthlyBudget: number | null; committed: number }

const SPECIALTIES = Object.keys(SPECIALTY_LABEL) as Specialty[];
const field = 'mt-1 h-10 w-full rounded-xl border border-slate-300 bg-surface px-3 text-[14px] text-slate-900';

/** Admin tab: field crews per ward and each ward's monthly work budget. */
export function AdminResources() {
  const [crews, setCrews] = useState<Crew[]>([]);
  const [budgets, setBudgets] = useState<WardBudget[]>([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Partial<Crew> | null>(null);
  const [budgetDraft, setBudgetDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [c, b] = await Promise.all([api.get<Crew[]>('/admin/crews'), api.get<WardBudget[]>('/admin/budgets')]);
      setCrews(c.data);
      setBudgets(b.data);
      setBudgetDraft(Object.fromEntries(b.data.map((w) => [w.wardId, w.monthlyBudget == null ? '' : String(w.monthlyBudget)])));
      setError('');
    } catch (e: any) {
      setError(e?.response?.data?.message || 'Could not load crews and budgets.');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const saveCrew = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      const body = { wardId: editing.wardId, name: editing.name, specialty: editing.specialty, hoursPerDay: Number(editing.hoursPerDay), active: editing.active ?? true };
      if (editing.id) await api.put(`/admin/crews/${editing.id}`, body);
      else await api.post('/admin/crews', body);
      setEditing(null);
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.message || 'Could not save the crew.');
    } finally {
      setBusy(false);
    }
  };

  const saveBudget = async (wardId: string) => {
    const raw = budgetDraft[wardId]?.trim();
    try {
      await api.put(`/admin/wards/${wardId}/budget`, { monthlyBudget: raw ? Number(raw) : null });
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.message || 'Could not save the budget.');
    }
  };

  const byWard = budgets.map((w) => ({ ...w, crews: crews.filter((c) => c.wardId === w.wardId) }));

  return (
    <div className="space-y-6">
      {error && <div role="alert" className="rounded-2xl bg-high/[0.07] px-5 py-3 text-[13px] text-high-text">{error}</div>}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Crews &amp; budgets</CardTitle>
            <CardDescription>Field crews available to each ward, and the monthly money for field work (labour + materials).</CardDescription>
          </div>
          <Button onClick={() => setEditing({ wardId: budgets[0]?.wardId, specialty: 'ROADS', hoursPerDay: 8, active: true, name: '' })}>Add crew</Button>
        </CardHeader>
        <CardContent className="space-y-5">
          {byWard.map((w) => {
            const pct = w.monthlyBudget ? Math.min(100, (w.committed / w.monthlyBudget) * 100) : 0;
            return (
              <div key={w.wardId} className="rounded-2xl bg-slate-50 p-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="text-[16px] font-semibold text-slate-900">{w.wardName}</div>
                    <div className="text-[12px] text-slate-500">{rupees(w.committed)} booked this month</div>
                  </div>
                  <div className="flex items-end gap-2">
                    <label className="text-[12px] font-medium text-slate-600">Monthly budget (₹)
                      <input type="number" min={0} step={1000} value={budgetDraft[w.wardId] ?? ''} placeholder="No limit"
                             onChange={(e) => setBudgetDraft((d) => ({ ...d, [w.wardId]: e.target.value }))}
                             className={cn(field, 'w-36')} />
                    </label>
                    <Button variant="outline" size="sm" className="mb-1" onClick={() => saveBudget(w.wardId)}>Save</Button>
                  </div>
                </div>
                {w.monthlyBudget != null && (
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200/70">
                    <div className={cn('h-full', w.committed > w.monthlyBudget ? 'bg-high' : 'bg-accent')} style={{ width: `${pct}%` }} />
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {w.crews.length === 0 && <span className="text-[13px] text-slate-500">No crews yet.</span>}
                  {w.crews.map((c) => (
                    <button key={c.id} onClick={() => setEditing(c)}
                            className={cn('rounded-xl bg-surface px-3 py-2 text-left shadow-sm hover:shadow-md transition-all', !c.active && 'opacity-50')}>
                      <div className="text-[13px] font-medium text-slate-900">{c.name}</div>
                      <div className="text-[11px] text-slate-500">{SPECIALTY_LABEL[c.specialty]} · {hours(c.hoursPerDay)}/day{!c.active && ' · inactive'}</div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Modal isOpen={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit crew' : 'Add crew'}>
        {editing && (
          <div className="space-y-4">
            <label className="block text-[13px] font-medium text-slate-600">Name
              <input className={field} value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Roads Crew B" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-[13px] font-medium text-slate-600">Ward
                <select className={cn(field, 'select-chevron pr-9')} value={editing.wardId} onChange={(e) => setEditing({ ...editing, wardId: e.target.value })}>
                  {budgets.map((w) => <option key={w.wardId} value={w.wardId}>{w.wardName}</option>)}
                </select>
              </label>
              <label className="block text-[13px] font-medium text-slate-600">Type of work
                <select className={cn(field, 'select-chevron pr-9')} value={editing.specialty} onChange={(e) => setEditing({ ...editing, specialty: e.target.value as Specialty })}>
                  {SPECIALTIES.map((s) => <option key={s} value={s}>{SPECIALTY_LABEL[s]}</option>)}
                </select>
              </label>
              <label className="block text-[13px] font-medium text-slate-600">Working hours per day
                <input type="number" min={1} max={16} step={0.5} className={field} value={editing.hoursPerDay ?? ''} onChange={(e) => setEditing({ ...editing, hoursPerDay: Number(e.target.value) })} />
              </label>
              <label className="flex items-center gap-2 self-end pb-2 text-[13px] font-medium text-slate-600">
                <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={editing.active ?? true} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} />
                Active
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
              <Button disabled={busy || !editing.name?.trim() || !editing.wardId} onClick={saveCrew}>{busy ? 'Saving…' : 'Save crew'}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
