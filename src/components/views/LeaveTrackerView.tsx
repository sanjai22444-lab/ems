import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Baby,
  Calendar as CalendarIcon,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Coins,
  Download,
  FileSpreadsheet,
  HeartHandshake,
  List,
  MoreHorizontal,
  Plus,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { exportToExcel, exportToPdf } from '../../lib/export';
import type {
  AttendanceRecord,
  Holiday,
  LeaveBalance,
  LeaveDuration,
  LeaveRequest,
  LeaveType,
  UserPublic,
} from '../../types/ems';
import { LeaveStatusBadge } from '../Brand';

interface LeaveTrackerViewProps {
  profile: UserPublic;
  leaveRequests: LeaveRequest[];
  allHolidays: Holiday[];
  attendanceHistory: AttendanceRecord[];
  onRefresh: () => Promise<void>;
  onOpenSupervisorUploadLeave?: () => void;
}

const APPLY_LEAVE_TYPES: LeaveType[] = [
  'Annual Leave',
  'Encashment Leave',
  'Maternity Leave',
  'Optional Holidays',
  'Paternity Leave',
  'Sick Leave',
  'Emergency Leave',
];

function getBalanceKey(leaveType: LeaveType): keyof LeaveBalance {
  const map: Record<LeaveType, keyof LeaveBalance> = {
    'Annual Leave': 'annual',
    'Encashment Leave': 'encashment',
    'Maternity Leave': 'maternity',
    'Optional Holidays': 'optionalHolidays',
    'Paternity Leave': 'paternity',
    'Sick Leave': 'sick',
    'Emergency Leave': 'emergency',
    'Casual Leave': 'casual',
    'Paid Leave': 'paid',
  };
  return map[leaveType];
}

function countWeekdays(startDate: string, endDate: string): number {
  if (!startDate || !endDate || endDate < startDate) return 0;
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const cur = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  let count = 0;
  while (cur <= end) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) count += 1;
    cur.setDate(cur.getDate() + 1);
  }
  return count > 0 ? count : 1;
}

type TimelineItem =
  | {
      kind: 'leave';
      sortDate: string;
      id: string;
      leave: LeaveRequest;
    }
  | {
      kind: 'holiday';
      sortDate: string;
      id: string;
      holiday: Holiday;
    };

export function LeaveTrackerView({
  profile,
  leaveRequests,
  allHolidays,
  attendanceHistory,
  onRefresh,
  onOpenSupervisorUploadLeave,
}: LeaveTrackerViewProps) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const todayStr = `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [calendarMonth, setCalendarMonth] = useState<number>(now.getMonth());
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(todayStr);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  // Apply Leave Modal State
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [leaveType, setLeaveType] = useState<LeaveType>('Annual Leave');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [duration, setDuration] = useState<LeaveDuration>('Full Day');
  const [teamEmail, setTeamEmail] = useState(
    profile.teamName
      ? `${profile.teamName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}@nexora.tech`
      : 'team-updates@nexora.tech'
  );
  const [reason, setReason] = useState('');
  const [applySubmitting, setApplySubmitting] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  // Supervisor-Only Upload Holidays Modal State
  const [showHolidayModal, setShowHolidayModal] = useState(false);
  const [holidayName, setHolidayName] = useState('');
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayType, setHolidayType] = useState<Holiday['type']>('Company Holiday');
  const [holidayDesc, setHolidayDesc] = useState('');
  const [holidaySubmitting, setHolidaySubmitting] = useState(false);
  const [holidayError, setHolidayError] = useState<string | null>(null);

  const [pageNotice, setPageNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const isSupervisor = profile.role === 'supervisor';

  useEffect(() => {
    if (!moreOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [moreOpen]);

  const handleYearChange = (delta: number) => {
    const nextYear = selectedYear + delta;
    setSelectedYear(nextYear);
    setSelectedCalendarDate(
      `${nextYear}-${String(calendarMonth + 1).padStart(2, '0')}-01`
    );
  };

  // Metrics for selected year
  const yearPrefix = String(selectedYear);
  const yearLeaves = useMemo(
    () =>
      leaveRequests.filter(
        (l) => l.startDate.startsWith(yearPrefix) || l.endDate.startsWith(yearPrefix)
      ),
    [leaveRequests, yearPrefix]
  );

  const yearHolidays = useMemo(
    () => allHolidays.filter((h) => h.date.startsWith(yearPrefix)),
    [allHolidays, yearPrefix]
  );

  const leaveBookedThisYear = useMemo(
    () =>
      yearLeaves
        .filter((l) => l.status === 'Approved' || l.status === 'Pending')
        .reduce((sum, l) => sum + l.days, 0),
    [yearLeaves]
  );

  const totalAbsentDaysThisYear = useMemo(
    () =>
      attendanceHistory.filter(
        (a) => a.date.startsWith(yearPrefix) && a.status === 'absent'
      ).length,
    [attendanceHistory, yearPrefix]
  );

  // Separate Upcoming Leaves & Holidays vs Past Leaves & Holidays
  const upcomingItems = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [];
    for (const lv of yearLeaves) {
      if (lv.endDate >= todayStr && lv.status !== 'Rejected' && lv.status !== 'Cancelled') {
        items.push({ kind: 'leave', sortDate: lv.startDate, id: lv.id, leave: lv });
      }
    }
    for (const hol of yearHolidays) {
      if (hol.date >= todayStr) {
        items.push({ kind: 'holiday', sortDate: hol.date, id: hol.id, holiday: hol });
      }
    }
    return items.sort((a, b) => a.sortDate.localeCompare(b.sortDate));
  }, [yearLeaves, yearHolidays, todayStr]);

  const pastItems = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [];
    for (const lv of yearLeaves) {
      if (lv.endDate < todayStr || lv.status === 'Rejected' || lv.status === 'Cancelled') {
        items.push({ kind: 'leave', sortDate: lv.startDate, id: lv.id, leave: lv });
      }
    }
    for (const hol of yearHolidays) {
      if (hol.date < todayStr) {
        items.push({ kind: 'holiday', sortDate: hol.date, id: hol.id, holiday: hol });
      }
    }
    return items.sort((a, b) => b.sortDate.localeCompare(a.sortDate));
  }, [yearLeaves, yearHolidays, todayStr]);

  // 5 Required Leave Balance Cards
  const balanceCards: Array<{
    type: LeaveType;
    key: keyof LeaveBalance;
    Icon: typeof CalendarDays;
    iconBg: string;
    iconColor: string;
  }> = [
    {
      type: 'Annual Leave',
      key: 'annual',
      Icon: CalendarDays,
      iconBg: 'bg-blue-50',
      iconColor: 'text-[#2563EB]',
    },
    {
      type: 'Encashment Leave',
      key: 'encashment',
      Icon: Coins,
      iconBg: 'bg-emerald-50',
      iconColor: 'text-emerald-700',
    },
    {
      type: 'Maternity Leave',
      key: 'maternity',
      Icon: HeartHandshake,
      iconBg: 'bg-amber-50',
      iconColor: 'text-amber-700',
    },
    {
      type: 'Optional Holidays',
      key: 'optionalHolidays',
      Icon: Sparkles,
      iconBg: 'bg-indigo-50',
      iconColor: 'text-indigo-700',
    },
    {
      type: 'Paternity Leave',
      key: 'paternity',
      Icon: Baby,
      iconBg: 'bg-slate-100',
      iconColor: 'text-[#0F294A]',
    },
  ];

  // Apply Leave calculations
  const calculatedDays = useMemo(() => {
    const base = countWeekdays(fromDate, toDate);
    if (base <= 0) return 0;
    if (duration === 'Half Day') {
      return fromDate === toDate ? 0.5 : Math.max(0.5, base - 0.5);
    }
    return base;
  }, [fromDate, toDate, duration]);

  const selectedTypeBal = profile.leaveBalance[getBalanceKey(leaveType)] ?? {
    total: 0,
    used: 0,
  };
  const selectedTypeAvailable = Math.max(0, selectedTypeBal.total - selectedTypeBal.used);
  const exceedsBalance = calculatedDays > 0 && calculatedDays > selectedTypeAvailable;

  const openApplyModal = (preselectedType?: LeaveType) => {
    setApplyError(null);
    if (preselectedType) setLeaveType(preselectedType);
    setShowApplyModal(true);
  };

  const handleApplySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setApplyError(null);
    setPageNotice(null);

    if (!fromDate || !toDate || !teamEmail.trim() || !reason.trim()) {
      setApplyError('Please complete all required fields before submitting.');
      return;
    }
    if (toDate < fromDate) {
      setApplyError('To Date cannot be earlier than From Date.');
      return;
    }
    if (exceedsBalance) {
      setApplyError(
        `Insufficient ${leaveType} balance (${selectedTypeAvailable} day(s) available, ${calculatedDays} requested).`
      );
      return;
    }

    setApplySubmitting(true);
    try {
      await apiFetch('/api/leaves', {
        method: 'POST',
        body: JSON.stringify({
          leaveType,
          startDate: fromDate,
          endDate: toDate,
          duration,
          teamEmail: teamEmail.trim(),
          reason: reason.trim(),
        }),
      });
      setShowApplyModal(false);
      setFromDate('');
      setToDate('');
      setDuration('Full Day');
      setReason('');
      setPageNotice({
        type: 'ok',
        text: `Leave request submitted (${leaveType}, ${calculatedDays} day${
          calculatedDays === 1 ? '' : 's'
        }) and routed to ${profile.supervisorName ?? 'your Supervisor'}.`,
      });
      await onRefresh();
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : 'Unable to submit leave request.');
    } finally {
      setApplySubmitting(false);
    }
  };

  const handleCancelLeave = async (leaveId: string) => {
    setPageNotice(null);
    setCancellingId(leaveId);
    try {
      await apiFetch(`/api/leaves/${leaveId}/cancel`, { method: 'POST' });
      setPageNotice({ type: 'ok', text: 'Leave request cancelled.' });
      await onRefresh();
    } catch (err) {
      setPageNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to cancel leave request.',
      });
    } finally {
      setCancellingId(null);
    }
  };

  const handleHolidaySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setHolidayError(null);
    if (!holidayName.trim() || !holidayDate) {
      setHolidayError('Holiday Name and Date are required.');
      return;
    }
    setHolidaySubmitting(true);
    try {
      await apiFetch('/api/holidays', {
        method: 'POST',
        body: JSON.stringify({
          name: holidayName.trim(),
          date: holidayDate,
          type: holidayType,
          description: holidayDesc.trim(),
        }),
      });
      setShowHolidayModal(false);
      setHolidayName('');
      setHolidayDate('');
      setHolidayDesc('');
      setPageNotice({
        type: 'ok',
        text: `Holiday "${holidayName.trim()}" (${holidayDate}) added to Nexora Technologies calendar.`,
      });
      await onRefresh();
    } catch (err) {
      setHolidayError(err instanceof Error ? err.message : 'Unable to upload holiday.');
    } finally {
      setHolidaySubmitting(false);
    }
  };

  // Calendar Grid Helpers for Calendar View
  const firstDayOfMonth = new Date(selectedYear, calendarMonth, 1);
  const startDayOfWeek = firstDayOfMonth.getDay();
  const daysInMonth = new Date(selectedYear, calendarMonth + 1, 0).getDate();
  const calendarMonthLabel = firstDayOfMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const calendarCells: Array<{ day: number | null; dateStr?: string }> = [];
  for (let i = 0; i < startDayOfWeek; i++) calendarCells.push({ day: null });
  for (let d = 1; d <= daysInMonth; d++) {
    calendarCells.push({
      day: d,
      dateStr: `${selectedYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(d).padStart(
        2,
        '0'
      )}`,
    });
  }

  const holidayMap = useMemo(() => {
    const map = new Map<string, Holiday>();
    for (const h of allHolidays) map.set(h.date, h);
    return map;
  }, [allHolidays]);

  const getLeavesOnDate = (dateStr: string) =>
    leaveRequests.filter(
      (l) => l.status !== 'Cancelled' && l.startDate <= dateStr && l.endDate >= dateStr
    );

  const selectedDayLeaves = getLeavesOnDate(selectedCalendarDate);
  const selectedDayHoliday = holidayMap.get(selectedCalendarDate);

  const exportLeaveExcel = () => {
    setMoreOpen(false);
    exportToExcel(
      `nexora-leave-tracker-${selectedYear}`,
      `Leave ${selectedYear}`,
      [
        { header: 'Type', key: 'type' },
        { header: 'From', key: 'startDate' },
        { header: 'To', key: 'endDate' },
        { header: 'Duration', key: 'duration' },
        { header: 'Days', key: 'days' },
        { header: 'Team Email', key: 'teamEmail' },
        { header: 'Status', key: 'status' },
        { header: 'Reason', key: 'reason' },
      ],
      yearLeaves.map((l) => ({
        type: l.leaveType,
        startDate: l.startDate,
        endDate: l.endDate,
        duration: l.duration ?? 'Full Day',
        days: l.days,
        teamEmail: l.teamEmail ?? '',
        status: l.status,
        reason: l.reason,
      }))
    );
  };

  const exportLeavePdf = () => {
    setMoreOpen(false);
    exportToPdf(
      `nexora-leave-tracker-${selectedYear}`,
      `${profile.name} — Leave Statement (${selectedYear})`,
      `${profile.employeeId} · ${profile.departmentName}`,
      [
        { header: 'Type', key: 'type' },
        { header: 'From', key: 'startDate' },
        { header: 'To', key: 'endDate' },
        { header: 'Days', key: 'days' },
        { header: 'Status', key: 'status' },
      ],
      yearLeaves.map((l) => ({
        type: l.leaveType,
        startDate: l.startDate,
        endDate: l.endDate,
        days: l.days,
        status: l.status,
      }))
    );
  };

  const renderTimelineTable = (
    title: string,
    subtitle: string,
    items: TimelineItem[],
    emptyText: string,
    allowCancel: boolean
  ) => (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500">
          {items.length} record{items.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
              <th className="py-3 px-4">Date(s)</th>
              <th className="py-3 px-4">Leave Type / Holiday</th>
              <th className="py-3 px-4 text-right">Days</th>
              <th className="py-3 px-4">Details / Reason</th>
              <th className="py-3 px-4">Approval Status</th>
              {allowCancel && <th className="py-3 px-4 text-right">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={allowCancel ? 6 : 5}
                  className="py-8 text-center text-slate-500"
                >
                  {emptyText}
                </td>
              </tr>
            ) : (
              items.map((item) => {
                if (item.kind === 'holiday') {
                  const h = item.holiday;
                  return (
                    <tr key={`hol-${h.id}`} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {h.date}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#0F294A]">{h.name}</p>
                        <p className="text-[11px] text-slate-500">{h.type}</p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        1
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">{h.description}</td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border text-xs font-medium bg-blue-50 text-[#1D4ED8] border-blue-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
                          Holiday
                        </span>
                      </td>
                      {allowCancel && <td className="py-3.5 px-4 text-right text-slate-400">—</td>}
                    </tr>
                  );
                }

                const lv = item.leave;
                const canCancel =
                  allowCancel &&
                  (lv.status === 'Pending' ||
                    (lv.status === 'Approved' && lv.endDate >= todayStr));

                return (
                  <tr key={`lv-${lv.id}`} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {lv.startDate === lv.endDate
                        ? lv.startDate
                        : `${lv.startDate} → ${lv.endDate}`}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="font-semibold text-slate-900">{lv.leaveType}</p>
                      {lv.duration === 'Half Day' && (
                        <p className="text-[11px] text-slate-500">Half Day</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {lv.days}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 max-w-sm">
                      <p className="truncate" title={lv.reason}>
                        {lv.reason}
                      </p>
                      {lv.reviewComment && (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Reviewer ({lv.reviewedByName}): {lv.reviewComment}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <LeaveStatusBadge status={lv.status} />
                    </td>
                    {allowCancel && (
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {canCancel ? (
                          <button
                            type="button"
                            disabled={cancellingId === lv.id}
                            onClick={() => handleCancelLeave(lv.id)}
                            className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                          >
                            {cancellingId === lv.id ? 'Cancelling...' : 'Cancel'}
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* 1. Main Leave Tracker Top Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        {/* Left Summary Stats: Leave Booked + Total Absent Days */}
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="text-xs text-slate-500">Leave booked this year</p>
            <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {leaveBookedThisYear}{' '}
              <span className="text-xs font-sans font-normal text-slate-500">day(s)</span>
            </p>
          </div>
          <div className="h-9 w-px bg-slate-200 hidden sm:block" />
          <div>
            <p className="text-xs text-slate-500">Total absent days</p>
            <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {totalAbsentDaysThisYear}{' '}
              <span className="text-xs font-sans font-normal text-slate-500">day(s)</span>
            </p>
          </div>
        </div>

        {/* Center: Leave Year Navigation */}
        <div className="flex items-center gap-2 self-start xl:self-auto">
          <button
            type="button"
            onClick={() => handleYearChange(-1)}
            className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            aria-label="Previous leave year"
            title="Previous year"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
            01-Jan-{selectedYear} – 31-Dec-{selectedYear}
          </div>
          <button
            type="button"
            onClick={() => handleYearChange(1)}
            className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            aria-label="Next leave year"
            title="Next year"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Right Controls: View Toggle, Apply Leave, Upload Holidays (Supervisor-Only), More Options */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="List view"
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                viewMode === 'calendar'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Calendar view"
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => openApplyModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Apply Leave</span>
          </button>

          {isSupervisor && (
            <button
              type="button"
              onClick={() => {
                setHolidayError(null);
                setShowHolidayModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#0F294A] bg-white hover:bg-slate-50 text-[#0F294A] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Holidays</span>
            </button>
          )}

          {/* More Options Menu */}
          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
              aria-label="More options"
              title="More options"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {moreOpen && (
              <div className="absolute right-0 mt-2 w-52 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-30 text-xs">
                <button
                  type="button"
                  onClick={exportLeaveExcel}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Export Leave Excel</span>
                </button>
                <button
                  type="button"
                  onClick={exportLeavePdf}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#0F294A]" />
                  <span>Export Leave PDF</span>
                </button>
                {isSupervisor && onOpenSupervisorUploadLeave && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenSupervisorUploadLeave();
                    }}
                    className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 border-t border-slate-100 mt-1 pt-2 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Upload Team Leave CSV</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {pageNotice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            pageNotice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{pageNotice.text}</span>
          <button
            type="button"
            onClick={() => setPageNotice(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. Five Leave Balance Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {balanceCards.map(({ type, key, Icon, iconBg, iconColor }) => {
          const bal = profile.leaveBalance[key] ?? { total: 0, used: 0 };
          const available = Math.max(0, bal.total - bal.used);
          return (
            <button
              key={type}
              type="button"
              onClick={() => openApplyModal(type)}
              className="bg-white border border-slate-200 hover:border-[#2563EB]/50 rounded-xl p-5 text-left transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-xs font-semibold text-slate-800">{type}</span>
                <span
                  className={`w-8 h-8 rounded-lg ${iconBg} ${iconColor} flex items-center justify-center shrink-0`}
                >
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] text-slate-500">Available</span>
                  <span className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
                    {available}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                  <span>Booked</span>
                  <span className="font-mono tabular-nums font-medium text-slate-700">
                    {bal.used} / {bal.total} days
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 3 & 4. List View vs. Calendar View */}
      {viewMode === 'list' ? (
        <div className="space-y-6">
          {renderTimelineTable(
            'Upcoming Leaves & Holidays',
            `Scheduled leaves and observed holidays for ${selectedYear} (from ${todayStr})`,
            upcomingItems,
            `No upcoming leaves or holidays remaining in ${selectedYear}.`,
            true
          )}

          {renderTimelineTable(
            'Past Leaves & Holidays',
            `Completed, rejected, cancelled leaves and past holidays in ${selectedYear}`,
            pastItems,
            `No past leave requests or holidays recorded for ${selectedYear}.`,
            false
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Leave & Holiday Calendar ({selectedYear})
                </h3>
                <p className="text-xs text-slate-500">
                  Click any day to inspect approved leaves, pending requests, or company holidays
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (calendarMonth === 0) {
                      setCalendarMonth(11);
                      setSelectedYear((y) => y - 1);
                    } else {
                      setCalendarMonth((m) => m - 1);
                    }
                  }}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-semibold text-slate-900 min-w-[125px] text-center">
                  {calendarMonthLabel}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (calendarMonth === 11) {
                      setCalendarMonth(0);
                      setSelectedYear((y) => y + 1);
                    } else {
                      setCalendarMonth((m) => m + 1);
                    }
                  }}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-4 flex-wrap text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                Approved Leave
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-orange-500" />
                Pending Request
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" />
                Holiday
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
                Rejected
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-500">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell.day || !cell.dateStr) {
                  return <div key={`empty-${idx}`} className="h-16 rounded-lg bg-slate-50/50" />;
                }
                const hol = holidayMap.get(cell.dateStr);
                const dayLeaves = getLeavesOnDate(cell.dateStr);
                const approved = dayLeaves.find((l) => l.status === 'Approved');
                const pending = dayLeaves.find((l) => l.status === 'Pending');
                const rejected = dayLeaves.find((l) => l.status === 'Rejected');
                const dow = (startDayOfWeek + cell.day - 1) % 7;
                const isWeekend = dow === 0 || dow === 6;
                const isSelected = cell.dateStr === selectedCalendarDate;

                let tone = 'bg-white border-slate-200 text-slate-700';
                let label = isWeekend ? 'Weekend' : '';

                if (hol) {
                  tone = 'bg-blue-50 border-blue-200 text-[#0F294A]';
                  label = hol.name;
                } else if (approved) {
                  tone = 'bg-emerald-50 border-emerald-200 text-emerald-900';
                  label = approved.leaveType;
                } else if (pending) {
                  tone = 'bg-orange-50 border-orange-200 text-orange-900';
                  label = `Pending · ${pending.leaveType}`;
                } else if (rejected) {
                  tone = 'bg-red-50 border-red-200 text-red-900';
                  label = `Rejected`;
                } else if (isWeekend) {
                  tone = 'bg-slate-50 border-slate-100 text-slate-400';
                }

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedCalendarDate(cell.dateStr!)}
                    className={`h-16 p-1.5 rounded-lg border flex flex-col justify-between text-left cursor-pointer transition-all ${tone} ${
                      isSelected ? 'ring-2 ring-[#2563EB]' : ''
                    }`}
                  >
                    <span className="text-xs font-mono tabular-nums font-semibold">
                      {cell.day}
                    </span>
                    {label && (
                      <span className="text-[10px] font-medium truncate w-full" title={label}>
                        {label}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs text-slate-500">Selected Date</p>
                <h4 className="font-mono text-base font-bold text-slate-900">
                  {selectedCalendarDate}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFromDate(selectedCalendarDate);
                  setToDate(selectedCalendarDate);
                  openApplyModal();
                }}
                className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
              >
                Apply Here
              </button>
            </div>

            {selectedDayHoliday && (
              <div className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 space-y-1">
                <p className="text-xs font-bold text-[#0F294A]">{selectedDayHoliday.name}</p>
                <p className="text-[11px] text-[#1D4ED8]">{selectedDayHoliday.type}</p>
                <p className="text-xs text-slate-600">{selectedDayHoliday.description}</p>
              </div>
            )}

            {selectedDayLeaves.length === 0 ? (
              <p className="text-xs text-slate-500">
                No leave requests recorded for {selectedCalendarDate}.
              </p>
            ) : (
              <div className="space-y-3">
                {selectedDayLeaves.map((lv) => (
                  <div
                    key={lv.id}
                    className="p-3.5 rounded-lg border border-slate-200 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{lv.leaveType}</span>
                      <LeaveStatusBadge status={lv.status} />
                    </div>
                    <p className="font-mono text-[11px] text-slate-500">
                      {lv.startDate} → {lv.endDate} ({lv.days}d · {lv.duration ?? 'Full Day'})
                    </p>
                    <p className="text-slate-600">{lv.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. Apply for Leave Centered Modal Popup */}
      {showApplyModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="apply-leave-modal-title"
        >
          <form
            onSubmit={handleApplySubmit}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full shadow-2xl overflow-hidden my-8"
          >
            <div className="px-6 py-4 bg-[#0F294A] text-white flex items-center justify-between">
              <div>
                <h3 id="apply-leave-modal-title" className="font-display text-base font-bold">
                  Apply for Leave
                </h3>
                <p className="text-[11px] text-slate-300">
                  Approver: {profile.supervisorName ?? 'Department Supervisor'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowApplyModal(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {applyError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                  {applyError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Leave Type <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                >
                  {APPLY_LEAVE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              {/* Live Available Leave Balance Display */}
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                <span className="text-slate-600">
                  Available <strong className="text-slate-900">{leaveType}</strong> Balance
                </span>
                <span className="font-mono tabular-nums font-bold text-[#0F294A]">
                  {selectedTypeAvailable} day{selectedTypeAvailable === 1 ? '' : 's'} available (
                  {selectedTypeBal.used}/{selectedTypeBal.total} used)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    From Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    required
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      if (!toDate || toDate < e.target.value) {
                        setToDate(e.target.value);
                      }
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    To Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    required
                    type="date"
                    value={toDate}
                    min={fromDate || undefined}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Leave Duration <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={duration}
                    onChange={(e) => setDuration(e.target.value as LeaveDuration)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                  >
                    <option value="Full Day">Full Day</option>
                    <option value="Half Day">Half Day</option>
                  </select>
                </div>

                <div
                  className={`px-3.5 py-2 rounded-lg border text-xs flex items-center justify-between ${
                    exceedsBalance
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : 'bg-blue-50 border-blue-200 text-[#0F294A]'
                  }`}
                >
                  <span>Total Leave Days</span>
                  <span className="font-mono tabular-nums font-bold">
                    {calculatedDays} day{calculatedDays === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Team Email ID <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  type="email"
                  value={teamEmail}
                  onChange={(e) => setTeamEmail(e.target.value)}
                  placeholder="team-alias@nexora.tech"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Reason for Leave <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Provide details for your supervisor..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowApplyModal(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={applySubmitting || exceedsBalance}
                className="px-5 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {applySubmitting ? 'Submitting...' : 'Submit'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 7. Supervisor-Only Upload Holidays Modal */}
      {showHolidayModal && isSupervisor && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-holiday-modal-title"
        >
          <form
            onSubmit={handleHolidaySubmit}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 bg-[#0F294A] text-white flex items-center justify-between">
              <div>
                <h3 id="upload-holiday-modal-title" className="font-display text-base font-bold">
                  Upload Company Holiday
                </h3>
                <p className="text-[11px] text-slate-300">
                  Immediately updates Employee Leave Tracker & Upcoming Holidays
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHolidayModal(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {holidayError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                  {holidayError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Holiday Name <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  type="text"
                  value={holidayName}
                  onChange={(e) => setHolidayName(e.target.value)}
                  placeholder="e.g., Independence Day"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    required
                    type="date"
                    value={holidayDate}
                    onChange={(e) => setHolidayDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Category</label>
                  <select
                    value={holidayType}
                    onChange={(e) => setHolidayType(e.target.value as Holiday['type'])}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Public Holiday">Public Holiday</option>
                    <option value="Company Holiday">Company Holiday</option>
                    <option value="Optional Holiday">Optional Holiday</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={holidayDesc}
                  onChange={(e) => setHolidayDesc(e.target.value)}
                  placeholder="Holiday observance note for Nexora Technologies staff..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowHolidayModal(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={holidaySubmitting}
                className="px-5 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {holidaySubmitting ? 'Saving...' : 'Save Holiday'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
