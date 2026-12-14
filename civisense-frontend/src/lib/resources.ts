// Shared types and formatting for crews, work bookings and budgets.

export type Priority = 'HIGH' | 'MEDIUM' | 'LOW' | 'NEEDS_REVIEW';
export type Specialty = 'ROADS' | 'SANITATION' | 'WATER' | 'ELECTRICAL' | 'GENERAL';
export type AssignmentStatus = 'PLANNED' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';

export interface CrewDay { date: string; bookedHours: number; proposedHours: number }
export interface Crew {
  id: string; name: string; specialty: Specialty; hoursPerDay: number; active: boolean;
  wardId: string; wardName: string; days: CrewDay[];
}
export interface Assignment {
  id: string; complaintId: string; summary: string; category: string; priority: Priority | null;
  immediateDanger: boolean; crewId: string; crewName: string; workDate: string;
  estimatedHours: number; estimatedCost: number; status: AssignmentStatus; reason: string | null;
  dueAt: string; late: boolean;
}
export interface Budget { month: string; monthly: number | null; committed: number; proposed: number }
export interface Overview { days: string[]; crews: Crew[]; assignments: Assignment[]; budget: Budget; unallocatedCount: number }
export interface Proposal {
  complaintId: string; order: number; summary: string; category: string; priority: Priority | null;
  immediateDanger: boolean; crewId: string; crewName: string; workDate: string; hours: number; cost: number;
  hoursSource: string; resourcesNeeded: string | null; reason: string; missesDeadline: boolean; overBudget: boolean;
}
export interface BacklogItem {
  complaintId: string; order: number; summary: string; category: string; priority: Priority | null;
  immediateDanger: boolean; hours: number; cost: number; reason: string;
}
export interface Plan { days: string[]; crews: Crew[]; proposals: Proposal[]; backlog: BacklogItem[]; budget: Budget }
export interface WorkInfo {
  aiEstimatedHours: number | null; resourcesNeeded: string | null; estimatedHours: number;
  estimatedCost: number; hoursSource: string; assignment: Assignment | null;
}

export const SPECIALTY_LABEL: Record<Specialty, string> = {
  ROADS: 'Roads', SANITATION: 'Sanitation', WATER: 'Water', ELECTRICAL: 'Electrical', GENERAL: 'General',
};

export const PRIORITY_META: Record<Priority, { label: string; color: string; badge: 'priorityHigh' | 'priorityMedium' | 'priorityLow' | 'priorityReview' }> = {
  HIGH: { label: 'High', color: 'var(--color-high)', badge: 'priorityHigh' },
  NEEDS_REVIEW: { label: 'Needs review', color: 'var(--color-accent)', badge: 'priorityReview' },
  MEDIUM: { label: 'Medium', color: 'var(--color-medium)', badge: 'priorityMedium' },
  LOW: { label: 'Low', color: 'var(--color-low)', badge: 'priorityLow' },
};

export const STATUS_LABEL: Record<AssignmentStatus, string> = {
  PLANNED: 'Planned', IN_PROGRESS: 'In progress', DONE: 'Done', CANCELLED: 'Cancelled',
};

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const rupees = (n: number) => inr.format(Math.round(n));
export const hours = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} h`;

function localToday() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** "Today", "Tomorrow" or "Wed 16 Dec" for an ISO date (yyyy-mm-dd). */
export function dayLabel(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const diff = Math.round((date.getTime() - localToday().getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function shortDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
