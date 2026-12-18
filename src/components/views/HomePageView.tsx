import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  Building2,
  Cake,
  Calendar,
  CalendarCheck,
  Clock,
  FileText,
  LogIn,
  LogOut,
  Megaphone,
  Plane,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  Announcement,
  AppNotification,
  AttendanceStatus,
  DepartmentMemberInfo,
  Holiday,
  HomeDashboardInsights,
  LiveEmployeeRow,
  ReportingManagerInfo,
  Shift,
  UserPublic,
} from '../../types/ems';
import {
  AttendanceStatusBadge,
  LeaveStatusBadge,
  NexoraLogo,
  UserAvatar,
  formatHours,
  formatTimeShort,
} from '../Brand';
import { AttendancePercentageChart } from '../Charts';

interface HomePageViewProps {
  profile: UserPublic;
  today: LiveEmployeeRow;
  shift: Shift | null;
  holidays: Holiday[];
  allHolidays: Holiday[];
  reportingManager: ReportingManagerInfo | null;
  departmentMembers: DepartmentMemberInfo[];
  announcements?: Announcement[];
  notifications?: AppNotification[];
  homeInsights?: HomeDashboardInsights;
  liveElapsedText: string;
  actionLoading: boolean;
  actionError: string | null;
  actionNotice: string | null;
  onCheckIn: () => void;
  onCheckOut: () => void;
  onNavigateTab: (tab: string) => void;
  onMarkNotificationRead?: (id: string) => Promise<void>;
  roleSummaryText?: string;
  roleActionLabel?: string;
  onRoleAction?: () => void;
}

function formatShift12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

function getDynamicGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function toIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getWeekdayName(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { weekday: 'long' });
}

function getAvailabilityText(status: AttendanceStatus): {
  label: string;
  textClass: string;
} {
  if (status === 'working') return { label: 'Online · Working', textClass: 'text-emerald-700' };
  if (status === 'checked_out') return { label: 'Checked Out', textClass: 'text-blue-700' };
  if (status === 'on_leave') return { label: 'On Leave', textClass: 'text-amber-700' };
  if (status === 'absent') return { label: 'Absent', textClass: 'text-red-700' };
  return { label: 'Not Checked In', textClass: 'text-slate-500' };
}

export function HomePageView({
  profile,
  today,
  shift,
  holidays,
  allHolidays,
  reportingManager,
  departmentMembers,
  announcements = [],
  notifications = [],
  homeInsights,
  liveElapsedText,
  actionLoading,
  actionError,
  actionNotice,
  onCheckIn,
  onCheckOut,
  onNavigateTab,
  onMarkNotificationRead,
  roleSummaryText,
  roleActionLabel,
  onRoleAction,
}: HomePageViewProps) {
  const [commTab, setCommTab] = useState<'announcements' | 'notifications'>('announcements');
  const [availabilityFilter, setAvailabilityFilter] = useState<AttendanceStatus | 'all'>('all');
  const now = new Date();
  const todayIso = toIsoDateLocal(now);
  const formattedToday = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const canCheckIn = today.currentStatus === 'not_checked_in';
  const canCheckOut = today.currentStatus === 'working';

  const shiftLabel = shift?.name || 'General Shift';
  const shiftStart = shift?.startTime ?? '09:00';
  const shiftEnd = shift?.endTime ?? '18:00';
  const shiftTimingDisplay = `${formatShift12h(shiftStart)} - ${formatShift12h(shiftEnd)}`;
  const workDaysSet = new Set(shift?.workDays ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);

  // Build Monday -> Sunday week days around today
  const weekDays = (() => {
    const jsDay = now.getDay(); // 0=Sun, 1=Mon...
    const offsetToMonday = jsDay === 0 ? -6 : 1 - jsDay;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetToMonday);
    const shortDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const holidayMap = new Map(allHolidays.map((h) => [h.date, h]));

    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const iso = toIsoDateLocal(dt);
      const shortDay = shortDays[dt.getDay()];
      const holiday = holidayMap.get(iso);
      const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;
      const isWorkingDay = !holiday && workDaysSet.has(shortDay) && !isWeekend;
      return {
        iso,
        shortDay,
        dateLabel: dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        dayNum: dt.getDate(),
        isToday: iso === todayIso,
        isWeekend,
        isWorkingDay,
        holidayName: holiday?.name ?? null,
      };
    });
  })();

  const reminderMessage = (() => {
    if (today.currentStatus === 'working') {
      return 'You are checked in for today. Remember to check out when your shift concludes.';
    }
    if (today.currentStatus === 'checked_out') {
      return 'Today’s shift is complete and your attendance hours are recorded.';
    }
    if (today.currentStatus === 'on_leave') {
      return 'You are on approved leave today. Regular shift check-in is paused.';
    }
    if (today.currentStatus === 'absent') {
      return 'Today is marked absent. Contact your supervisor if regularization is required.';
    }
    return 'You have not checked in yet today. Check in on time to start tracking your shift hours.';
  })();

  return (
    <div className="space-y-4">
      {actionError && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
          {actionError}
        </div>
      )}
      {actionNotice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          {actionNotice}
        </div>
      )}

      {/* Exact Two-Column Home Page Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN */}
        <div className="lg:col-span-4 space-y-5">
          {/* Employee Profile Card */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] overflow-hidden">
            <div className="h-16 bg-gradient-to-r from-[#0F294A] to-[#1E3A8A]" />
            <div className="px-5 pb-5 -mt-8 flex flex-col items-center text-center">
              <div className="p-1 bg-white rounded-xl shadow-xs">
                <UserAvatar name={profile.name} avatarUrl={profile.avatarUrl} size="lg" />
              </div>

              <h2 className="font-display text-base font-bold text-slate-900 mt-3">
                {profile.name}
              </h2>
              <p className="text-xs font-medium text-slate-600 mt-0.5">{profile.designation}</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {profile.departmentName} · <span className="font-mono">{profile.employeeId}</span>
              </p>

              <div className="w-full mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 gap-3 text-left">
                <div className="bg-slate-50 rounded-lg px-3 py-2 border border-slate-200/70">
                  <p className="text-[11px] text-slate-500">Current Date</p>
                  <p className="text-xs font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                    {formattedToday}
                  </p>
                </div>
                <div className="bg-slate-50 rounded-lg px-3 py-2 border border-slate-200/70">
                  <p className="text-[11px] text-slate-500">Today’s Work Time</p>
                  <p className="text-xs font-bold text-[#0F294A] font-mono tabular-nums mt-0.5">
                    {liveElapsedText}
                  </p>
                </div>
              </div>

              <div className="w-full mt-4 space-y-2.5">
                {canCheckOut ? (
                  <button
                    type="button"
                    onClick={onCheckOut}
                    disabled={actionLoading}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{actionLoading ? 'Processing...' : 'Check Out'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onCheckIn}
                    disabled={!canCheckIn || actionLoading}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>
                      {canCheckIn
                        ? actionLoading
                          ? 'Checking In...'
                          : 'Check In'
                        : today.currentStatus === 'checked_out'
                        ? 'Checked Out Today'
                        : today.currentStatus === 'on_leave'
                        ? 'On Leave Today'
                        : 'Check In Unavailable'}
                    </span>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('profile')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                    <span>View Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('my-records')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-500" />
                    <span>My Records</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Reporting To Card */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-display text-sm font-semibold text-slate-900">Reporting To</h3>
              <ShieldCheck className="w-4 h-4 text-slate-400" />
            </div>

            {reportingManager ? (
              <div className="flex items-center gap-3">
                <UserAvatar
                  name={reportingManager.name}
                  avatarUrl={reportingManager.avatarUrl}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {reportingManager.name}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {reportingManager.designation} · {reportingManager.employeeId}
                  </p>
                  <p
                    className={`text-[11px] font-semibold mt-0.5 ${
                      getAvailabilityText(reportingManager.currentStatus).textClass
                    }`}
                  >
                    {getAvailabilityText(reportingManager.currentStatus).label}
                  </p>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500">
                Executive Leadership · Reports directly to Nexora Executive Board
              </div>
            )}
          </div>

          {/* Department Members Card */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#1D4ED8]" />
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Department Members
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {departmentMembers.length} active
              </span>
            </div>

            {departmentMembers.length === 0 ? (
              <p className="text-xs text-slate-500">
                No other active members assigned to {profile.departmentName}.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
                {departmentMembers.map((member) => {
                  const avail = getAvailabilityText(member.currentStatus);
                  return (
                    <div key={member.id} className="py-2.5 flex items-center gap-3">
                      <UserAvatar name={member.name} avatarUrl={member.avatarUrl} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {member.name}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">{member.designation}</p>
                      </div>
                      <span className={`text-[11px] font-medium shrink-0 ${avail.textClass}`}>
                        {avail.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Exact 5 Dashboard Cards in Order */}
        <div className="lg:col-span-8 space-y-4">
          {/* 1. Welcome Card */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <NexoraLogo compact />
                  <span className="text-xs font-semibold text-[#1D4ED8]">
                    Nexora Technologies
                  </span>
                </div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                  {getDynamicGreeting(now)}, {profile.name}
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 max-w-2xl leading-relaxed">
                  Welcome to your Nexora Technologies workspace. Track today’s shift attendance,
                  weekly schedule, leave balance, and upcoming company holidays.
                </p>
                {roleSummaryText && (
                  <p className="text-xs font-medium text-[#0F294A] pt-1">{roleSummaryText}</p>
                )}
              </div>

              {roleActionLabel && onRoleAction && (
                <button
                  type="button"
                  onClick={onRoleAction}
                  className="px-4 py-2.5 rounded-lg bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
                >
                  {roleActionLabel}
                </button>
              )}
            </div>
          </div>

          {/* 2. Check-in Reminder */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 text-[#2563EB]" />
              </div>
              <div className="space-y-0.5">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Check-in Reminder
                </h3>
                <p className="text-xs text-slate-600">{reminderMessage}</p>
              </div>
            </div>

            <div className="sm:text-right shrink-0 pl-12 sm:pl-0">
              <p className="text-xs font-semibold text-slate-900">{shiftLabel}</p>
              <p className="text-xs font-mono tabular-nums text-slate-600 mt-0.5">
                {shiftTimingDisplay}
              </p>
            </div>
          </div>

          {/* 3. Work Schedule (Monday to Sunday) */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#2563EB]" />
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Work Schedule
                </h3>
              </div>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {shiftLabel} · {shiftStart} - {shiftEnd}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
              {weekDays.map((day) => (
                <div
                  key={day.iso}
                  className={`rounded-lg border p-3 flex flex-col justify-between gap-1.5 transition-colors ${
                    day.isToday
                      ? 'bg-[#2563EB] border-[#1D4ED8] text-white shadow-xs'
                      : day.holidayName
                      ? 'bg-amber-50/70 border-amber-200 text-slate-800'
                      : day.isWeekend
                      ? 'bg-slate-50 border-slate-200 text-slate-500'
                      : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[11px] font-semibold ${
                        day.isToday ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {day.shortDay}
                    </span>
                    {day.isToday && (
                      <span className="text-[10px] font-semibold text-white">Today</span>
                    )}
                  </div>

                  <p
                    className={`text-xs font-bold font-mono tabular-nums ${
                      day.isToday ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {day.dateLabel}
                  </p>

                  <div className="pt-1 border-t border-current/10">
                    <p
                      className={`text-[11px] font-medium truncate ${
                        day.isToday
                          ? 'text-blue-50'
                          : day.holidayName
                          ? 'text-amber-800'
                          : day.isWeekend
                          ? 'text-slate-500'
                          : 'text-emerald-700'
                      }`}
                      title={day.holidayName ?? undefined}
                    >
                      {day.holidayName
                        ? day.holidayName
                        : day.isWeekend
                        ? 'Weekend'
                        : 'Working Day'}
                    </p>
                    <p
                      className={`text-[10px] font-mono tabular-nums mt-0.5 ${
                        day.isToday ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {day.isWorkingDay ? `${shiftStart}–${shiftEnd}` : 'Off'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 4. Attendance Card */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#2563EB]" />
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Today’s Attendance
                </h3>
              </div>
              <AttendanceStatusBadge status={today.currentStatus} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-4 py-3">
                <p className="text-[11px] text-slate-500">Check-in Time</p>
                <p className="font-mono tabular-nums text-base font-bold text-slate-900 mt-0.5">
                  {formatTimeShort(today.todayAttendance?.checkInTime ?? null)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-4 py-3">
                <p className="text-[11px] text-slate-500">Check-out Time</p>
                <p className="font-mono tabular-nums text-base font-bold text-slate-900 mt-0.5">
                  {formatTimeShort(today.todayAttendance?.checkOutTime ?? null)}
                </p>
              </div>
              <div className="rounded-lg bg-blue-50/70 border border-blue-200/80 px-4 py-3">
                <p className="text-[11px] text-[#1D4ED8] font-medium">Live Working Hours</p>
                <p className="font-mono tabular-nums text-base font-bold text-[#0F294A] mt-0.5">
                  {today.currentStatus === 'working'
                    ? liveElapsedText
                    : formatHours(today.todayHours)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                Yesterday: {formatHours(today.yesterdayHours)} · Month: {today.monthlyTotalHours.toFixed(1)} hrs
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onCheckIn}
                  disabled={!canCheckIn || actionLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Check In</span>
                </button>
                <button
                  type="button"
                  onClick={onCheckOut}
                  disabled={!canCheckOut || actionLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:bg-slate-100 disabled:text-slate-400 text-slate-900 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Check Out</span>
                </button>
              </div>
            </div>
          </div>

          {/* 5. Upcoming Holidays */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Upcoming Holidays
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('calendar')}
                className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
              >
                View Calendar
              </button>
            </div>

            {holidays.length === 0 ? (
              <p className="text-xs text-slate-500">No upcoming holidays scheduled.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {holidays.slice(0, 5).map((h) => (
                  <div
                    key={h.id}
                    className="py-2.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{h.name}</p>
                      <p className="text-[11px] text-slate-500">{h.type}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono tabular-nums font-semibold text-slate-900">
                        {h.date}
                      </p>
                      <p className="text-[11px] text-slate-500">{getWeekdayName(h.date)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ADDITIONAL HOME DASHBOARD SECTIONS (Connected to Live Database) */}
      {homeInsights && (
        <div className="space-y-5 pt-2">
          {/* 10. Quick Actions */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">Quick Actions</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Direct shortcuts to your core Nexora Technologies workflows
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigateTab('leave')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plane className="w-3.5 h-3.5" />
                  <span>Apply Leave</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('attendance')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <CalendarCheck className="w-3.5 h-3.5" />
                  <span>View Attendance</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('profile')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                  <span>My Profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('my-records')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                  <span>My Records</span>
                </button>
              </div>
            </div>
          </div>

          {/* 1. Today's Employee Overview */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Today’s Employee Overview
                </h2>
                <p className="text-xs text-slate-500">
                  Live {homeInsights.scopeLabel.toLowerCase()} status · {homeInsights.scopeSubject}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {homeInsights.employeeOverview.notCheckedIn} not checked in ·{' '}
                {homeInsights.employeeOverview.checkedOut} checked out
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5">
                <p className="text-[11px] font-medium text-slate-500">
                  {homeInsights.scopeLabel === 'Company'
                    ? 'Total Employees'
                    : homeInsights.scopeLabel === 'Team'
                    ? 'Total Team'
                    : 'Department Total'}
                </p>
                <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                  {homeInsights.employeeOverview.totalEmployees}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5">
                <p className="text-[11px] font-medium text-slate-500">Present Today</p>
                <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                  {homeInsights.employeeOverview.present}
                </p>
              </div>
              <div className="rounded-lg bg-blue-50/70 border border-blue-200/80 p-3.5">
                <p className="text-[11px] font-medium text-[#1D4ED8]">Currently Working</p>
                <p className="font-display text-2xl font-bold text-[#0F294A] font-mono tabular-nums mt-1">
                  {homeInsights.employeeOverview.currentlyWorking}
                </p>
              </div>
              <div className="rounded-lg bg-amber-50/70 border border-amber-200/80 p-3.5">
                <p className="text-[11px] font-medium text-amber-800">On Leave</p>
                <p className="font-display text-2xl font-bold text-amber-900 font-mono tabular-nums mt-1">
                  {homeInsights.employeeOverview.onLeave}
                </p>
              </div>
              <div className="rounded-lg bg-red-50/70 border border-red-200/80 p-3.5 col-span-2 sm:col-span-1">
                <p className="text-[11px] font-medium text-red-700">Absent</p>
                <p className="font-display text-2xl font-bold text-red-800 font-mono tabular-nums mt-1">
                  {homeInsights.employeeOverview.absent}
                </p>
              </div>
            </div>
          </div>

          {/* Row: Live Team Availability (2) & Attendance Percentage Chart (9) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* 2. Live Team Availability */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Live Team Availability
                  </h3>
                  <p className="text-xs text-slate-500">
                    Real-time check-in status across {homeInsights.scopeSubject}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'working', label: 'Working' },
                      { id: 'checked_out', label: 'Out' },
                      { id: 'on_leave', label: 'Leave' },
                      { id: 'absent', label: 'Absent' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAvailabilityFilter(tab.id)}
                      className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        availabilityFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const filteredAvail =
                  availabilityFilter === 'all'
                    ? homeInsights.liveAvailability
                    : homeInsights.liveAvailability.filter(
                        (m) => m.currentStatus === availabilityFilter
                      );
                if (filteredAvail.length === 0) {
                  return (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      No staff members currently match this availability status.
                    </p>
                  );
                }
                return (
                  <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto pr-1">
                    {filteredAvail.map((member) => {
                      const avail = getAvailabilityText(member.currentStatus);
                      return (
                        <div
                          key={member.id}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar
                              name={member.name}
                              avatarUrl={member.avatarUrl}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {member.name}{' '}
                                <span className="font-mono font-normal text-slate-400">
                                  · {member.employeeId}
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {member.designation} · {member.departmentName}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className={`text-xs font-semibold ${avail.textClass}`}>
                              {avail.label}
                            </p>
                            <p className="text-[11px] font-mono tabular-nums text-slate-500">
                              {member.checkInTime
                                ? `In ${formatTimeShort(member.checkInTime)} · ${formatHours(member.todayHours)}`
                                : 'No active punch'}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* 9. Attendance Percentage Chart */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Attendance Percentage Chart
                </h3>
                <p className="text-xs text-slate-500">
                  {homeInsights.workingHoursAnalytics.scopeMode === 'personal'
                    ? 'Your recorded attendance rate across working days'
                    : `${homeInsights.scopeLabel} attendance rate across recorded shifts`}
                </p>
              </div>
              <AttendancePercentageChart
                overallRate={homeInsights.attendancePercentage.overallRate}
                presentPct={homeInsights.attendancePercentage.presentPct}
                onLeavePct={homeInsights.attendancePercentage.onLeavePct}
                absentPct={homeInsights.attendancePercentage.absentPct}
                totalTrackedRecords={homeInsights.attendancePercentage.totalTrackedRecords}
                dailyRates={homeInsights.attendancePercentage.dailyRates}
              />
            </div>
          </div>

          {/* Row: Working Hours Analytics (4) & Leave Summary (3) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* 4. Working Hours Analytics */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Working Hours Analytics
                  </h3>
                  <p className="text-xs text-slate-500">
                    {homeInsights.workingHoursAnalytics.scopeMode === 'personal'
                      ? 'Your daily, weekly, and monthly attendance hours'
                      : `Aggregated ${homeInsights.scopeLabel.toLowerCase()} hours from verified records`}
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-600">
                  Avg {homeInsights.workingHoursAnalytics.avgDailyHours.toFixed(1)}h / shift
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3">
                  <p className="text-[11px] text-slate-500">Daily Hours</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                    {homeInsights.workingHoursAnalytics.dailyHours.toFixed(1)}h
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3">
                  <p className="text-[11px] text-slate-500">Weekly Hours</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                    {homeInsights.workingHoursAnalytics.weeklyHours.toFixed(1)}h
                  </p>
                </div>
                <div className="rounded-lg bg-blue-50/70 border border-blue-200/80 p-3">
                  <p className="text-[11px] text-[#1D4ED8] font-medium">Monthly Hours</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-[#0F294A] mt-0.5">
                    {homeInsights.workingHoursAnalytics.monthlyHours.toFixed(1)}h
                  </p>
                </div>
              </div>

              {homeInsights.workingHoursAnalytics.dailyBreakdown.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-[11px] font-semibold text-slate-600">
                    Recent 7-Day Hours Breakdown
                  </p>
                  {(() => {
                    const maxHrs = Math.max(
                      1,
                      ...homeInsights.workingHoursAnalytics.dailyBreakdown.map((d) => d.hours)
                    );
                    return (
                      <div className="space-y-2">
                        {homeInsights.workingHoursAnalytics.dailyBreakdown.map((item) => {
                          const pct = Math.min(100, Math.round((item.hours / maxHrs) * 100));
                          return (
                            <div key={item.date} className="flex items-center gap-3 text-xs">
                              <span className="w-14 font-mono tabular-nums text-slate-500 shrink-0">
                                {item.label}
                              </span>
                              <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#2563EB] rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="w-12 text-right font-mono tabular-nums font-medium text-slate-800 shrink-0">
                                {item.hours.toFixed(1)}h
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* 3. Leave Summary */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Leave Summary
                  </h3>
                  <p className="text-xs text-slate-500">
                    {profile.role === 'employee'
                      ? 'Your leave requests by status'
                      : `${homeInsights.scopeLabel} leave requests overview`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onNavigateTab(profile.role === 'supervisor' ? 'leave-approvals' : 'leave')
                  }
                  className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {profile.role === 'employee' ? 'Manage Leaves' : 'Review Leaves'}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg bg-amber-50/70 border border-amber-200/80 p-3">
                  <p className="text-[11px] font-medium text-amber-800">Pending</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-amber-900 mt-0.5">
                    {homeInsights.leaveSummary.pending}
                  </p>
                </div>
                <div className="rounded-lg bg-emerald-50/70 border border-emerald-200/80 p-3">
                  <p className="text-[11px] font-medium text-emerald-800">Approved</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-emerald-900 mt-0.5">
                    {homeInsights.leaveSummary.approved}
                  </p>
                </div>
                <div className="rounded-lg bg-red-50/70 border border-red-200/80 p-3">
                  <p className="text-[11px] font-medium text-red-700">Rejected</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-red-800 mt-0.5">
                    {homeInsights.leaveSummary.rejected}
                  </p>
                </div>
                <div className="rounded-lg bg-blue-50/70 border border-blue-200/80 p-3">
                  <p className="text-[11px] font-medium text-[#1D4ED8]">Upcoming</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-[#0F294A] mt-0.5">
                    {homeInsights.leaveSummary.upcoming}
                  </p>
                </div>
              </div>

              {homeInsights.leaveSummary.recentRequests.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No leave requests recorded.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {homeInsights.leaveSummary.recentRequests.map((lv) => (
                    <div
                      key={lv.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {lv.employeeName}{' '}
                          <span className="font-normal text-slate-500">· {lv.leaveType}</span>
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500">
                          {lv.startDate} → {lv.endDate} ({lv.days}d)
                        </p>
                      </div>
                      <LeaveStatusBadge status={lv.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Row: Late Check-in / Early Check-out Alerts (5) & Who's on Leave Today (6) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* 5. Late Check-in and Early Check-out Alerts */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Late Check-in & Early Check-out Alerts
                  </h3>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {homeInsights.alerts.length} recent
                </span>
              </div>

              {homeInsights.alerts.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  No late check-in or early check-out alerts recorded.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                  {homeInsights.alerts.map((al) => (
                    <div
                      key={al.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {al.employeeName}{' '}
                          <span className="font-mono font-normal text-slate-400">
                            · {al.employeeId}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500">{al.detail}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className={`text-[11px] font-semibold ${
                            al.type === 'late_check_in' ? 'text-amber-700' : 'text-red-700'
                          }`}
                        >
                          {al.type === 'late_check_in' ? 'Late Check-In' : 'Early Check-Out'}
                        </span>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500">
                          {al.date} · {formatTimeShort(al.time)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 6. Who's on Leave Today */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Plane className="w-4 h-4 text-[#2563EB]" />
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Who’s on Leave Today
                  </h3>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {homeInsights.onLeaveToday.length} on leave
                </span>
              </div>

              {homeInsights.onLeaveToday.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  Full attendance scheduled — nobody in {homeInsights.scopeSubject} is on leave today.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                  {homeInsights.onLeaveToday.map((person) => (
                    <div
                      key={person.userId}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          name={person.name}
                          avatarUrl={person.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">
                            {person.name}{' '}
                            <span className="font-mono font-normal text-slate-400">
                              · {person.employeeId}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {person.designation} · {person.departmentName}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-[11px] font-semibold text-amber-700">
                          {person.leaveType}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500">
                          {person.startDate} → {person.endDate} ({person.days}d)
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Row: Announcements & Notifications (7) + Birthdays & Work Anniversaries (8) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* 7. Company Announcements and Notifications */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  {commTab === 'announcements' ? (
                    <Megaphone className="w-4 h-4 text-[#2563EB]" />
                  ) : (
                    <Bell className="w-4 h-4 text-[#2563EB]" />
                  )}
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Company Announcements & Notifications
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setCommTab('announcements')}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        commTab === 'announcements'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Announcements ({announcements.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommTab('notifications')}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        commTab === 'notifications'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Notifications ({notifications.filter((n) => !n.read).length} unread)
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('feeds')}
                    className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Open Feeds
                  </button>
                </div>
              </div>

              {commTab === 'announcements' ? (
                announcements.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No company announcements posted.</p>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                    {announcements.slice(0, 5).map((ann) => (
                      <div key={ann.id} className="py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900">{ann.title}</p>
                          <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                            {ann.createdAt.slice(0, 10)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">{ann.content}</p>
                        <p className="text-[11px] text-slate-500">
                          {ann.category} · Posted by {ann.authorName}
                        </p>
                      </div>
                    ))}
                  </div>
                )
              ) : notifications.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">You have no notifications right now.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                  {notifications.slice(0, 6).map((notif) => (
                    <div
                      key={notif.id}
                      className="py-2.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p
                          className={`font-semibold ${
                            notif.read ? 'text-slate-700' : 'text-[#0F294A]'
                          }`}
                        >
                          {notif.title}
                        </p>
                        <p className="text-slate-600">{notif.message}</p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-400">
                          {notif.createdAt.slice(0, 10)}
                        </p>
                      </div>
                      {!notif.read && onMarkNotificationRead && (
                        <button
                          type="button"
                          onClick={() => onMarkNotificationRead(notif.id)}
                          className="text-[11px] font-semibold text-[#2563EB] hover:underline shrink-0 cursor-pointer whitespace-nowrap"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 8. Employee Birthdays and Work Anniversaries */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Cake className="w-4 h-4 text-[#2563EB]" />
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Birthdays & Work Anniversaries
                  </h3>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  Next 45 days
                </span>
              </div>

              {homeInsights.celebrations.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  No upcoming employee birthdays or work anniversaries in the next 45 days.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                  {homeInsights.celebrations.map((cel) => (
                    <div
                      key={cel.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar name={cel.name} avatarUrl={cel.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{cel.name}</p>
                          <p className="text-[11px] text-slate-500 truncate flex items-center gap-1">
                            {cel.type === 'birthday' ? (
                              <Cake className="w-3 h-3 text-amber-600 shrink-0" />
                            ) : (
                              <Award className="w-3 h-3 text-[#2563EB] shrink-0" />
                            )}
                            <span>
                              {cel.milestone} · {cel.departmentName}
                            </span>
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono tabular-nums font-semibold text-slate-900">
                          {cel.dateLabel}
                        </p>
                        <p
                          className={`text-[11px] font-medium ${
                            cel.isToday ? 'text-[#2563EB]' : 'text-slate-500'
                          }`}
                        >
                          {cel.isToday ? 'Today' : `In ${cel.daysUntil}d`}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
