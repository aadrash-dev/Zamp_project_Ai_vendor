import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldAlert,
  XCircle,
} from 'lucide-react';

const STYLE_MAP = {
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PASS: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  LOW: 'bg-emerald-50 text-emerald-700 border-emerald-200',

  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  REVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
  review: 'bg-amber-50 text-amber-700 border-amber-200',
  MANUAL_REVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
  WARN: 'bg-amber-50 text-amber-700 border-amber-200',
  MEDIUM: 'bg-amber-50 text-amber-700 border-amber-200',

  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  FAIL: 'bg-rose-50 text-rose-700 border-rose-200',
  FAILED: 'bg-rose-50 text-rose-700 border-rose-200',
  failed: 'bg-rose-50 text-rose-700 border-rose-200',
  HIGH: 'bg-rose-50 text-rose-700 border-rose-200',

  PROCESSING: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  RUNNING: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  running: 'bg-indigo-50 text-indigo-700 border-indigo-200',

  SUBMITTED: 'bg-slate-100 text-slate-700 border-slate-200',
  pending: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function StatusBadge({ status, label }) {
  const key = status || 'SUBMITTED';
  const classes = STYLE_MAP[key] || 'bg-slate-100 text-slate-700 border-slate-200';

  const Icon =
    key === 'APPROVED' || key === 'PASS' || key === 'COMPLETED' || key === 'completed' || key === 'ACTIVE'
      ? CheckCircle2
      : key === 'REJECTED' || key === 'FAIL' || key === 'FAILED' || key === 'failed'
      ? XCircle
      : key === 'PROCESSING' || key === 'RUNNING' || key === 'running'
      ? Loader2
      : key === 'REVIEW' || key === 'review' || key === 'MANUAL_REVIEW' || key === 'WARN'
      ? AlertTriangle
      : key === 'HIGH'
      ? ShieldAlert
      : Clock;

  const spin = key === 'PROCESSING' || key === 'RUNNING' || key === 'running' ? 'animate-spin' : '';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${classes}`}
    >
      <Icon className={`h-3.5 w-3.5 ${spin}`} />
      <span>{label || String(key).replace(/_/g, ' ')}</span>
    </span>
  );
}
