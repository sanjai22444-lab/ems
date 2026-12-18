import { useEffect, useState, type FormEvent } from 'react';
import {
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HelpCircle,
  LogIn,
  LogOut,
  Megaphone,
  Plane,
  Play,
  Plus,
  ShieldCheck,
  Square,
  Target,
  Timer,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { exportToExcel, exportToPdf } from '../../lib/export';
import type {
  ActivityLog,
  Announcement,
  AppNotification,
  AttendanceRecord,
  Department,
  DepartmentMemberInfo,
  Holiday,
  HomeDashboardInsights,
  HrCase,
  LeaveRequest,
  LiveEmployeeRow,
  PerformanceReview,
  ReportingManagerInfo,
  Shift,
  TimeEntry,
  TravelRequest,
  UserPublic,
} from '../../types/ems';
import {
  AttendanceStatusBadge,
  LeaveStatusBadge,
  UserAvatar,
  formatHours,
  formatTimeShort,
} from '../Brand';
import { AttendanceCalendarWidget } from './AttendanceCalendarWidget';
import { HomePageView } from './HomePageView';
import { LeaveTrackerView } from './LeaveTrackerView';
import { ProfileSettingsView } from './ProfileSettingsView';

export interface EmployeeDashboardData {
  profile: UserPublic;
  today: LiveEmployeeRow;
  monthlySummary: {
    month: string;
    presentDays: number;
    absentDays: number;
    leaveDays: number;
    lateDays: number;
    totalHours: number;
  };
  attendanceHistory: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  timeEntries: TimeEntry[];
  holidays: Holiday[];
  allHolidays: Holiday[];
  announcements: Announcement[];
  notifications: AppNotification[];
  performance: PerformanceReview[];
  shift: Shift | null;
  reportingManager: ReportingManagerInfo | null;
  departmentMembers: DepartmentMemberInfo[];
  travelRequests?: TravelRequest[];
  hrCases?: HrCase[];
  activityLogs?: ActivityLog[];
  departments?: Array<Department & { memberCount: number }>;
  homeInsights?: HomeDashboardInsights;
}

interface EmployeeViewsProps {
  activeTab: string;
  data: EmployeeDashboardData;
  onRefresh: () => Promise<void>;
  onUserUpdated: (user: UserPublic) => void;
  onSelectTab: (tab: string) => void;
  onOpenSupervisorUploadLeave?: () => void;
  roleSummaryText?: string;
  roleActionLabel?: string;
  onRoleAction?: () => void;
}

export function EmployeeViews({
  activeTab,
  data,
  onRefresh,
  onUserUpdated,
  onSelectTab,
  onOpenSupervisorUploadLeave,
  roleSummaryText,
  roleActionLabel,
  onRoleAction,
}: EmployeeViewsProps) {
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(Date.now());

  // Time Tracker State
  const [timerProject, setTimerProject] = useState('');
  const [timerTask, setTimerTask] = useState('');
  const [timerCategory, setTimerCategory] = useState<TimeEntry['category']>('Development');
  const [manualDate, setManualDate] = useState(new Date().toISOString().slice(0, 10));
  const [manualProject, setManualProject] = useState('');
  const [manualTask, setManualTask] = useState('');
  const [manualCategory, setManualCategory] = useState<TimeEntry['category']>('Development');
  const [manualMinutes, setManualMinutes] = useState('60');
  const [timeBusy, setTimeBusy] = useState(false);
  const [timeError, setTimeError] = useState<string | null>(null);

  const [historyFilter, setHistoryFilter] = useState<string>('all');

  // Travel & HR Cases form state
  const [travelForm, setTravelForm] = useState({
    destination: '',
    purpose: '',
    startDate: '',
    endDate: '',
    estimatedBudget: '750',
  });
  const [travelBusy, setTravelBusy] = useState(false);
  const [travelFeedback, setTravelFeedback] = useState<string | null>(null);

  const [caseForm, setCaseForm] = useState({
    subject: '',
    category: 'Attendance Regularization' as HrCase['category'],
    priority: 'Normal' as HrCase['priority'],
    description: '',
  });
  const [caseBusy, setCaseBusy] = useState(false);
  const [caseFeedback, setCaseFeedback] = useState<string | null>(null);

  const {
    profile,
    today,
    monthlySummary,
    attendanceHistory,
    leaveRequests,
    timeEntries = [],
    holidays,
    allHolidays,
    announcements,
    notifications = [],
    performance,
    shift,
    reportingManager = null,
    departmentMembers = [],
    travelRequests = [],
    hrCases = [],
    activityLogs = [],
    departments = [],
    homeInsights,
  } = data;

  const runningTimer = timeEntries.find((t) => t.status === 'running') || null;

  // Live elapsed timer when currently checked in or running a task timer
  useEffect(() => {
    if (today.currentStatus !== 'working' && !runningTimer) return;
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [today.currentStatus, runningTimer]);

  const liveElapsedText = (() => {
    if (today.currentStatus !== 'working' || !today.todayAttendance?.checkInTime) {
      return formatHours(today.todayHours);
    }
    const diffMs = Math.max(0, nowTick - new Date(today.todayAttendance.checkInTime).getTime());
    const totalSec = Math.floor(diffMs / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  })();

  const runningTimerText = (() => {
    if (!runningTimer) return '00:00:00';
    const diffMs = Math.max(0, nowTick - new Date(runningTimer.startTime).getTime());
    const totalSec = Math.floor(diffMs / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  })();

  const totalLeavePool =
    profile.leaveBalance.annual.total +
    profile.leaveBalance.encashment.total +
    profile.leaveBalance.maternity.total +
    profile.leaveBalance.optionalHolidays.total +
    profile.leaveBalance.paternity.total;

  const totalLeaveUsed =
    profile.leaveBalance.annual.used +
    profile.leaveBalance.encashment.used +
    profile.leaveBalance.maternity.used +
    profile.leaveBalance.optionalHolidays.used +
    profile.leaveBalance.paternity.used;

  const totalLeaveRemaining = Math.max(0, totalLeavePool - totalLeaveUsed);

  const handleCheckIn = async () => {
    setActionError(null);
    setActionNotice(null);
    setActionLoading(true);
    try {
      await apiFetch('/api/attendance/check-in', { method: 'POST' });
      setActionNotice('Checked in successfully. Your working session is now active.');
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckOut = async () => {
    setActionError(null);
    setActionNotice(null);
    setActionLoading(true);
    try {
      await apiFetch('/api/attendance/check-out', { method: 'POST' });
      setActionNotice('Checked out successfully. Today’s working hours have been recorded.');
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Check-out failed.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartTimer = async (e: FormEvent) => {
    e.preventDefault();
    setTimeError(null);
    if (!timerProject.trim() || !timerTask.trim()) {
      setTimeError('Enter a project name and task description to start the timer.');
      return;
    }
    setTimeBusy(true);
    try {
      await apiFetch('/api/time-entries/start', {
        method: 'POST',
        body: JSON.stringify({
          project: timerProject.trim(),
          task: timerTask.trim(),
          category: timerCategory,
        }),
      });
      setTimerProject('');
      setTimerTask('');
      await onRefresh();
    } catch (err) {
      setTimeError(err instanceof Error ? err.message : 'Unable to start timer.');
    } finally {
      setTimeBusy(false);
    }
  };

  const handleStopTimer = async (id: string) => {
    setTimeError(null);
    setTimeBusy(true);
    try {
      await apiFetch(`/api/time-entries/${id}/stop`, { method: 'POST' });
      await onRefresh();
    } catch (err) {
      setTimeError(err instanceof Error ? err.message : 'Unable to stop timer.');
    } finally {
      setTimeBusy(false);
    }
  };

  const handleLogManualTime = async (e: FormEvent) => {
    e.preventDefault();
    setTimeError(null);
    if (!manualProject.trim() || !manualTask.trim() || Number(manualMinutes) <= 0) {
      setTimeError('Enter project, task, and duration in minutes.');
      return;
    }
    setTimeBusy(true);
    try {
      await apiFetch('/api/time-entries/manual', {
        method: 'POST',
        body: JSON.stringify({
          date: manualDate,
          project: manualProject.trim(),
          task: manualTask.trim(),
          category: manualCategory,
          durationMinutes: Number(manualMinutes),
        }),
      });
      setManualProject('');
      setManualTask('');
      await onRefresh();
    } catch (err) {
      setTimeError(err instanceof Error ? err.message : 'Unable to log manual time.');
    } finally {
      setTimeBusy(false);
    }
  };

  const handleDeleteTimeEntry = async (id: string) => {
    await apiFetch(`/api/time-entries/${id}`, { method: 'DELETE' });
    await onRefresh();
  };

  const handleSubmitTravel = async (e: FormEvent) => {
    e.preventDefault();
    setTravelFeedback(null);
    setTravelBusy(true);
    try {
      await apiFetch('/api/travel', {
        method: 'POST',
        body: JSON.stringify({
          ...travelForm,
          estimatedBudget: Number(travelForm.estimatedBudget) || 0,
        }),
      });
      setTravelForm({
        destination: '',
        purpose: '',
        startDate: '',
        endDate: '',
        estimatedBudget: '750',
      });
      setTravelFeedback('Travel request submitted for approval.');
      await onRefresh();
    } catch (err) {
      setTravelFeedback(err instanceof Error ? err.message : 'Unable to submit travel request.');
    } finally {
      setTravelBusy(false);
    }
  };

  const handleSubmitCase = async (e: FormEvent) => {
    e.preventDefault();
    setCaseFeedback(null);
    setCaseBusy(true);
    try {
      await apiFetch('/api/cases', {
        method: 'POST',
        body: JSON.stringify(caseForm),
      });
      setCaseForm({
        subject: '',
        category: 'Attendance Regularization',
        priority: 'Normal',
        description: '',
      });
      setCaseFeedback('HR support case opened and routed to People Operations.');
      await onRefresh();
    } catch (err) {
      setCaseFeedback(err instanceof Error ? err.message : 'Unable to submit case.');
    } finally {
      setCaseBusy(false);
    }
  };

  if (activeTab === 'profile') {
    return <ProfileSettingsView user={profile} onUserUpdated={onUserUpdated} />;
  }

  if (activeTab === 'calendar') {
    return (
      <div className="space-y-6">
        <AttendanceCalendarWidget
          records={attendanceHistory}
          holidays={allHolidays}
        />
      </div>
    );
  }

  if (activeTab === 'time-tracker' || activeTab === 'time-logs') {
    const todayStr = new Date().toISOString().slice(0, 10);
    const totalLoggedMinutes = timeEntries
      .filter((t) => t.status === 'completed')
      .reduce((sum, t) => sum + t.durationMinutes, 0);
    const todayLoggedMinutes = timeEntries
      .filter((t) => t.status === 'completed' && t.date === todayStr)
      .reduce((sum, t) => sum + t.durationMinutes, 0);

    return (
      <div className="space-y-6">
        {/* Time Tracker Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
            <p className="text-xs text-slate-500">Active Task Timer</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#0F294A]">
              {runningTimerText}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {runningTimer ? `${runningTimer.project} · ${runningTimer.task}` : 'No timer running'}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
            <p className="text-xs text-slate-500">Tracked Today</p>
            <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
              {(todayLoggedMinutes / 60).toFixed(2)}h
            </p>
            <p className="text-xs font-mono text-slate-500">{todayLoggedMinutes} mins</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
            <p className="text-xs text-slate-500">Total Logged Tasks</p>
            <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
              {(totalLoggedMinutes / 60).toFixed(2)}h
            </p>
            <p className="text-xs font-mono text-slate-500">{timeEntries.length} entries</p>
          </div>
        </div>

        {timeError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
            {timeError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Start Live Timer + Manual Entry */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Timer className="w-4 h-4 text-[#0F294A]" />
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Live Project Time Tracker
                </h2>
              </div>

              {runningTimer ? (
                <div className="p-4 rounded-lg bg-blue-50 border border-blue-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0F294A]">
                      {runningTimer.project}
                    </span>
                    <span className="font-mono tabular-nums text-sm font-bold text-[#1D4ED8]">
                      {runningTimerText}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">{runningTimer.task}</p>
                  <button
                    type="button"
                    disabled={timeBusy}
                    onClick={() => handleStopTimer(runningTimer.id)}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Stop & Save Time Entry</span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleStartTimer} className="space-y-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">Project</label>
                    <input
                      type="text"
                      value={timerProject}
                      onChange={(e) => setTimerProject(e.target.value)}
                      placeholder="e.g., Nexora Identity Gateway"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">Category</label>
                    <select
                      value={timerCategory}
                      onChange={(e) => setTimerCategory(e.target.value as TimeEntry['category'])}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Development">Development</option>
                      <option value="Meetings">Meetings</option>
                      <option value="Operations">Operations</option>
                      <option value="Design">Design</option>
                      <option value="Support">Support</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">
                      Task Description
                    </label>
                    <input
                      type="text"
                      value={timerTask}
                      onChange={(e) => setTimerTask(e.target.value)}
                      placeholder="What are you working on?"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={timeBusy}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Start Timer</span>
                  </button>
                </form>
              )}
            </div>

            <form
              onSubmit={handleLogManualTime}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
            >
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Plus className="w-4 h-4 text-[#0F294A]" />
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Log Completed Time Manually
                </h3>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="date"
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="number"
                  min="5"
                  step="5"
                  value={manualMinutes}
                  onChange={(e) => setManualMinutes(e.target.value)}
                  placeholder="Minutes"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={manualProject}
                  onChange={(e) => setManualProject(e.target.value)}
                  placeholder="Project"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <select
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value as TimeEntry['category'])}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Development">Development</option>
                  <option value="Meetings">Meetings</option>
                  <option value="Operations">Operations</option>
                  <option value="Design">Design</option>
                  <option value="Support">Support</option>
                </select>
              </div>
              <input
                type="text"
                value={manualTask}
                onChange={(e) => setManualTask(e.target.value)}
                placeholder="Task completed"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={timeBusy}
                className="w-full py-2 px-4 border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Add Manual Entry
              </button>
            </form>
          </div>

          {/* Time Tracker Log Table */}
          <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Time Tracker Logs
              </h2>
              <span className="text-xs font-mono text-slate-500">
                {timeEntries.length} recorded
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Project & Task</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4 text-right">Duration</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {timeEntries.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        No time tracker entries logged yet.
                      </td>
                    </tr>
                  ) : (
                    timeEntries.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {entry.date}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{entry.project}</p>
                          <p className="text-slate-600">{entry.task}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {entry.category}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {entry.status === 'running'
                            ? 'Running'
                            : `${(entry.durationMinutes / 60).toFixed(2)}h (${entry.durationMinutes}m)`}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {entry.status === 'running' ? (
                            <button
                              type="button"
                              onClick={() => handleStopTimer(entry.id)}
                              className="px-2.5 py-1 rounded bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Stop
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDeleteTimeEntry(entry.id)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              title="Delete entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'leave') {
    return (
      <LeaveTrackerView
        profile={profile}
        leaveRequests={leaveRequests}
        allHolidays={allHolidays}
        attendanceHistory={attendanceHistory}
        onRefresh={onRefresh}
        onOpenSupervisorUploadLeave={onOpenSupervisorUploadLeave}
      />
    );
  }

  if (activeTab === 'timesheets') {
    const completedEntries = timeEntries.filter((t) => t.status === 'completed');
    const groupedByDate = completedEntries.reduce<Record<string, { minutes: number; entries: TimeEntry[] }>>(
      (acc, entry) => {
        if (!acc[entry.date]) acc[entry.date] = { minutes: 0, entries: [] };
        acc[entry.date].minutes += entry.durationMinutes;
        acc[entry.date].entries.push(entry);
        return acc;
      },
      {}
    );
    const dates = Object.keys(groupedByDate).sort((a, b) => b.localeCompare(a));

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Employee Timesheets
            </h2>
            <p className="text-xs text-slate-500">
              Consolidated daily project hours and verified attendance timesheets
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportToExcel(
                  'nexora-my-timesheet',
                  'Timesheet',
                  [
                    { header: 'Date', key: 'date' },
                    { header: 'Project', key: 'project' },
                    { header: 'Task', key: 'task' },
                    { header: 'Category', key: 'category' },
                    { header: 'Minutes', key: 'durationMinutes' },
                    { header: 'Hours', key: 'hours' },
                    { header: 'Status', key: 'status' },
                  ],
                  timeEntries.map((t) => ({
                    date: t.date,
                    project: t.project,
                    task: t.task,
                    category: t.category,
                    durationMinutes: t.durationMinutes,
                    hours: (t.durationMinutes / 60).toFixed(2),
                    status: t.status,
                  }))
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportToPdf(
                  'nexora-my-timesheet',
                  `${profile.name} — Timesheet Report`,
                  profile.departmentName,
                  [
                    { header: 'Date', key: 'date' },
                    { header: 'Project', key: 'project' },
                    { header: 'Task', key: 'task' },
                    { header: 'Category', key: 'category' },
                    { header: 'Hours', key: 'hours' },
                  ],
                  timeEntries.map((t) => ({
                    date: t.date,
                    project: t.project,
                    task: t.task,
                    category: t.category,
                    hours: (t.durationMinutes / 60).toFixed(2),
                  }))
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Daily Timesheet Breakdown
            </h3>
            <button
              type="button"
              onClick={() => onSelectTab('time-tracker')}
              className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
            >
              Open Live Time Tracker
            </button>
          </div>
          {dates.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No completed time logs yet. Start a timer or add a manual entry in Time Tracker.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dates.map((dt) => {
                const group = groupedByDate[dt];
                return (
                  <div key={dt} className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono tabular-nums text-xs font-bold text-slate-900">
                        {dt}
                      </span>
                      <span className="font-mono tabular-nums text-xs font-semibold text-[#1D4ED8]">
                        {(group.minutes / 60).toFixed(2)} hrs ({group.minutes} mins)
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {group.entries.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-lg"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900">{entry.project}</span>
                            <span className="text-slate-500"> · {entry.task}</span>
                          </div>
                          <span className="font-mono tabular-nums text-slate-700 shrink-0">
                            {entry.durationMinutes}m
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (activeTab === 'feeds' || activeTab === 'notices' || activeTab === 'more') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#0F294A]" />
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Nexora Announcements & Feeds
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-500">{announcements.length} notices</span>
            </div>
            <div className="space-y-4">
              {announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="pb-4 border-b border-slate-100 last:border-b-0 last:pb-0 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{ann.title}</h3>
                    {ann.pinned && (
                      <span className="text-[11px] font-semibold text-[#1E3A8A] shrink-0">
                        Pinned
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{ann.content}</p>
                  <p className="text-[11px] text-slate-400">
                    {ann.category} · {ann.authorName} ·{' '}
                    {new Date(ann.createdAt).toLocaleDateString()}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {activityLogs.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Recent Activity Feed
                </h3>
                <span className="text-xs font-mono text-slate-500">{activityLogs.length} events</span>
              </div>
              <div className="divide-y divide-slate-100">
                {activityLogs.slice(0, 8).map((log) => (
                  <div key={log.id} className="py-2.5 text-xs flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {log.actorName} <span className="font-normal text-slate-600">· {log.action}</span>
                      </p>
                      <p className="text-[11px] text-slate-500">{log.target}</p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Calendar className="w-4 h-4 text-[#0F294A]" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Upcoming Holiday Calendar
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {holidays.map((h) => (
                <div key={h.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{h.name}</p>
                    <p className="text-xs text-slate-500">
                      {h.type} · {h.description}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums text-xs font-semibold text-[#0F294A] shrink-0">
                    {h.date}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <TrendingUp className="w-4 h-4 text-[#0F294A]" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                My Performance Reviews
              </h2>
            </div>
            {performance.length === 0 ? (
              <p className="text-xs text-slate-500">No performance reviews published yet.</p>
            ) : (
              <div className="space-y-3">
                {performance.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">{p.period}</span>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#0F294A]">
                        Rating {p.rating.toFixed(1)} / 5.0 · Attendance {p.attendanceScore}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{p.summary}</p>
                    <p className="text-[11px] text-slate-500">
                      Reviewed by {p.reviewerName} · Goals: {p.goalsCompleted}/{p.goalsTotal}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'approvals' || activeTab === 'delegation') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Approval Authority & Delegation
              </h2>
            </div>
            <div className="space-y-3 text-xs">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Primary Leave & Attendance Approver</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">
                  {reportingManager?.name ?? profile.supervisorName ?? 'Nexora Executive Board'}
                </p>
                <p className="text-slate-600 mt-0.5">
                  {reportingManager?.designation ?? 'Department Lead'} ·{' '}
                  {reportingManager?.email ?? 'hr@nexora.tech'}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Assigned Shift & Coverage</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">{profile.shiftName}</p>
                <p className="text-slate-600 mt-0.5">
                  Department: {profile.departmentName}
                  {profile.teamName ? ` · Team: ${profile.teamName}` : ''}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Leave Approval Status
              </h2>
              <button
                type="button"
                onClick={() => onSelectTab('leave')}
                className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                Apply New Leave
              </button>
            </div>
            {leaveRequests.length === 0 ? (
              <p className="text-xs text-slate-500">No leave requests submitted yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {leaveRequests.map((lv) => (
                  <div key={lv.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {lv.leaveType} ({lv.days}d)
                      </p>
                      <p className="font-mono text-slate-500">
                        {lv.startDate} → {lv.endDate}
                      </p>
                    </div>
                    <LeaveStatusBadge status={lv.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'jobs') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#2563EB]" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Nexora Departments & Internal Role Directory
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500">
              {departments.length} departments
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {departments.map((d) => (
              <div key={d.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">
                    {d.name} <span className="font-mono text-xs text-slate-500">({d.code})</span>
                  </h3>
                  <span className="text-xs font-mono font-semibold text-[#1D4ED8]">
                    {d.memberCount} members
                  </span>
                </div>
                <p className="text-xs text-slate-600">{d.description}</p>
                <p className="text-[11px] text-slate-500">Department Head: {d.headName}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'files' || activeTab === 'reports') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <FolderOpen className="w-4 h-4 text-[#2563EB]" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Employee Files, Reports & Export Center
              </h2>
              <p className="text-xs text-slate-500">
                Download verified attendance sheets, leave statements, and HR policy documents
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#0F294A]" />
                <h3 className="text-sm font-semibold text-slate-900">Attendance Statement</h3>
              </div>
              <p className="text-xs text-slate-600">
                {attendanceHistory.length} verified check-in/out records for {profile.name}.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportToExcel(
                      'nexora-attendance-statement',
                      'Attendance',
                      [
                        { header: 'Date', key: 'date' },
                        { header: 'Check In', key: 'checkIn' },
                        { header: 'Check Out', key: 'checkOut' },
                        { header: 'Hours', key: 'hours' },
                        { header: 'Status', key: 'status' },
                      ],
                      attendanceHistory.map((a) => ({
                        date: a.date,
                        checkIn: formatTimeShort(a.checkInTime),
                        checkOut: formatTimeShort(a.checkOutTime),
                        hours: a.totalHours.toFixed(2),
                        status: a.status,
                      }))
                    )
                  }
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportToPdf(
                      'nexora-attendance-statement',
                      `${profile.name} — Attendance Statement`,
                      profile.employeeId,
                      [
                        { header: 'Date', key: 'date' },
                        { header: 'Check In', key: 'checkIn' },
                        { header: 'Check Out', key: 'checkOut' },
                        { header: 'Hours', key: 'hours' },
                        { header: 'Status', key: 'status' },
                      ],
                      attendanceHistory.map((a) => ({
                        date: a.date,
                        checkIn: formatTimeShort(a.checkInTime),
                        checkOut: formatTimeShort(a.checkOutTime),
                        hours: a.totalHours.toFixed(2),
                        status: a.status,
                      }))
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#0F294A] text-white text-xs font-semibold hover:bg-[#163864] cursor-pointer"
                >
                  PDF
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center gap-2">
                <Plane className="w-4 h-4 text-[#0F294A]" />
                <h3 className="text-sm font-semibold text-slate-900">Leave Balance Report</h3>
              </div>
              <p className="text-xs text-slate-600">
                {leaveRequests.length} leave requests · {totalLeaveRemaining} annual days remaining.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportToExcel(
                      'nexora-leave-history',
                      'Leave History',
                      [
                        { header: 'Type', key: 'type' },
                        { header: 'Start', key: 'start' },
                        { header: 'End', key: 'end' },
                        { header: 'Days', key: 'days' },
                        { header: 'Status', key: 'status' },
                        { header: 'Reason', key: 'reason' },
                      ],
                      leaveRequests.map((l) => ({
                        type: l.leaveType,
                        start: l.startDate,
                        end: l.endDate,
                        days: l.days,
                        status: l.status,
                        reason: l.reason,
                      }))
                    )
                  }
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportToPdf(
                      'nexora-leave-history',
                      `${profile.name} — Leave Report`,
                      profile.employeeId,
                      [
                        { header: 'Type', key: 'type' },
                        { header: 'Start', key: 'start' },
                        { header: 'End', key: 'end' },
                        { header: 'Days', key: 'days' },
                        { header: 'Status', key: 'status' },
                      ],
                      leaveRequests.map((l) => ({
                        type: l.leaveType,
                        start: l.startDate,
                        end: l.endDate,
                        days: l.days,
                        status: l.status,
                      }))
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#0F294A] text-white text-xs font-semibold hover:bg-[#163864] cursor-pointer"
                >
                  PDF
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-[#0F294A]" />
                <h3 className="text-sm font-semibold text-slate-900">Time Logs Summary</h3>
              </div>
              <p className="text-xs text-slate-600">
                {timeEntries.length} tracked project entries ready for export.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportToExcel(
                      'nexora-time-logs',
                      'Time Logs',
                      [
                        { header: 'Date', key: 'date' },
                        { header: 'Project', key: 'project' },
                        { header: 'Task', key: 'task' },
                        { header: 'Category', key: 'category' },
                        { header: 'Minutes', key: 'minutes' },
                      ],
                      timeEntries.map((t) => ({
                        date: t.date,
                        project: t.project,
                        task: t.task,
                        category: t.category,
                        minutes: t.durationMinutes,
                      }))
                    )
                  }
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportToPdf(
                      'nexora-time-logs',
                      `${profile.name} — Time Logs`,
                      profile.employeeId,
                      [
                        { header: 'Date', key: 'date' },
                        { header: 'Project', key: 'project' },
                        { header: 'Task', key: 'task' },
                        { header: 'Category', key: 'category' },
                        { header: 'Minutes', key: 'minutes' },
                      ],
                      timeEntries.map((t) => ({
                        date: t.date,
                        project: t.project,
                        task: t.task,
                        category: t.category,
                        minutes: t.durationMinutes,
                      }))
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#0F294A] text-white text-xs font-semibold hover:bg-[#163864] cursor-pointer"
                >
                  PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'travel') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <form
          onSubmit={handleSubmitTravel}
          className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Briefcase className="w-4 h-4 text-[#2563EB]" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Submit Business Travel Request
            </h2>
          </div>
          {travelFeedback && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs font-medium text-[#0F294A]">
              {travelFeedback}
            </div>
          )}
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Destination</label>
            <input
              type="text"
              required
              value={travelForm.destination}
              onChange={(e) => setTravelForm((p) => ({ ...p, destination: e.target.value }))}
              placeholder="e.g., Austin Hub"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Departure Date</label>
              <input
                type="date"
                required
                value={travelForm.startDate}
                onChange={(e) => setTravelForm((p) => ({ ...p, startDate: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Return Date</label>
              <input
                type="date"
                required
                value={travelForm.endDate}
                min={travelForm.startDate || undefined}
                onChange={(e) => setTravelForm((p) => ({ ...p, endDate: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Estimated Budget (USD)
            </label>
            <input
              type="number"
              min="0"
              value={travelForm.estimatedBudget}
              onChange={(e) => setTravelForm((p) => ({ ...p, estimatedBudget: e.target.value }))}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Business Purpose</label>
            <textarea
              rows={3}
              required
              value={travelForm.purpose}
              onChange={(e) => setTravelForm((p) => ({ ...p, purpose: e.target.value }))}
              placeholder="Client workshop, conference, or office visit..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={travelBusy}
            className="w-full py-2.5 px-4 bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            {travelBusy ? 'Submitting...' : 'Submit Travel Request'}
          </button>
        </form>

        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Travel & On-Duty Requests
            </h2>
            <span className="text-xs font-mono text-slate-500">{travelRequests.length} records</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Destination</th>
                  <th className="py-3 px-4">Travel Dates</th>
                  <th className="py-3 px-4">Purpose</th>
                  <th className="py-3 px-4 text-right">Budget</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {travelRequests.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No travel requests submitted yet.
                    </td>
                  </tr>
                ) : (
                  travelRequests.map((tr) => (
                    <tr key={tr.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">{tr.destination}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {tr.startDate} → {tr.endDate}
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-xs truncate">{tr.purpose}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        ${tr.estimatedBudget.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#1D4ED8]">{tr.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'cases') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <form
          onSubmit={handleSubmitCase}
          className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <HelpCircle className="w-4 h-4 text-[#2563EB]" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Open HR Support Case
            </h2>
          </div>
          {caseFeedback && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs font-medium text-[#0F294A]">
              {caseFeedback}
            </div>
          )}
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Subject</label>
            <input
              type="text"
              required
              value={caseForm.subject}
              onChange={(e) => setCaseForm((p) => ({ ...p, subject: e.target.value }))}
              placeholder="e.g., Missed punch regularization request"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Category</label>
              <select
                value={caseForm.category}
                onChange={(e) =>
                  setCaseForm((p) => ({ ...p, category: e.target.value as HrCase['category'] }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="Attendance Regularization">Attendance Regularization</option>
                <option value="Leave Policy">Leave Policy</option>
                <option value="Payroll & Benefits">Payroll & Benefits</option>
                <option value="IT & Access">IT & Access</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Priority</label>
              <select
                value={caseForm.priority}
                onChange={(e) =>
                  setCaseForm((p) => ({ ...p, priority: e.target.value as HrCase['priority'] }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="Normal">Normal</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Details</label>
            <textarea
              rows={3}
              required
              value={caseForm.description}
              onChange={(e) => setCaseForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Describe your request..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={caseBusy}
            className="w-full py-2.5 px-4 bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            {caseBusy ? 'Submitting...' : 'Submit Case'}
          </button>
        </form>

        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              My HR & Support Cases
            </h2>
            <span className="text-xs font-mono text-slate-500">{hrCases.length} cases</span>
          </div>
          <div className="divide-y divide-slate-100">
            {hrCases.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No HR support cases opened.
              </div>
            ) : (
              hrCases.map((c) => (
                <div key={c.id} className="p-5 flex items-start justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">{c.subject}</p>
                    <p className="text-slate-600">{c.description}</p>
                    <p className="text-[11px] text-slate-500">
                      {c.category} · Priority: {c.priority} ·{' '}
                      {new Date(c.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="font-semibold text-[#1D4ED8] shrink-0">{c.status}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'goals' || activeTab === 'performance' || activeTab === 'feedback') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-[#2563EB]" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              {activeTab === 'feedback'
                ? 'Supervisor Feedback & Reviews'
                : 'Goals & Performance Progress'}
            </h2>
          </div>
          <span className="text-xs font-mono text-slate-500">{performance.length} reviews</span>
        </div>

        {performance.length === 0 ? (
          <p className="text-xs text-slate-500">
            No performance evaluations or goal cycles recorded yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {performance.map((p) => {
              const goalPct = p.goalsTotal > 0 ? Math.round((p.goalsCompleted / p.goalsTotal) * 100) : 0;
              return (
                <div
                  key={p.id}
                  className="p-5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-slate-900">{p.period}</span>
                    <span className="font-mono tabular-nums text-xs font-bold text-[#1D4ED8]">
                      {p.rating.toFixed(1)} / 5.0
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Goals Completed ({p.goalsCompleted}/{p.goalsTotal})</span>
                      <span className="font-mono tabular-nums">{goalPct}%</span>
                    </div>
                    <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div className="h-full bg-[#2563EB]" style={{ width: `${goalPct}%` }} />
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{p.summary}</p>
                  <p className="text-[11px] text-slate-500">
                    Reviewer: {p.reviewerName} · Attendance Score: {p.attendanceScore}%
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Default Home Page: Exact Two-Column Reference Layout + 10 Database-Connected Home Sections
  if (activeTab === 'overview' || activeTab === 'activities') {
    const handleMarkNotificationRead = async (id: string) => {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      await onRefresh();
    };
    return (
      <HomePageView
        profile={profile}
        today={today}
        shift={shift}
        holidays={holidays}
        allHolidays={allHolidays}
        reportingManager={reportingManager}
        departmentMembers={departmentMembers}
        announcements={announcements}
        notifications={notifications}
        homeInsights={homeInsights}
        liveElapsedText={liveElapsedText}
        actionLoading={actionLoading}
        actionError={actionError}
        actionNotice={actionNotice}
        onCheckIn={handleCheckIn}
        onCheckOut={handleCheckOut}
        onNavigateTab={onSelectTab}
        onMarkNotificationRead={handleMarkNotificationRead}
        roleSummaryText={roleSummaryText}
        roleActionLabel={roleActionLabel}
        onRoleAction={onRoleAction}
      />
    );
  }

  // Attendance & KPI Dashboard View ('dashboard' or 'attendance')
  const filteredHistory =
    historyFilter === 'all'
      ? attendanceHistory
      : attendanceHistory.filter((r) => r.status === historyFilter);

  const canCheckIn = today.currentStatus === 'not_checked_in';
  const canCheckOut = today.currentStatus === 'working';

  const todayStr = new Date().toISOString().slice(0, 10);
  const upcomingApprovedLeaves = leaveRequests.filter(
    (l) => l.status === 'Approved' && l.endDate >= todayStr
  );

  return (
    <div className="space-y-6">
      {/* Welcome & Live Check-In / Check-Out Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-start sm:items-center gap-4">
          <UserAvatar name={profile.name} avatarUrl={profile.avatarUrl} size="lg" />
          <div className="space-y-1">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                Welcome back, {profile.name}
              </h2>
              <AttendanceStatusBadge status={today.currentStatus} />
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              <span className="font-mono text-slate-800">{profile.employeeId}</span> ·{' '}
              {profile.designation} · {profile.departmentName}
              {profile.teamName ? ` · ${profile.teamName}` : ''}
            </p>
            <p className="text-xs text-slate-500">
              Reporting Supervisor: {profile.supervisorName ?? 'Executive Board'} · Shift:{' '}
              {profile.shiftName}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <div className="px-4 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-left sm:text-right">
            <p className="text-[11px] font-medium text-slate-500">
              {today.currentStatus === 'working' ? 'Active Session Duration' : "Today's Total Hours"}
            </p>
            <p className="font-mono tabular-nums text-lg font-bold text-slate-900">
              {liveElapsedText}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-slate-500">
              In: {formatTimeShort(today.todayAttendance?.checkInTime ?? null)} · Out:{' '}
              {formatTimeShort(today.todayAttendance?.checkOutTime ?? null)}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleCheckIn}
              disabled={!canCheckIn || actionLoading}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#0F294A] hover:bg-[#163864] disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              <span>Check In</span>
            </button>
            <button
              type="button"
              onClick={handleCheckOut}
              disabled={!canCheckOut || actionLoading}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:bg-slate-100 disabled:text-slate-400 text-slate-900 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Check Out</span>
            </button>
          </div>
        </div>
      </div>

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

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Monthly Working Hours</span>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {monthlySummary.totalHours.toFixed(1)}h
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Yesterday: {today.yesterdayHours.toFixed(2)}h
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Monthly Attendance</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {monthlySummary.presentDays} days
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {monthlySummary.lateDays} late · {monthlySummary.absentDays} absent
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Available Leave Balance</span>
            <Plane className="w-4 h-4 text-orange-500" />
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {totalLeaveRemaining} days
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {totalLeaveUsed} taken · {totalLeavePool} annual
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Time Tracker</span>
            <Timer className="w-4 h-4 text-[#2563EB]" />
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {runningTimer ? runningTimerText : `${timeEntries.length} logs`}
          </p>
          <button
            type="button"
            onClick={() => onSelectTab('time-tracker')}
            className="text-xs font-semibold text-[#1E3A8A] hover:underline cursor-pointer"
          >
            Open Time Tracker →
          </button>
        </div>
      </div>

      {/* Main Content Split: Attendance Records + Sidebar Widgets */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Attendance Records */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Attendance Records
              </h3>
              <p className="text-xs text-slate-500">
                Verified check-in, check-out, and daily duration log
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              {[
                { id: 'all', label: 'All' },
                { id: 'checked_out', label: 'Completed' },
                { id: 'on_leave', label: 'Leave' },
                { id: 'absent', label: 'Absent' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHistoryFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    historyFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Check In</th>
                  <th className="py-3 px-4">Check Out</th>
                  <th className="py-3 px-4 text-right">Hours</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredHistory.slice(0, 12).map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-900">
                      {rec.date}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      {formatTimeShort(rec.checkInTime)}
                      {rec.isLate && (
                        <span className="ml-1.5 text-[10px] font-sans font-semibold text-amber-700">
                          Late
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      {formatTimeShort(rec.checkOutTime)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right font-medium text-slate-900">
                      {formatHours(rec.totalHours)}
                    </td>
                    <td className="py-3 px-4">
                      <AttendanceStatusBadge status={rec.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Upcoming Leaves, Holidays & Announcements */}
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Leave Tracker & Upcoming Leaves
              </h3>
              <button
                type="button"
                onClick={() => onSelectTab('leave')}
                className="text-xs font-medium text-[#1E3A8A] hover:underline cursor-pointer"
              >
                Apply Leave
              </button>
            </div>
            {upcomingApprovedLeaves.length === 0 && leaveRequests.length === 0 ? (
              <p className="text-xs text-slate-500">No leave requests on record.</p>
            ) : (
              <div className="space-y-3">
                {leaveRequests.slice(0, 3).map((lv) => (
                  <div
                    key={lv.id}
                    className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 last:border-b-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {lv.leaveType} ({lv.days}d)
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {lv.startDate} → {lv.endDate}
                      </p>
                    </div>
                    <LeaveStatusBadge status={lv.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Upcoming Holidays
              </h3>
              <button
                type="button"
                onClick={() => onSelectTab('notices')}
                className="text-xs font-medium text-[#1E3A8A] hover:underline cursor-pointer"
              >
                View All
              </button>
            </div>
            <div className="space-y-2.5">
              {holidays.slice(0, 3).map((h) => (
                <div key={h.id} className="flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-slate-800 truncate">{h.name}</span>
                  <span className="font-mono tabular-nums text-slate-500 shrink-0">{h.date}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Nexora Announcements
              </h3>
              <button
                type="button"
                onClick={() => onSelectTab('notices')}
                className="text-xs font-medium text-[#1E3A8A] hover:underline cursor-pointer"
              >
                Read All
              </button>
            </div>
            <div className="space-y-3">
              {announcements.slice(0, 2).map((a) => (
                <div key={a.id} className="space-y-1">
                  <p className="text-xs font-semibold text-slate-900">{a.title}</p>
                  <p className="text-xs text-slate-600 line-clamp-2">{a.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
