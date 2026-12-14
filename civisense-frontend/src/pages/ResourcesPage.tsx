import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, Check, ChevronRight, Hammer, Inbox, RefreshCw, Sparkles, Users, Wallet } from 'lucide-react';
import { api } from '../lib/api';
import { Card, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Modal } from '../components/ui/modal';
import { cn } from '../lib/utils';
import {
  type Assignment, type Budget, type Crew, type Overview, type Plan, type Priority,
  PRIORITY_META, SPECIALTY_LABEL, STATUS_LABEL, dayLabel, hours, rupees,
} from '../lib/resources';

function errorText(e: any, fallback: string) {
  return e?.response?.data?.message || fallback;
}

function PriorityBadge({ p, danger }: { p: Priority | null; danger?: boolean }) {
  const meta = PRIORITY_META[p ?? 'NEEDS_REVIEW'];
  return (
    <span className="inline-flex items-center gap-1">
      {danger && <AlertTriangle className="h-3.5 w-3.5 text-high" aria-label="Immediate danger" />}
      <Badge variant={meta.badge}>{meta.label}</Badge>
    </span>
  );
}

/** Horizontal bar: booked hours (solid) + proposed hours (striped) out of the crew's day. */
function CapacityBar({ booked, proposed = 0, total }: { booked: number; proposed?: number; total: number }) {
  const b = Math.min(100, (booked / total) * 100);
  const p = Math.min(100 - b, (proposed / total) * 100);
  const full = booked + proposed >= total - 1e-9;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70 flex">
      <div className={cn('h-full', full ? 'bg-medium' : 'bg-accent')} style={{ width: `${b}%` }} />
      {p > 0 && (
        <div
          className="h-full bg-gold"
          style={{ width: `${p}%`, backgroundImage: 'repeating-linear-gradient(45deg, transparent 0 3px, rgb(255 255 255 / 0.35) 3px 6px)' }}
        />
      )}
    </div>
  );
}

function BudgetMeter({ budget, showProposed }: { budget: Budget; showProposed?: boolean }) {
  if (budget.monthly == null) {
    return <p className="text-[13px] text-slate-500">No monthly budget set. {rupees(budget.committed)} booked in {budget.month}.</p>;
  }
  const total = budget.monthly || 1;
  const used = Math.min(100, (budget.committed / total) * 100);
  const prop = showProposed ? Math.min(100 - used, (budget.proposed / total) * 100) : 0;
  const after = budget.committed + (showProposed ? budget.proposed : 0);
  const over = after > budget.monthly;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="text-slate-600">
          <span className="font-semibold text-slate-900">{rupees(after)}</span> of {rupees(budget.monthly)}
          {showProposed && budget.proposed > 0 && <span className="text-slate-500"> (incl. {rupees(budget.proposed)} in this plan)</span>}
        </span>
        <span className={cn('font-medium', over ? 'text-high-text' : 'text-slate-500')}>
          {over ? `${rupees(after - budget.monthly)} over` : `${rupees(budget.monthly - after)} left`}
        </span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200/70 flex">
        <div className={cn('h-full', over ? 'bg-high' : 'bg-accent')} style={{ width: `${used}%` }} />
        {prop > 0 && <div className={cn('h-full', over ? 'bg-high/60' : 'bg-gold')} style={{ width: `${prop}%` }} />}
      </div>
    </div>
  );
}

function Tile({ icon: Icon, label, value, hint, tone }: { icon: React.ElementType; label: string; value: React.ReactNode; hint: string; tone?: 'red' | 'gold' }) {
  return (
    <div className="rounded-2xl bg-surface p-5 shadow-sm">
      <div className="flex items-center gap-2 text-[13px] font-medium text-slate-500"><Icon className="h-4 w-4" />{label}</div>
      <div className={cn('mt-1.5 text-[28px] font-semibold tracking-[-0.02em]', tone === 'red' ? 'text-high-text' : tone === 'gold' ? 'text-gold-text' : 'text-slate-900')}>{value}</div>
      <div className="text-[12px] text-slate-500">{hint}</div>
    </div>
  );
}

export function ResourcesPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [booking, setBooking] = useState(false);
  const [active, setActive] = useState<Assignment | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<Overview>('/officer/resources');
      setData(res.data);
      setError('');
    } catch (e) {
      setError(errorText(e, 'Could not load crews and schedule.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openPlan = async () => {
    setPlanLoading(true);
    try {
      const res = await api.get<Plan>('/officer/resources/plan');
      setPlan(res.data);
      setSelected(new Set(res.data.proposals.map((p) => p.complaintId)));
    } catch (e) {
      setError(errorText(e, 'Could not build a plan.'));
    } finally {
      setPlanLoading(false);
    }
  };

  const confirmPlan = async () => {
    if (!plan) return;
    setBooking(true);
    try {
      const res = await api.post<Overview>('/officer/resources/plan/confirm', { complaintIds: [...selected] });
      setData(res.data);
      setNotice(`${selected.size} job${selected.size === 1 ? '' : 's'} booked.`);
      setPlan(null);
    } catch (e) {
      setError(errorText(e, 'Could not book the plan.'));
    } finally {
      setBooking(false);
    }
  };

  // Plan preview: with only some proposals ticked, show the bars/budget for just those.
  const planView = useMemo(() => {
    if (!plan) return null;
    const chosen = plan.proposals.filter((p) => selected.has(p.complaintId));
    const proposed = new Map<string, number>();
    for (const p of chosen) proposed.set(`${p.crewId}|${p.workDate}`, (proposed.get(`${p.crewId}|${p.workDate}`) ?? 0) + p.hours);
    const crews = plan.crews.map((c) => ({ ...c, days: c.days.map((d) => ({ ...d, proposedHours: proposed.get(`${c.id}|${d.date}`) ?? 0 })) }));
    return { crews, budget: { ...plan.budget, proposed: chosen.reduce((s, p) => s + p.cost, 0) } };
  }, [plan, selected]);

  const stats = useMemo(() => {
    if (!data) return null;
    const capacity = data.crews.filter((c) => c.active).reduce((s, c) => s + c.hoursPerDay * data.days.length, 0);
    const booked = data.crews.reduce((s, c) => s + c.days.reduce((t, d) => t + d.bookedHours, 0), 0);
    const late = data.assignments.filter((a) => a.late).length;
    const open = data.assignments.filter((a) => a.status === 'PLANNED' || a.status === 'IN_PROGRESS').length;
    return { capacity, booked, late, open };
  }, [data]);

  const cellJobs = (crewId: string, date: string) =>
    (data?.assignments ?? []).filter((a) => a.crewId === crewId && a.workDate === date);
  const lateJobs = (data?.assignments ?? []).filter((a) => a.late);

  return (
    <div className="mx-auto px-5 py-10 max-w-7xl animate-fade-up">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Resources</h1>
          <p className="page-subtitle">Field crews, their schedule for the next {data?.days.length ?? 3} days, and this month's budget.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-surface px-4 text-[13px] font-medium text-slate-700 shadow-sm hover:text-slate-900 active:scale-[0.97] transition-all"
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
          </button>
          <Button onClick={openPlan} disabled={planLoading || !data}>
            <Sparkles className="h-4 w-4" /> {planLoading ? 'Planning…' : 'Plan crew work'}
          </Button>
        </div>
      </div>

      {error && <div role="alert" className="mb-6 rounded-2xl bg-high/[0.07] px-5 py-3 text-[13px] text-high-text">{error}</div>}
      {notice && (
        <div role="status" className="mb-6 flex items-center justify-between rounded-2xl bg-low/12 px-5 py-3 text-[13px] text-low-text">
          <span className="flex items-center gap-2"><Check className="h-4 w-4" />{notice}</span>
          <button onClick={() => setNotice('')} className="font-medium hover:underline">Dismiss</button>
        </div>
      )}

      {data && stats && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
            <Tile icon={Users} label="Crew time booked" value={`${Math.round((stats.booked / (stats.capacity || 1)) * 100)}%`} hint={`${hours(stats.booked)} of ${hours(stats.capacity)} over ${data.days.length} days`} />
            <Tile icon={Hammer} label="Jobs booked" value={stats.open} hint="Planned or in progress" />
            <Tile icon={Inbox} label="Waiting for a crew" value={data.unallocatedCount} hint="Open reports not yet booked" tone={data.unallocatedCount ? 'gold' : undefined} />
            <Tile icon={CalendarClock} label="Running late" value={stats.late} hint="Booked day has passed" tone={stats.late ? 'red' : undefined} />
          </div>

          <Card className="mb-6">
            <div className="p-5">
              <div className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-slate-900"><Wallet className="h-4 w-4 text-slate-500" /> Budget · {data.budget.month}</div>
              <BudgetMeter budget={data.budget} />
            </div>
          </Card>

          {lateJobs.length > 0 && (
            <div className="mb-6 rounded-2xl bg-high/[0.07] p-5">
              <div className="mb-2 text-[14px] font-semibold text-high-text">Booked work that is running late</div>
              <ul className="space-y-1.5">
                {lateJobs.map((a) => (
                  <li key={a.id}>
                    <button onClick={() => setActive(a)} className="text-left text-[13px] text-slate-700 hover:text-slate-900">
                      <span className="font-medium">{a.crewName}</span> · was due {dayLabel(a.workDate)} · {a.summary}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Schedule board */}
          <Card className="overflow-hidden">
            <CardHeader className="border-b border-slate-200/70 py-4">
              <CardTitle className="text-[17px] flex items-center gap-2"><CalendarClock className="h-4 w-4 text-slate-400" /> Crew schedule</CardTitle>
            </CardHeader>
            {data.crews.length === 0 ? (
              <p className="p-8 text-center text-[14px] text-slate-500">No crews in your ward yet. An administrator can add them in the Admin panel.</p>
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[760px]">
                  <div className="grid border-b border-slate-200/70 bg-slate-50/60 text-[12px] font-semibold uppercase tracking-[0.03em] text-slate-500"
                       style={{ gridTemplateColumns: `220px repeat(${data.days.length}, minmax(0, 1fr))` }}>
                    <div className="px-5 py-2.5">Crew</div>
                    {data.days.map((d) => <div key={d} className="px-3 py-2.5">{dayLabel(d)}</div>)}
                  </div>
                  {data.crews.map((crew) => (
                    <div key={crew.id} className={cn('grid border-b border-slate-200/60 last:border-0', !crew.active && 'opacity-50')}
                         style={{ gridTemplateColumns: `220px repeat(${data.days.length}, minmax(0, 1fr))` }}>
                      <div className="px-5 py-4">
                        <div className="text-[14px] font-semibold text-slate-900">{crew.name}</div>
                        <div className="text-[12px] text-slate-500">{SPECIALTY_LABEL[crew.specialty]} · {hours(crew.hoursPerDay)}/day{!crew.active && ' · inactive'}</div>
                      </div>
                      {crew.days.map((d) => {
                        const jobs = cellJobs(crew.id, d.date);
                        return (
                          <div key={d.date} className="border-l border-slate-200/60 px-3 py-3 space-y-2">
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span>{hours(d.bookedHours)} / {hours(crew.hoursPerDay)}</span>
                            </div>
                            <CapacityBar booked={d.bookedHours} total={crew.hoursPerDay} />
                            {jobs.map((a) => (
                              <button
                                key={a.id}
                                onClick={() => setActive(a)}
                                className={cn(
                                  'w-full rounded-xl bg-surface px-2.5 py-2 text-left shadow-sm ring-1 ring-slate-900/[0.05] hover:shadow-md transition-all border-l-[3px]',
                                  a.status === 'DONE' && 'opacity-60'
                                )}
                                style={{ borderLeftColor: PRIORITY_META[a.priority ?? 'NEEDS_REVIEW'].color }}
                              >
                                <div className="line-clamp-2 text-[12px] font-medium leading-snug text-slate-800">{a.summary}</div>
                                <div className="mt-1 text-[11px] text-slate-500">
                                  {hours(a.estimatedHours)} · {a.status === 'PLANNED' ? rupees(a.estimatedCost) : STATUS_LABEL[a.status]}
                                </div>
                              </button>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
          <p className="mt-3 text-[12px] text-slate-500">
            The planner is rule-based: it books reports in ranking order, to the earliest day a crew of the right kind has time,
            and defers non-urgent work that would go over budget. Job sizes come from the AI's analysis when available.
          </p>
        </>
      )}

      {loading && !data && <div className="h-64 rounded-2xl bg-surface shadow-sm animate-pulse" />}

      {/* Plan preview */}
      <Modal isOpen={!!plan} onClose={() => setPlan(null)} title="Suggested crew plan" className="max-w-3xl max-h-[88vh] overflow-y-auto">
        {plan && planView && (
          <div className="space-y-6">
            <div className="rounded-2xl bg-slate-50 p-4">
              <BudgetMeter budget={planView.budget} showProposed />
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {planView.crews.filter((c) => c.active).map((c) => (
                <div key={c.id} className="rounded-xl bg-slate-50 px-3 py-2">
                  <div className="text-[12px] font-semibold text-slate-800">{c.name}</div>
                  <div className="mt-1.5 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${c.days.length}, minmax(0, 1fr))` }}>
                    {c.days.map((d) => (
                      <div key={d.date}>
                        <div className="mb-1 text-[10px] text-slate-500">{dayLabel(d.date)}</div>
                        <CapacityBar booked={d.bookedHours} proposed={d.proposedHours} total={c.hoursPerDay} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <section>
              <h3 className="mb-2 text-[15px] font-semibold text-slate-900">To book ({plan.proposals.length})</h3>
              {plan.proposals.length === 0 && <p className="text-[13px] text-slate-500">Nothing new can be booked right now.</p>}
              <ul className="space-y-2">
                {plan.proposals.map((p) => {
                  const on = selected.has(p.complaintId);
                  return (
                    <li key={p.complaintId}>
                      <label className={cn('flex cursor-pointer gap-3 rounded-2xl p-3.5 ring-1 transition-all', on ? 'bg-surface ring-accent/30 shadow-sm' : 'bg-slate-50 ring-transparent opacity-70')}>
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 accent-[var(--color-accent)]"
                          checked={on}
                          onChange={() => setSelected((s) => { const n = new Set(s); n.has(p.complaintId) ? n.delete(p.complaintId) : n.add(p.complaintId); return n; })}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[12px] font-semibold text-slate-400">#{p.order}</span>
                            <PriorityBadge p={p.priority} danger={p.immediateDanger} />
                            <span className="text-[13px] font-semibold text-slate-900">{p.crewName} · {dayLabel(p.workDate)}</span>
                            <span className="text-[12px] text-slate-500">{hours(p.hours)} · {rupees(p.cost)}</span>
                            {p.overBudget && <Badge variant="priorityHigh">Over budget</Badge>}
                          </div>
                          <div className="mt-1 text-[13px] text-slate-700 line-clamp-2">{p.summary}</div>
                          <div className="mt-1 text-[12px] leading-relaxed text-slate-500">{p.reason}</div>
                          {p.resourcesNeeded && <div className="mt-1 text-[12px] text-slate-500"><span className="font-medium text-slate-600">Needs:</span> {p.resourcesNeeded}</div>}
                        </div>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>

            {plan.backlog.length > 0 && (
              <section>
                <h3 className="mb-2 text-[15px] font-semibold text-slate-900">Can't be booked yet ({plan.backlog.length})</h3>
                <ul className="space-y-2">
                  {plan.backlog.map((b) => (
                    <li key={b.complaintId} className="rounded-2xl bg-medium/[0.08] p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12px] font-semibold text-slate-400">#{b.order}</span>
                        <PriorityBadge p={b.priority} danger={b.immediateDanger} />
                        <span className="text-[12px] text-slate-500">{hours(b.hours)} · {rupees(b.cost)}</span>
                      </div>
                      <div className="mt-1 text-[13px] text-slate-700 line-clamp-2">{b.summary}</div>
                      <div className="mt-1 text-[12px] font-medium text-medium-text">{b.reason}</div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="sticky -bottom-7 -mx-7 -mb-7 flex items-center justify-between gap-3 border-t border-slate-200/70 bg-surface px-7 py-4">
              <span className="text-[13px] text-slate-500">Nothing is booked until you confirm.</span>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setPlan(null)}>Cancel</Button>
                <Button onClick={confirmPlan} disabled={booking || selected.size === 0}>
                  {booking ? 'Booking…' : `Book ${selected.size} job${selected.size === 1 ? '' : 's'}`}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* One booking */}
      <AssignmentModal
        assignment={active}
        crews={data?.crews ?? []}
        days={data?.days ?? []}
        onClose={() => setActive(null)}
        onSaved={(o, msg) => { setData(o); setActive(null); setNotice(msg); }}
      />
    </div>
  );
}

function AssignmentModal({ assignment, crews, days, onClose, onSaved }: {
  assignment: Assignment | null; crews: Crew[]; days: string[];
  onClose: () => void; onSaved: (o: Overview, msg: string) => void;
}) {
  const [crewId, setCrewId] = useState('');
  const [day, setDay] = useState('');
  const [hrs, setHrs] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (assignment) {
      setCrewId(assignment.crewId);
      setDay(days.includes(assignment.workDate) ? assignment.workDate : days[0] ?? assignment.workDate);
      setHrs(String(assignment.estimatedHours));
      setErr('');
    }
  }, [assignment, days]);

  if (!assignment) return null;
  const editable = assignment.status === 'PLANNED' || assignment.status === 'IN_PROGRESS';
  const ward = crews.find((c) => c.id === assignment.crewId)?.wardId;
  const choices = crews.filter((c) => c.active && c.wardId === ward);

  const run = async (fn: () => Promise<{ data: Overview }>, msg: string) => {
    setBusy(true);
    setErr('');
    try {
      const res = await fn();
      onSaved(res.data, msg);
    } catch (e) {
      setErr(errorText(e, 'Could not save.'));
    } finally {
      setBusy(false);
    }
  };

  const status = (s: 'IN_PROGRESS' | 'DONE' | 'CANCELLED', msg: string) =>
    run(() => api.post(`/officer/assignments/${assignment.id}/status`, { status: s }), msg);

  return (
    <Modal isOpen onClose={onClose} title={assignment.crewName} className="max-w-xl max-h-[88vh] overflow-y-auto">
      <div className="space-y-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <PriorityBadge p={assignment.priority} danger={assignment.immediateDanger} />
            <Badge variant="secondary">{STATUS_LABEL[assignment.status]}</Badge>
            <span className="text-[13px] text-slate-500">{dayLabel(assignment.workDate)} · {hours(assignment.estimatedHours)} · {rupees(assignment.estimatedCost)}</span>
          </div>
          <p className="mt-2 text-[14px] text-slate-800">{assignment.summary}</p>
          {assignment.reason && <p className="mt-2 rounded-xl bg-slate-50 p-3 text-[12px] leading-relaxed text-slate-600"><span className="font-semibold text-slate-700">Why this booking: </span>{assignment.reason}</p>}
          <Link to={`/dashboard/complaints/${assignment.complaintId}`} className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-accent-text hover:underline">
            Open report <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {editable && (
          <>
            <div className="flex flex-wrap gap-2">
              {assignment.status === 'PLANNED' && (
                <Button variant="secondary" disabled={busy} onClick={() => status('IN_PROGRESS', 'Marked in progress.')}>Start work</Button>
              )}
              <Button disabled={busy} onClick={() => status('DONE', 'Marked done: the report is now resolved.')}><Check className="h-4 w-4" /> Mark done</Button>
              <Button variant="ghost" className="text-high-text" disabled={busy} onClick={() => status('CANCELLED', 'Booking cancelled: the report is back in the queue.')}>Cancel booking</Button>
            </div>

            <div className="rounded-2xl bg-slate-50 p-4">
              <div className="mb-3 text-[14px] font-semibold text-slate-900">Move or resize</div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-[12px] font-medium text-slate-600">Crew
                  <select value={crewId} onChange={(e) => setCrewId(e.target.value)} className="select-chevron mt-1 h-10 w-full rounded-xl border border-slate-300 bg-surface px-3 pr-9 text-[13px] text-slate-900">
                    {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="text-[12px] font-medium text-slate-600">Day
                  <select value={day} onChange={(e) => setDay(e.target.value)} className="select-chevron mt-1 h-10 w-full rounded-xl border border-slate-300 bg-surface px-3 pr-9 text-[13px] text-slate-900">
                    {days.map((d) => <option key={d} value={d}>{dayLabel(d)}</option>)}
                  </select>
                </label>
                <label className="text-[12px] font-medium text-slate-600">Hours
                  <input type="number" min={0.5} max={8} step={0.5} value={hrs} onChange={(e) => setHrs(e.target.value)}
                         className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-surface px-3 text-[13px] text-slate-900" />
                </label>
              </div>
              <Button
                className="mt-3" variant="outline" disabled={busy}
                onClick={() => run(() => api.put(`/officer/assignments/${assignment.id}`, { crewId, workDate: day, estimatedHours: Number(hrs) }), 'Booking updated.')}
              >
                Save changes
              </Button>
            </div>
          </>
        )}
        {err && <p role="alert" className="text-[13px] text-high-text">{err}</p>}
      </div>
    </Modal>
  );
}
