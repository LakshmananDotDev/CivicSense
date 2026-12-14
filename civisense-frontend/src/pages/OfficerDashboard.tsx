import { useState, useEffect, useMemo } from 'react';
import { api } from '../lib/api';
import { Card, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { MapPin, ChevronRight, AlertTriangle, Clock, HelpCircle, ListOrdered, Info, RefreshCw } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { WARD_CENTRES, CHENNAI, PLACEHOLDER_POINT } from '../lib/wards';

type Priority = 'HIGH' | 'MEDIUM' | 'LOW' | 'NEEDS_REVIEW';
type Status = 'PENDING_AI_REVIEW' | 'SUBMITTED' | 'UNDER_REVIEW' | 'SCHEDULED' | 'RESOLVED';

interface DashboardComplaint {
  id: string;
  category: string;
  status: Status;
  impactScore: number | null;
  priorityLabel: Priority | null;
  shortDescription: string;
  createdAt: string;
  rank: number | null;
  dueAt: string | null;
  overdue: boolean;
  waitingHours: number;
  rankReasons: string[];
  wardName: string | null;
  latitude: number | null;
  longitude: number | null;
}

type View = 'open' | 'scheduled' | 'resolved' | 'all';
type PriorityFilter = 'ALL' | Priority;

const PRIORITY_STYLE: Record<Priority, { label: string; color: string; badge: 'priorityHigh' | 'priorityMedium' | 'priorityLow' | 'priorityReview' }> = {
  HIGH: { label: 'High', color: 'var(--color-high)', badge: 'priorityHigh' },
  NEEDS_REVIEW: { label: 'Needs review', color: 'var(--color-accent)', badge: 'priorityReview' },
  MEDIUM: { label: 'Medium', color: 'var(--color-medium)', badge: 'priorityMedium' },
  LOW: { label: 'Low', color: 'var(--color-low)', badge: 'priorityLow' },
};

const STATUS_LABEL: Record<Status, string> = {
  PENDING_AI_REVIEW: 'AI analysing',
  SUBMITTED: 'New',
  UNDER_REVIEW: 'Under review',
  SCHEDULED: 'Scheduled',
  RESOLVED: 'Resolved',
};

// Older complaints carry a placeholder city-centre point, so their pins fall back to the ward's area.

function isOpen(c: DashboardComplaint) {
  return c.status !== 'SCHEDULED' && c.status !== 'RESOLVED';
}

function effectivePriority(c: DashboardComplaint): Priority {
  return c.priorityLabel ?? 'NEEDS_REVIEW';
}

// Stable pseudo-random offset per complaint so pins don't sit on top of each other or jump on re-render.
function hashOffset(id: string, salt: number) {
  let h = salt;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((h % 1000) / 1000) * 0.012;
}

function pinPosition(c: DashboardComplaint): [number, number] {
  const hasRealPoint =
    c.latitude != null && c.longitude != null &&
    !(Math.abs(c.latitude - PLACEHOLDER_POINT[0]) < 1e-6 && Math.abs(c.longitude - PLACEHOLDER_POINT[1]) < 1e-6);
  const base: [number, number] = hasRealPoint
    ? [c.latitude as number, c.longitude as number]
    : (c.wardName && WARD_CENTRES[c.wardName]) || CHENNAI;
  return [base[0] + hashOffset(c.id, 7), base[1] + hashOffset(c.id, 13)];
}

function formatHours(hours: number) {
  if (hours < 1) return 'under 1 h';
  // Floor, to match the backend's "Overdue by N days" wording.
  if (hours < 48) return `${Math.floor(hours)} h`;
  return `${Math.floor(hours / 24)} days`;
}

function DueCell({ c }: { c: DashboardComplaint }) {
  if (!isOpen(c)) {
    return <span className="text-xs text-slate-500">{STATUS_LABEL[c.status]}</span>;
  }
  if (!c.dueAt) return <span className="text-xs text-slate-400">-</span>;
  const hoursLeft = (new Date(c.dueAt).getTime() - Date.now()) / 36e5;
  if (c.overdue || hoursLeft < 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-high-text">
        <AlertTriangle className="h-3.5 w-3.5" />
        {formatHours(-hoursLeft)} late
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${hoursLeft < 6 ? 'font-semibold text-medium-text' : 'text-slate-600'}`}>
      <Clock className="h-3.5 w-3.5" />
      {formatHours(hoursLeft)} left
    </span>
  );
}

function ScoreBar({ score }: { score: number | null }) {
  if (score == null) return <span className="text-xs text-slate-400">-</span>;
  const pct = Math.max(0, Math.min(100, score));
  return (
    <div className="flex items-center gap-2" title={`AI impact score ${Math.round(pct)}/100`}>
      <div className="h-1.5 w-14 rounded-full bg-slate-100 overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{ width: `${pct}%`, backgroundColor: pct >= 70 ? 'var(--color-high)' : pct >= 40 ? 'var(--color-medium)' : 'var(--color-low)' }}
        />
      </div>
      <span className="tabular-nums text-[13px] font-medium text-slate-700 w-6 text-right">{Math.round(pct)}</span>
    </div>
  );
}

function RankBadge({ c }: { c: DashboardComplaint }) {
  if (c.rank == null) {
    return <div className="h-9 w-9 rounded-full border border-slate-200 text-slate-400 flex items-center justify-center text-xs">-</div>;
  }
  const color = PRIORITY_STYLE[effectivePriority(c)].color;
  const top = c.rank <= 3;
  return (
    <div
      className={`h-9 w-9 rounded-full flex items-center justify-center font-bold ${top ? 'text-surface text-base' : 'text-sm'}`}
      style={top ? { backgroundColor: color } : { color, border: `2px solid ${color}` }}
      title={`Rank ${c.rank}: ${c.rankReasons.join(' · ')}`}
    >
      {c.rank}
    </div>
  );
}

function FitToPins({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map((p) => p.join(',')).join('|');
  useEffect(() => {
    if (points.length === 0) return;
    // The card's height settles after first paint; measure again before fitting.
    const t = setTimeout(() => {
      map.invalidateSize();
      map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 15 });
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

function rankIcon(c: DashboardComplaint, highlighted: boolean) {
  const color = PRIORITY_STYLE[effectivePriority(c)].color;
  const size = highlighted ? 34 : c.rank != null && c.rank <= 3 ? 30 : 24;
  const text = c.rank != null ? String(c.rank) : '';
  const faded = isOpen(c) ? 1 : 0.45;
  return L.divIcon({
    className: 'civisense-pin',
    html: `<div style="background:${color};opacity:${faded};width:${size}px;height:${size}px;border-radius:50%;border:3px solid var(--color-surface);box-shadow:0 2px 6px rgba(0,0,0,.35);color:var(--color-surface);font:700 ${size > 26 ? 13 : 11}px/1 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;">${text}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function OfficerDashboard() {
  const [complaints, setComplaints] = useState<DashboardComplaint[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>('open');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('ALL');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const navigate = useNavigate();

  const fetchDashboard = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await api.get<DashboardComplaint[]>('/officer/dashboard');
      setComplaints(res.data);
    } catch (err) {
      console.error('Failed to fetch dashboard data', err);
      setLoadError('Could not load complaints. Check that the backend is running, then refresh.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const summary = useMemo(() => {
    const open = complaints.filter(isOpen);
    return {
      open: open.length,
      highOpen: open.filter((c) => c.priorityLabel === 'HIGH').length,
      overdue: open.filter((c) => c.overdue).length,
      needsReview: open.filter((c) => effectivePriority(c) === 'NEEDS_REVIEW').length,
      scheduled: complaints.filter((c) => c.status === 'SCHEDULED').length,
      resolved: complaints.filter((c) => c.status === 'RESOLVED').length,
    };
  }, [complaints]);

  const visible = useMemo(() => {
    return complaints.filter((c) => {
      if (view === 'open' && !isOpen(c)) return false;
      if (view === 'scheduled' && c.status !== 'SCHEDULED') return false;
      if (view === 'resolved' && c.status !== 'RESOLVED') return false;
      if (priorityFilter !== 'ALL' && effectivePriority(c) !== priorityFilter) return false;
      return true;
    });
  }, [complaints, view, priorityFilter]);

  const pins = useMemo(() => visible.map((c) => ({ c, pos: pinPosition(c) })), [visible]);
  const nextUp = complaints.find((c) => c.rank === 1);

  if (isLoading && complaints.length === 0) {
    return <div className="p-8 text-center text-slate-600">Loading dashboard...</div>;
  }

  const viewTabs: { key: View; label: string; count: number }[] = [
    { key: 'open', label: 'To action', count: summary.open },
    { key: 'scheduled', label: 'Scheduled', count: summary.scheduled },
    { key: 'resolved', label: 'Resolved', count: summary.resolved },
    { key: 'all', label: 'All', count: complaints.length },
  ];
  const priorityChips: PriorityFilter[] = ['ALL', 'HIGH', 'NEEDS_REVIEW', 'MEDIUM', 'LOW'];

  return (
    <div className="mx-auto px-5 py-10 max-w-7xl animate-fade-up">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Complaints in your ward, ranked in the order to act on them.</p>
        </div>
        <button
          onClick={fetchDashboard}
          className="inline-flex h-9 items-center gap-2 rounded-full bg-surface px-4 text-[13px] font-medium text-slate-700 shadow-sm hover:text-slate-900 active:scale-[0.97] transition-all"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loadError && (
        <div role="alert" className="mb-6 rounded-2xl bg-high/[0.07] px-5 py-3 text-[13px] text-high-text">{loadError}</div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
        <SummaryTile label="To action" value={summary.open} hint="New or under review" />
        <SummaryTile label="High priority" value={summary.highOpen} hint="Respond within 24 h" tone={summary.highOpen ? 'red' : undefined} />
        <SummaryTile label="Overdue" value={summary.overdue} hint="Past response target" tone={summary.overdue ? 'red' : undefined} />
        <SummaryTile label="Needs your judgement" value={summary.needsReview} hint="AI could not decide" tone={summary.needsReview ? 'blue' : undefined} />
      </div>

      {/* Next up */}
      {nextUp && (
        <button
          onClick={() => navigate(`/dashboard/complaints/${nextUp.id}`)}
          className="group w-full text-left mb-6 rounded-2xl bg-surface px-5 py-4 flex items-center gap-4 shadow-sm ring-1 ring-inset hover:shadow-md transition-all active:scale-[0.995]"
          style={{ ['--tw-ring-color' as any]: `${PRIORITY_STYLE[effectivePriority(nextUp)].color}55` }}
        >
          <RankBadge c={nextUp} />
          <div className="flex-1 min-w-0">
            <div className="eyebrow">Act on this first</div>
            <div className="text-[17px] font-semibold text-slate-900 truncate mt-0.5">{nextUp.shortDescription}</div>
            <div className="text-[13px] text-slate-500 truncate">{nextUp.rankReasons.join(' · ')}</div>
          </div>
          <ChevronRight className="h-5 w-5 text-slate-300 shrink-0 transition-transform group-hover:translate-x-0.5" />
        </button>
      )}

      <div className="grid lg:grid-cols-5 gap-6 lg:h-[calc(100vh-10rem)] min-h-[600px]">
        {/* Ranked list */}
        <Card className="lg:col-span-3 flex flex-col h-full overflow-hidden">
          <CardHeader className="border-b border-slate-200/70 py-4 space-y-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-[17px] flex items-center gap-2">
                <ListOrdered className="h-4 w-4 text-slate-400" />
                Ranked reports
              </CardTitle>
              <button
                onClick={() => setShowHowItWorks((s) => !s)}
                className="flex items-center gap-1 text-[13px] text-(--color-accent) hover:underline underline-offset-4"
              >
                <HelpCircle className="h-4 w-4" />
                How ranking works
              </button>
            </div>

            {showHowItWorks && (
              <div className="rounded-xl bg-slate-50 p-4 text-[13px] text-slate-700 space-y-1 animate-fade-in">
                <p className="font-semibold">Reports are ordered by, in turn:</p>
                <ol className="list-decimal pl-5 space-y-0.5">
                  <li>Whether they still need a decision (scheduled and resolved go to the bottom).</li>
                  <li>Reports where the citizen says someone could be hurt right now.</li>
                  <li>Priority: High, then Needs review, then Medium, then Low.</li>
                  <li>Overdue reports before ones still within their response target.</li>
                  <li>Higher AI impact score.</li>
                  <li>Waiting longer.</li>
                </ol>
                <p className="text-slate-500 flex items-start gap-1 pt-1">
                  <Info className="h-4 w-4 mt-0.5 shrink-0" />
                  Response targets follow the ward policies: High and Needs review 24 h, Medium 72 h, Low 7 days.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full bg-slate-100 p-0.5">
                {viewTabs.map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setView(t.key)}
                    className={`h-7 px-3 text-[13px] font-medium rounded-full transition-all ${view === t.key ? 'bg-surface text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    {t.label} <span className="opacity-70">({t.count})</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                {priorityChips.map((p) => (
                  <button
                    key={p}
                    onClick={() => setPriorityFilter(p)}
                    className={`h-7 px-3 text-[12px] font-medium rounded-full border transition-all ${priorityFilter === p ? 'bg-slate-900 text-slate-50 border-slate-900' : 'bg-surface border-slate-300 text-slate-600 hover:border-slate-400'}`}
                  >
                    {p === 'ALL' ? 'All priorities' : PRIORITY_STYLE[p].label}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>

          <div className="flex-1 overflow-auto">
            <table className="w-full text-sm">
              <thead className="glass sticky top-0 z-10 border-b border-slate-200/70 text-left text-[11px] font-semibold uppercase tracking-[0.03em] text-slate-500">
                <tr>
                  <th className="px-4 py-3 w-14">Rank</th>
                  <th className="px-2 py-3">Report</th>
                  <th className="px-2 py-3 w-28">Respond</th>
                  <th className="px-2 py-3 w-28">AI score</th>
                  <th className="w-8"></th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-10 text-slate-500">
                      {complaints.length === 0 ? 'No complaints in your ward yet.' : 'Nothing matches these filters.'}
                    </td>
                  </tr>
                ) : (
                  visible.map((c) => {
                    const p = effectivePriority(c);
                    return (
                      <tr
                        key={c.id}
                        className={`border-b cursor-pointer transition-colors ${hoveredId === c.id ? 'bg-slate-50' : 'hover:bg-slate-50'} ${c.overdue ? 'bg-high/5' : ''}`}
                        onClick={() => navigate(`/dashboard/complaints/${c.id}`)}
                        onMouseEnter={() => setHoveredId(c.id)}
                        onMouseLeave={() => setHoveredId(null)}
                      >
                        <td className="px-4 py-3 align-top">
                          <RankBadge c={c} />
                        </td>
                        <td className="px-2 py-3 align-top min-w-0">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <Badge variant={PRIORITY_STYLE[p].badge}>{PRIORITY_STYLE[p].label}</Badge>
                            <span className="text-xs font-semibold text-slate-500 uppercase">{c.category.replace(/_/g, ' ')}</span>
                            {c.wardName && <span className="text-xs text-slate-400">· {c.wardName}</span>}
                          </div>
                          <div className="text-slate-900 line-clamp-2">{c.shortDescription}</div>
                          <div className="text-xs text-slate-500 mt-1">{c.rankReasons.join(' · ')}</div>
                        </td>
                        <td className="px-2 py-3 align-top whitespace-nowrap">
                          <DueCell c={c} />
                          <div className="text-[11px] text-slate-400 mt-1">waiting {formatHours(c.waitingHours)}</div>
                        </td>
                        <td className="px-2 py-3 align-top">
                          <ScoreBar score={c.impactScore} />
                        </td>
                        <td className="pr-3 py-3 align-top">
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Map */}
        <Card className="lg:col-span-2 flex flex-col h-[500px] lg:h-full overflow-hidden">
          <CardHeader className="border-b border-slate-200/70 py-4">
            <CardTitle className="text-[17px] flex items-center gap-2">
              <MapPin className="h-4 w-4 text-slate-400" />
              Ward map
            </CardTitle>
            <div className="flex flex-wrap gap-3 text-[12px] text-slate-600 pt-1">
              {(Object.keys(PRIORITY_STYLE) as Priority[]).map((p) => (
                <span key={p} className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: PRIORITY_STYLE[p].color }} />
                  {PRIORITY_STYLE[p].label}
                </span>
              ))}
              <span className="text-slate-400">Numbers = rank · locations are approximate (ward area)</span>
            </div>
          </CardHeader>
          <div className="flex-1 bg-slate-100 z-0 relative">
            <MapContainer center={CHENNAI} zoom={12} style={{ height: '100%', width: '100%' }} className="z-0">
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <FitToPins points={pins.map((p) => p.pos)} />
              {/* Lowest rank drawn last so #1 sits on top */}
              {[...pins].reverse().map(({ c, pos }) => (
                <Marker
                  key={c.id}
                  position={pos}
                  icon={rankIcon(c, hoveredId === c.id)}
                  zIndexOffset={hoveredId === c.id ? 1000 : 0}
                  eventHandlers={{ mouseover: () => setHoveredId(c.id), mouseout: () => setHoveredId(null) }}
                >
                  <Popup>
                    <div className="p-1 space-y-1 max-w-[220px]">
                      <div className="flex items-center gap-2">
                        {c.rank != null && <span className="font-bold">#{c.rank}</span>}
                        <Badge variant={PRIORITY_STYLE[effectivePriority(c)].badge}>{PRIORITY_STYLE[effectivePriority(c)].label}</Badge>
                      </div>
                      <p className="font-semibold text-sm">{c.category.replace(/_/g, ' ')}</p>
                      <p className="text-xs text-slate-600">{c.shortDescription}</p>
                      <p className="text-xs text-slate-500">{c.rankReasons.join(' · ')}</p>
                      <Link to={`/dashboard/complaints/${c.id}`} className="text-(--color-accent) text-xs font-semibold hover:underline">
                        View analysis &rarr;
                      </Link>
                    </div>
                  </Popup>
                </Marker>
              ))}
            </MapContainer>
          </div>
        </Card>
      </div>
    </div>
  );
}

function SummaryTile({ label, value, hint, tone }: { label: string; value: number; hint: string; tone?: 'red' | 'blue' }) {
  const valueClass = tone === 'red' ? 'text-high' : tone === 'blue' ? 'text-accent' : 'text-slate-900';
  return (
    <div className="rounded-2xl bg-surface px-5 py-4 shadow-sm">
      <div className="text-[13px] font-medium text-slate-500">{label}</div>
      <div className={`text-[34px] font-semibold leading-tight tracking-[-0.03em] mt-1 ${valueClass}`}>{value}</div>
      <div className="text-[12px] text-slate-400">{hint}</div>
    </div>
  );
}
