import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import { Modal } from '../components/ui/modal';
import { ArrowLeft, BrainCircuit, BarChart3, AlertTriangle, ShieldAlert, BookOpen, HardHat } from 'lucide-react';
import { type WorkInfo, STATUS_LABEL as WORK_STATUS, dayLabel, hours as fmtHours, rupees } from '../lib/resources';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const AFFECTED_LABELS: Record<string, string> = {
  CHILDREN_SCHOOL: 'Children / school',
  ELDERLY_DISABLED: 'Elderly or disabled people',
  HOSPITAL_AMBULANCE: 'Hospital / ambulance route',
  PEDESTRIANS: 'Pedestrians',
  TRAFFIC: 'Vehicles / traffic',
  HOMES: 'Homes',
  BUSINESSES: 'Shops / businesses',
};

const SINCE_LABELS: Record<string, string> = {
  TODAY: 'Started today',
  FEW_DAYS: '1-3 days',
  WEEK: 'About a week',
  MONTH: 'About a month',
  LONGER: 'More than a month',
};

function DetailRow({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-[12px] text-slate-500 mb-0.5">{label}</dt>
      <dd className="font-medium text-slate-900">{value}</dd>
    </div>
  );
}

const VOTE_STYLE: Record<string, string> = {
  high: 'bg-high/10 text-high-text',
  medium: 'bg-medium/12 text-medium-text',
  low: 'bg-low/12 text-low-text',
  abstained: 'bg-slate-100 text-slate-500',
};

/** How each model in the multi-LLM council voted, and whether they agreed. */
function CouncilVotes({ raw }: { raw?: string | null }) {
  if (!raw) return null;
  let votes: { model: string; priority: string }[] = [];
  try { votes = JSON.parse(raw); } catch { return null; }
  if (!Array.isArray(votes) || votes.length === 0) return null;
  const valid = votes.filter((v) => v.priority !== 'abstained');
  const counts: Record<string, number> = {};
  valid.forEach((v) => { counts[v.priority] = (counts[v.priority] ?? 0) + 1; });
  const [top, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  const summary = valid.length === 0 ? 'No model answered'
    : n === valid.length ? `All ${valid.length} models agreed`
    : n >= 2 ? `${n} of ${valid.length} models agreed on ${top}`
    : 'No majority: sent to you for review';
  return (
    <div className="mt-5 rounded-2xl bg-slate-50 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="eyebrow">Multi-LLM council</span>
        <span className="text-[12px] font-medium text-slate-600">{summary}</span>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {votes.map((v) => (
          <span key={v.model} className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-[12px] shadow-sm">
            <span className="font-medium text-slate-700">{v.model.split('/').pop()}</span>
            <span className={`rounded-full px-2 py-0.5 font-semibold capitalize ${VOTE_STYLE[v.priority] ?? VOTE_STYLE.abstained}`}>{v.priority}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Field-work card: AI job size, resources and the crew booking, if any. */
function WorkCard({ work }: { work: WorkInfo }) {
  const a = work.assignment;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-[17px] flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/10 text-accent-text">
            <HardHat className="h-4 w-4" />
          </span>
          Field work
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-[14px]">
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <div>
            <div className="text-[12px] text-slate-500">Estimated job</div>
            <div className="font-medium text-slate-900">{fmtHours(work.estimatedHours)} · {rupees(work.estimatedCost)}</div>
            <div className="text-[11px] text-slate-500">{work.hoursSource === 'AI estimate' ? 'Sized by the AI from the description' : 'Standard size for this type of report'}</div>
          </div>
          {work.resourcesNeeded && (
            <div className="min-w-0 flex-1">
              <div className="text-[12px] text-slate-500">Likely needs</div>
              <div className="font-medium text-slate-900">{work.resourcesNeeded}</div>
            </div>
          )}
        </div>
        {a ? (
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="font-medium text-slate-900">{a.crewName} · {dayLabel(a.workDate)}</div>
            <div className="text-[12px] text-slate-500">{WORK_STATUS[a.status]} · {fmtHours(a.estimatedHours)} · {rupees(a.estimatedCost)}</div>
            {a.reason && <p className="mt-1.5 text-[12px] leading-relaxed text-slate-600">{a.reason}</p>}
          </div>
        ) : (
          <p className="text-[13px] text-slate-500">
            No crew booked yet. <Link to="/resources" className="font-medium text-accent-text hover:underline">Plan crew work</Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function ComplaintDetailView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [complaint, setComplaint] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  
  // Action Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionType, setActionType] = useState<'ACCEPTED' | 'OVERRIDDEN'>('ACCEPTED');
  const [overrideReason, setOverrideReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const fetchDetail = async () => {
      try {
        const res = await api.get(`/officer/complaints/${id}`);
        setComplaint(res.data);
      } catch (err) {
        console.error("Failed to fetch complaint details", err);
      } finally {
        setIsLoading(false);
      }
    };
    if (id) fetchDetail();
  }, [id]);

  const handleActionClick = (type: 'ACCEPTED' | 'OVERRIDDEN') => {
    setActionType(type);
    setIsModalOpen(true);
  };

  const submitAction = async () => {
    if (actionType === 'OVERRIDDEN' && !overrideReason.trim()) {
      alert("Override reason is strictly required.");
      return;
    }
    
    setIsSubmitting(true);
    try {
      await api.post(`/officer/complaints/${id}/action`, {
        action: actionType,
        overrideReason: actionType === 'OVERRIDDEN' ? overrideReason : null
      });
      setIsModalOpen(false);
      navigate('/dashboard');
    } catch (err) {
      console.error("Failed to record action", err);
      alert("Failed to submit action.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getPriorityBadge = (label: string) => {
    switch (label) {
      case 'HIGH': return <Badge variant="priorityHigh" className="px-3 py-1 text-sm">High Priority</Badge>;
      case 'MEDIUM': return <Badge variant="priorityMedium" className="px-3 py-1 text-sm">Medium Priority</Badge>;
      case 'LOW': return <Badge variant="priorityLow" className="px-3 py-1 text-sm">Low Priority</Badge>;
      case 'NEEDS_REVIEW': return <Badge variant="priorityReview" className="px-3 py-1 text-sm">Needs Review</Badge>;
      default: return <Badge variant="outline">{label}</Badge>;
    }
  };

  if (isLoading) return <div className="mx-auto max-w-5xl px-5 py-12"><div className="h-10 w-64 rounded-xl bg-slate-200/70 animate-pulse" /><div className="mt-8 grid lg:grid-cols-3 gap-6"><div className="h-96 rounded-2xl bg-surface shadow-sm animate-pulse" /><div className="lg:col-span-2 h-96 rounded-2xl bg-surface shadow-sm animate-pulse" /></div></div>;
  if (!complaint) return <div className="mx-auto max-w-md px-5 py-24 text-center"><h1 className="text-2xl font-semibold">Report not found</h1><p className="mt-2 text-slate-500">It may have been removed, or it belongs to another ward.</p><Button className="mt-6" asChild><Link to="/dashboard">Back to Dashboard</Link></Button></div>;

  // Parse SHAP features for the chart
  let shapData: any[] = [];
  if (complaint.explanation?.topShapFeatures) {
    try {
      const parsed = JSON.parse(complaint.explanation.topShapFeatures);
      if (Array.isArray(parsed)) {
        shapData = parsed.map((item: any) => ({
          name: item.feature,
          value: Number(item.shap_contribution),
          color: Number(item.shap_contribution) > 0 ? 'var(--color-accent)' : 'var(--color-high)'
        })).sort((a: any, b: any) => Math.abs(b.value) - Math.abs(a.value));
      } else {
        shapData = Object.entries(parsed).map(([name, value]) => ({
          name: name.replace(/_/g, ' '),
          value: Number(value),
          color: Number(value) > 0 ? 'var(--color-accent)' : 'var(--color-high)'
        })).sort((a: any, b: any) => Math.abs(b.value) - Math.abs(a.value));
      }
    } catch (e) {
      console.error("Could not parse SHAP features", e);
    }
  }

  return (
    <div className="mx-auto px-5 py-10 max-w-5xl animate-fade-up">
      <div className="mb-4">
        <Link to="/dashboard" className="inline-flex items-center gap-1 text-[15px] text-(--color-accent) hover:underline underline-offset-4">
          <ArrowLeft className="h-4 w-4" /> Dashboard
        </Link>
      </div>

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="page-title">Why this priority?</h1>
          <p className="page-subtitle">Report {String(complaint.id).slice(0, 8).toUpperCase()}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-right mr-2">
            <p className="eyebrow mb-1">AI recommendation</p>
            {getPriorityBadge(complaint.priorityLabel)}
          </div>
          {complaint.status === 'SCHEDULED' || complaint.status === 'RESOLVED' ? (
            <Badge variant={complaint.status === 'RESOLVED' ? 'priorityLow' : 'secondary'} className="h-8 px-3 text-[13px]">
              {complaint.status === 'RESOLVED' ? 'Resolved' : 'Accepted · scheduled for work'}
            </Badge>
          ) : (
            <>
              <Button onClick={() => handleActionClick('ACCEPTED')}>Accept & schedule</Button>
              <Button onClick={() => handleActionClick('OVERRIDDEN')} variant="secondary">Override</Button>
            </>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        
        {/* Left Column: Complaint Details */}
        <div className="lg:col-span-1 space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-[17px] flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-slate-400" />
                Citizen report
              </CardTitle>
            </CardHeader>
            <CardContent>
              {complaint.immediateDanger && (
                <div className="mb-4 rounded-xl bg-high/10 px-3 py-2 text-[13px] font-semibold text-high-text flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4" />
                  Citizen reports immediate danger
                </div>
              )}
              <Badge variant="secondary" className="mb-3">{complaint.category.replace(/_/g, ' ')}</Badge>
              <p className="text-slate-900 text-[15px] leading-relaxed whitespace-pre-wrap">{complaint.description}</p>

              {complaint.photoData && (
                <a href={complaint.photoData} target="_blank" rel="noreferrer" className="block mt-4">
                  <img src={complaint.photoData} alt="Photo submitted by the citizen" className="rounded-xl max-h-64 w-full object-cover" />
                </a>
              )}

              <dl className="mt-6 pt-4 border-t border-slate-200/70 space-y-3 text-[15px]">
                <DetailRow label="Ward" value={complaint.wardName} />
                <DetailRow label="Location" value={complaint.landmark} />
                {complaint.latitude != null && complaint.longitude != null &&
                  !(Math.abs(complaint.latitude - 13.0827) < 1e-6 && Math.abs(complaint.longitude - 80.2707) < 1e-6) && (
                  <div>
                    <dt className="text-xs text-slate-500 mb-0.5">Map pin</dt>
                    <dd>
                      <a
                        className="text-(--color-accent) font-medium hover:underline"
                        href={`https://www.openstreetmap.org/?mlat=${complaint.latitude}&mlon=${complaint.longitude}#map=18/${complaint.latitude}/${complaint.longitude}`}
                        target="_blank" rel="noreferrer"
                      >
                        Open in map ({complaint.latitude.toFixed(5)}, {complaint.longitude.toFixed(5)})
                      </a>
                    </dd>
                  </div>
                )}
                <DetailRow
                  label="Affects"
                  value={complaint.affectedGroups?.length ? complaint.affectedGroups.map((g: string) => AFFECTED_LABELS[g] ?? g).join(', ') : null}
                />
                <DetailRow label="Problem exists for" value={complaint.issueSince ? SINCE_LABELS[complaint.issueSince] ?? complaint.issueSince : null} />
                {complaint.contactPhone && (
                  <div>
                    <dt className="text-xs text-slate-500 mb-0.5">Citizen phone</dt>
                    <dd><a className="font-medium text-(--color-accent) hover:underline" href={`tel:${complaint.contactPhone}`}>{complaint.contactPhone}</a></dd>
                  </div>
                )}
              </dl>

              <div className="mt-6 pt-4 border-t border-slate-200/70">
                <p className="text-xs text-slate-500 mb-1">Status</p>
                <p className="text-sm font-medium">{complaint.status.replace('_', ' ')}</p>
              </div>
              <div className="mt-4">
                <p className="text-xs text-slate-500 mb-1">Reported On</p>
                <p className="text-sm font-medium">{new Date(complaint.createdAt).toLocaleString()}</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: AI Explanation */}
        <div className="lg:col-span-2 space-y-6">
          {complaint.work && <WorkCard work={complaint.work} />}
          {complaint.explanation ? (
            <>
              {/* LLM Rationale */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-[17px] flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gold/10 text-gold-text">
                      <BrainCircuit className="h-4 w-4" />
                    </span>
                    AI reasoning
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-slate-900 leading-relaxed text-[17px] tracking-[-0.015em]">
                    {complaint.explanation.llmRationale}
                  </p>

                  <CouncilVotes raw={complaint.explanation.councilVotes} />
                  
                  {complaint.explanation.policyCitations && (
                    <div className="mt-5 border-t border-slate-200/70 pt-4">
                      <div className="flex items-start gap-2">
                        <BookOpen className="h-4 w-4 text-slate-400 mt-0.5" />
                        <div>
                          <p className="eyebrow mb-1">Policies cited</p>
                          <p className="text-[15px] text-slate-700">{complaint.explanation.policyCitations}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* SHAP Chart */}
              <Card>
                <CardHeader className="pb-2 flex flex-row items-center justify-between">
                  <CardTitle className="text-[17px] flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/10 text-accent">
                      <BarChart3 className="h-4 w-4" />
                    </span>
                    What shaped the score
                  </CardTitle>
                  <div className="text-right">
                    <p className="eyebrow">Impact score</p>
                    <p className="text-[28px] font-semibold leading-none tracking-[-0.03em]">{complaint.impactScore != null ? Math.round(complaint.impactScore) : '–'}<span className="text-[15px] text-slate-400 font-medium">/100</span></p>
                  </div>
                </CardHeader>
                <CardContent className="pt-4">
                  <p className="text-[13px] text-slate-500 mb-6">The factors that pushed the score up or down the most.</p>
                  <div className="h-64 w-full">
                    {shapData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={shapData} layout="vertical" margin={{ top: 5, right: 30, left: 100, bottom: 5 }}>
                          <XAxis type="number" hide />
                          <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{fill: 'var(--color-slate-600)', fontSize: 12}} width={100} />
                          <Tooltip cursor={{fill: 'var(--color-slate-100)'}} contentStyle={{background: 'var(--color-surface)', color: 'var(--color-slate-900)', borderRadius: '12px', border: 'none', boxShadow: '0 8px 24px rgb(0 0 0 / 0.12)', fontSize: 13}} />
                          <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={18}>
                            {shapData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-slate-400 text-sm">No SHAP data available</div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <Card className="h-full flex flex-col items-center justify-center py-20 text-slate-500 text-center px-8">
              <ShieldAlert className="h-12 w-12 mb-4 text-slate-300" />
              <p>AI Explanation is currently unavailable or pending for this complaint.</p>
            </Card>
          )}
        </div>
      </div>

      {/* Action Modal */}
      <Modal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)}
        title={actionType === 'ACCEPTED' ? 'Accept Recommendation' : 'Override Recommendation'}
      >
        <div className="space-y-4">
          <p className="text-[15px] text-slate-600 leading-relaxed">
            {actionType === 'ACCEPTED' 
              ? "You are about to accept the AI's priority recommendation. This will schedule the report for action."
              : "You are overriding the AI's recommendation. As part of our transparency protocol, you must provide a reason."}
          </p>
          
          {actionType === 'OVERRIDDEN' && (
            <div className="space-y-2 mt-4">
              <label className="text-[13px] font-medium text-slate-700">Reason for override <span className="text-high">*</span></label>
              <Textarea 
                placeholder="Explain why the AI priority is incorrect..."
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                rows={4}
                autoFocus
              />
            </div>
          )}
          
          <div className="flex justify-end gap-2 mt-6">
            <Button variant="secondary" onClick={() => setIsModalOpen(false)}>Cancel</Button>
            <Button 
              onClick={submitAction}
              disabled={isSubmitting || (actionType === 'OVERRIDDEN' && !overrideReason.trim())}
              variant={actionType === 'ACCEPTED' ? 'default' : 'destructive'}
            >
              {isSubmitting ? 'Confirming...' : 'Confirm Action'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
