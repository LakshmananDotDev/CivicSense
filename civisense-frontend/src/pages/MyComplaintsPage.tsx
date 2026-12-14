import { dayLabel } from '../lib/resources';
import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { Button } from '../components/ui/button';
import { cn } from '../lib/utils';
import {
  AlertTriangle, Check, Droplets, Lightbulb, MapPin, Plus, Construction, Trash2, CircleHelp, Inbox,
} from 'lucide-react';

const CATEGORY: Record<string, { label: string; icon: React.ElementType; tint: string }> = {
  POTHOLE: { label: 'Road damage', icon: Construction, tint: 'bg-medium/12 text-medium-text' },
  GARBAGE: { label: 'Garbage', icon: Trash2, tint: 'bg-low/12 text-low-text' },
  WATER_LEAKAGE: { label: 'Water leakage', icon: Droplets, tint: 'bg-accent/10 text-accent' },
  STREETLIGHT: { label: 'Streetlight', icon: Lightbulb, tint: 'bg-gold/20 text-gold-text' },
  OTHER: { label: 'Other', icon: CircleHelp, tint: 'bg-slate-100 text-slate-600' },
};

const STEPS = ['Received', 'Analysed', 'Scheduled', 'Resolved'];

// Where each status sits on the tracker, plus the message for the citizen.
function progressFor(status: string): { step: number; message: string } {
  switch (status) {
    case 'PENDING_AI_REVIEW':
      return { step: 0, message: 'We received your report and are assessing how urgent it is.' };
    case 'SUBMITTED':
      return { step: 1, message: 'Assessed and placed in the ward officer’s queue by priority.' };
    case 'UNDER_REVIEW':
      return { step: 1, message: 'A ward officer is reviewing this report personally.' };
    case 'SCHEDULED':
      return { step: 2, message: 'Approved. Work has been scheduled.' };
    case 'RESOLVED':
      return { step: 3, message: 'Fixed. Thank you for reporting it.' };
    default:
      return { step: 0, message: status };
  }
}

function visitDay(iso: string) {
  const d = dayLabel(iso);
  return d === 'Today' || d === 'Tomorrow' ? d.toLowerCase() : `on ${d}`;
}

function timeAgo(iso: string) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function Tracker({ step }: { step: number }) {
  return (
    <div className="mt-5">
      <div className="relative flex items-center justify-between">
        <div className="absolute left-2 right-2 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-slate-100" />
        <div
          className="absolute left-2 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-(--color-accent) transition-all duration-700"
          style={{ width: `calc((100% - 1rem) * ${step / (STEPS.length - 1)})` }}
        />
        {STEPS.map((label, i) => (
          <span
            key={label}
            className={cn(
              'relative z-10 flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-surface',
              i <= step ? 'bg-(--color-accent)' : 'bg-slate-200'
            )}
          >
            {i < step && <Check className="h-2.5 w-2.5 text-accent-fg" strokeWidth={4} />}
          </span>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] font-medium">
        {STEPS.map((label, i) => (
          <span key={label} className={i <= step ? 'text-slate-900' : 'text-slate-400'}>{label}</span>
        ))}
      </div>
    </div>
  );
}

export function MyComplaintsPage() {
  const [complaints, setComplaints] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchComplaints = async () => {
      try {
        const res = await api.get('/complaints/mine');
        setComplaints(res.data);
      } catch (err) {
        console.error('Failed to fetch complaints', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchComplaints();
  }, []);

  const open = complaints.filter((c) => c.status !== 'RESOLVED').length;

  return (
    <div className="bg-slate-50 min-h-full">
      <div className="mx-auto max-w-3xl px-5 py-12">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8 animate-fade-up">
          <div>
            <h1 className="page-title">My Reports</h1>
            <p className="page-subtitle">
              {isLoading
                ? 'Loading your reports…'
                : complaints.length === 0
                  ? 'Issues you report will appear here.'
                  : `${complaints.length} report${complaints.length === 1 ? '' : 's'} · ${open} in progress`}
            </p>
          </div>
          <Button asChild>
            <Link to="/report"><Plus className="h-4 w-4" /> Report an Issue</Link>
          </Button>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-44 rounded-2xl bg-surface shadow-sm animate-pulse" />
            ))}
          </div>
        ) : complaints.length === 0 ? (
          <div className="rounded-3xl bg-surface px-8 py-16 text-center shadow-sm animate-fade-up">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <Inbox className="h-7 w-7" />
            </span>
            <h2 className="mt-5 text-[22px] font-semibold">No reports yet</h2>
            <p className="mt-1.5 text-slate-500">Seen a pothole, a broken light or garbage piling up? Tell us about it.</p>
            <Button className="mt-6" asChild>
              <Link to="/report">Make your first report</Link>
            </Button>
          </div>
        ) : (
          <ul className="space-y-4">
            {complaints.map((c, idx) => {
              const cat = CATEGORY[c.category] ?? CATEGORY.OTHER;
              const Icon = cat.icon;
              const { step, message } = progressFor(c.status);
              return (
                <li
                  key={c.id}
                  className="rounded-2xl bg-surface p-6 shadow-sm animate-fade-up"
                  style={{ animationDelay: `${Math.min(idx, 8) * 40}ms` }}
                >
                  <div className="flex items-start gap-4">
                    <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', cat.tint)}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-slate-500">
                        <span className="font-semibold text-slate-900">{cat.label}</span>
                        <span>·</span>
                        <span>{timeAgo(c.createdAt)}</span>
                        {c.immediateDanger && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-high/10 px-2 py-0.5 text-[11px] font-semibold text-high-text">
                            <AlertTriangle className="h-3 w-3" /> Danger reported
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-[17px] leading-snug text-slate-900 line-clamp-2">{c.description}</p>
                      {(c.wardName || c.landmark) && (
                        <p className="mt-1.5 flex items-center gap-1 text-[13px] text-slate-500">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{[c.wardName, c.landmark].filter(Boolean).join(' · ')}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  <Tracker step={step} />
                  <p className={cn('mt-4 text-[13px]', step === 3 ? 'text-low-text font-medium' : 'text-slate-500')}>
                    {c.crewScheduledFor && step < 3
                      ? `A field crew is booked to visit ${visitDay(c.crewScheduledFor)}.`
                      : message}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
