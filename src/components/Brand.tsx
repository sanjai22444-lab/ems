import {
  CheckCircle2,
  Clock,
  LogOut,
  MinusCircle,
  Plane,
  XCircle,
} from 'lucide-react';
import type { AttendanceStatus, LeaveStatus } from '../types/ems';

export function NexoraLogo({
  light = false,
  compact = false,
}: {
  light?: boolean;
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <svg
        width="32"
        height="32"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="36"
          height="36"
          rx="8"
          fill={light ? '#FFFFFF' : '#0F294A'}
        />
        <path
          d="M11 25V11L25 25V11"
          stroke={light ? '#0F294A' : '#FFFFFF'}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="25" cy="11" r="2.2" fill={light ? '#2563EB' : '#60A5FA'} />
      </svg>
      {!compact && (
        <span
          className={`font-display text-base font-bold tracking-tight whitespace-nowrap ${
            light ? 'text-white' : 'text-slate-900'
          }`}
        >
          Nexora Technologies
        </span>
      )}
    </div>
  );
}

const STATUS_CONFIG: Record<
  AttendanceStatus,
  { label: string; bg: string; text: string; border: string; Icon: typeof CheckCircle2 }
> = {
  working: {
    label: 'Present / Working',
    bg: 'bg-emerald-50',
    text: 'text-emerald-800',
    border: 'border-emerald-200',
    Icon: CheckCircle2,
  },
  checked_out: {
    label: 'Checked Out',
    bg: 'bg-blue-50',
    text: 'text-blue-800',
    border: 'border-blue-200',
    Icon: LogOut,
  },
  on_leave: {
    label: 'On Leave',
    bg: 'bg-orange-50',
    text: 'text-orange-800',
    border: 'border-orange-200',
    Icon: Plane,
  },
  absent: {
    label: 'Absent',
    bg: 'bg-red-50',
    text: 'text-red-800',
    border: 'border-red-200',
    Icon: XCircle,
  },
  not_checked_in: {
    label: 'Not Checked In',
    bg: 'bg-slate-100',
    text: 'text-slate-700',
    border: 'border-slate-200',
    Icon: MinusCircle,
  },
};

export function AttendanceStatusBadge({ status }: { status: AttendanceStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.not_checked_in;
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap ${cfg.bg} ${cfg.text} ${cfg.border}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function LeaveStatusBadge({ status }: { status: LeaveStatus }) {
  if (status === 'Approved') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-medium whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Approved</span>
      </span>
    );
  }
  if (status === 'Rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-red-200 bg-red-50 text-red-800 text-xs font-medium whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Rejected</span>
      </span>
    );
  }
  if (status === 'Cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-100 text-slate-600 text-xs font-medium whitespace-nowrap">
        <MinusCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Cancelled</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-orange-200 bg-orange-50 text-orange-800 text-xs font-medium whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>Pending</span>
    </span>
  );
}

export function UserAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
      ? 'w-14 h-14 text-base'
      : 'w-10 h-10 text-sm';

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-lg bg-[#0F294A] text-white font-display font-semibold flex items-center justify-center shrink-0`}
      aria-label={name}
    >
      {initials}
    </div>
  );
}

export function formatTimeShort(iso: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatHours(hrs: number): string {
  if (!hrs || hrs <= 0) return '0.00 hrs';
  return `${hrs.toFixed(2)} hrs`;
}
