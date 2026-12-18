import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  LogOut,
  MinusCircle,
  Plane,
  Search,
  TrendingUp,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { exportToExcel, exportToPdf } from '../../lib/export';
import type {
  AttendanceRecord,
  AttendanceStatus,
  Holiday,
  LeaveRequest,
  LeaveType,
  LiveEmployeeRow,
  PerformanceReview,
  UserPublic,
} from '../../types/ems';
import {
  AttendanceStatusBadge,
  LeaveStatusBadge,
  UserAvatar,
  formatHours,
  formatTimeShort,
} from '../Brand';
import { WorkingHoursBarChart } from '../Charts';
import { AttendanceCalendarWidget } from './AttendanceCalendarWidget';
import { EmployeeViews, type EmployeeDashboardData } from './EmployeeViews';
import { ProfileSettingsView } from './ProfileSettingsView';

export interface SupervisorDashboardData {
  overview: {
    totalMembers: number;
    currentlyWorking: number;
    checkedOut: number;
    onLeave: number;
    absent: number;
    notCheckedIn: number;
  };
  teams: Array<{
    id: string;
    name: string;
    departmentName: string;
    leaderName: string;
    leaderEmployeeId: string;
    totalMembers: number;
    workingCount: number;
    todayTotalHours: number;
    yesterdayTotalHours: number;
    members: LiveEmployeeRow[];
  }>;
  liveEmployees: LiveEmployeeRow[];
  leaveRequests: LeaveRequest[];
  attendanceHistory: AttendanceRecord[];
  performance: PerformanceReview[];
}

interface SupervisorViewsProps {
  activeTab: string;
  user: UserPublic;
  supData: SupervisorDashboardData;
  meData: EmployeeDashboardData;
  onRefresh: () => Promise<void>;
  onUserUpdated: (user: UserPublic) => void;
  onSelectTab: (tab: string) => void;
}

export function SupervisorViews({
  activeTab,
  user,
  supData,
  meData,
  onRefresh,
  onUserUpdated,
  onSelectTab,
}: SupervisorViewsProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | 'all'>('all');
  const [leaveFilter, setLeaveFilter] = useState<
    'All' | 'Pending' | 'Upcoming' | 'Past' | 'Approved' | 'Rejected' | 'Cancelled'
  >('All');

  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [reviewMessage, setReviewMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Supervisor-Only Upload Leave Modal State
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadMode, setUploadMode] = useState<'single' | 'csv'>('single');
  const [uploadEmpId, setUploadEmpId] = useState(
    supData.liveEmployees[0]?.user.employeeId ?? ''
  );
  const [uploadLeaveType, setUploadLeaveType] = useState<LeaveType>('Annual Leave');
  const [uploadStart, setUploadStart] = useState('');
  const [uploadEnd, setUploadEnd] = useState('');
  const [uploadReason, setUploadReason] = useState('');
  const [uploadAutoApprove, setUploadAutoApprove] = useState(true);
  const [csvText, setCsvText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  // Supervisor-Only Upload Holidays Modal State
  const [showHolidayModal, setShowHolidayModal] = useState(false);
  const [holidayName, setHolidayName] = useState('');
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayType, setHolidayType] = useState<Holiday['type']>('Company Holiday');
  const [holidayDesc, setHolidayDesc] = useState('');
  const [holidaySaving, setHolidaySaving] = useState(false);
  const [holidayError, setHolidayError] = useState<string | null>(null);

  // Performance review form
  const [perfUserId, setPerfUserId] = useState(supData.liveEmployees[0]?.user.id ?? '');
  const [perfPeriod, setPerfPeriod] = useState('Q4 2026');
  const [perfRating, setPerfRating] = useState('4.5');
  const [perfAttendanceScore, setPerfAttendanceScore] = useState('96');
  const [perfGoalsCompleted, setPerfGoalsCompleted] = useState('9');
  const [perfGoalsTotal, setPerfGoalsTotal] = useState('10');
  const [perfSummary, setPerfSummary] = useState('');
  const [perfSaving, setPerfSaving] = useState(false);
  const [perfNotice, setPerfNotice] = useState<string | null>(null);

  const handleLeaveDecision = async (
    leaveId: string,
    decision: 'Approved' | 'Rejected'
  ) => {
    setReviewMessage(null);
    setReviewingId(leaveId);
    try {
      await apiFetch(`/api/leaves/${leaveId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          comment: reviewComments[leaveId] || '',
        }),
      });
      setReviewMessage({
        type: 'ok',
        text: `Leave request ${decision.toLowerCase()} and employee notified.`,
      });
      await onRefresh();
    } catch (err) {
      setReviewMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to process leave decision.',
      });
    } finally {
      setReviewingId(null);
    }
  };

  const handleOpenUploadModal = () => {
    setUploadError(null);
    setUploadNotice(null);
    if (!uploadEmpId && supData.liveEmployees[0]) {
      setUploadEmpId(supData.liveEmployees[0].user.employeeId);
    }
    setShowUploadModal(true);
  };

  const handleCsvFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadSampleCsv = () => {
    const firstId = supData.liveEmployees[0]?.user.employeeId || 'NX-EMP-201';
    const todayStr = new Date().toISOString().slice(0, 10);
    const sample = `employeeId,leaveType,startDate,endDate,reason\n${firstId},Casual Leave,${todayStr},${todayStr},Team member off-site medical appointment`;
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nexora-supervisor-leave-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setUploadNotice(null);

    let entries: Array<{
      employeeIdentifier: string;
      leaveType: LeaveType;
      startDate: string;
      endDate: string;
      reason: string;
      autoApprove: boolean;
    }> = [];

    if (uploadMode === 'single') {
      if (!uploadEmpId || !uploadStart || !uploadEnd || !uploadReason.trim()) {
        setUploadError('Please select team member, dates, and reason.');
        return;
      }
      entries = [
        {
          employeeIdentifier: uploadEmpId,
          leaveType: uploadLeaveType,
          startDate: uploadStart,
          endDate: uploadEnd,
          reason: uploadReason.trim(),
          autoApprove: uploadAutoApprove,
        },
      ];
    } else {
      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const dataLines = lines.filter(
        (l) => !l.toLowerCase().startsWith('employeeid,')
      );
      if (dataLines.length === 0) {
        setUploadError('Provide at least one CSV row: employeeId,leaveType,startDate,endDate,reason');
        return;
      }
      for (const line of dataLines) {
        const [employeeIdentifier, leaveTypeRaw, startDate, endDate, ...rest] = line
          .split(',')
          .map((s) => s.trim());
        entries.push({
          employeeIdentifier: employeeIdentifier || '',
          leaveType: (leaveTypeRaw || 'Casual Leave') as LeaveType,
          startDate: startDate || '',
          endDate: endDate || '',
          reason: rest.join(', ') || 'Uploaded by Supervisor',
          autoApprove: uploadAutoApprove,
        });
      }
    }

    setUploading(true);
    try {
      const res = await apiFetch<{
        created: LeaveRequest[];
        errors: Array<{ row: number; message: string }>;
      }>('/api/supervisor/upload-leave', {
        method: 'POST',
        body: JSON.stringify({ entries }),
      });
      setUploadNotice(
        `Uploaded ${res.created.length} leave record(s) successfully.${
          res.errors.length > 0 ? ` ${res.errors.length} row(s) skipped: ${res.errors[0].message}` : ''
        }`
      );
      setUploadStart('');
      setUploadEnd('');
      setUploadReason('');
      setCsvText('');
      await onRefresh();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload leave.');
    } finally {
      setUploading(false);
    }
  };

  const handlePublishPerformance = async (e: FormEvent) => {
    e.preventDefault();
    if (!perfUserId || !perfSummary.trim()) return;
    setPerfSaving(true);
    setPerfNotice(null);
    try {
      await apiFetch('/api/performance', {
        method: 'POST',
        body: JSON.stringify({
          userId: perfUserId,
          period: perfPeriod,
          rating: Number(perfRating),
          attendanceScore: Number(perfAttendanceScore),
          goalsCompleted: Number(perfGoalsCompleted),
          goalsTotal: Number(perfGoalsTotal),
          summary: perfSummary.trim(),
        }),
      });
      setPerfSummary('');
      setPerfNotice('Performance review published and employee notified.');
      await onRefresh();
    } catch (err) {
      setPerfNotice(err instanceof Error ? err.message : 'Failed to save review.');
    } finally {
      setPerfSaving(false);
    }
  };

  const handleSaveHoliday = async (e: FormEvent) => {
    e.preventDefault();
    setHolidayError(null);
    if (!holidayName.trim() || !holidayDate) {
      setHolidayError('Holiday Name and Date are required.');
      return;
    }
    setHolidaySaving(true);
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
      setReviewMessage({
        type: 'ok',
        text: `Holiday "${holidayName.trim()}" (${holidayDate}) uploaded to the calendar.`,
      });
      await onRefresh();
    } catch (err) {
      setHolidayError(err instanceof Error ? err.message : 'Unable to upload holiday.');
    } finally {
      setHolidaySaving(false);
    }
  };

  const uploadHolidayModal = showHolidayModal ? (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <form
        onSubmit={handleSaveHoliday}
        className="bg-white border border-slate-200 rounded-xl max-w-md w-full shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 bg-[#0F294A] text-white flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold">Upload Company Holiday</h3>
            <p className="text-[11px] text-slate-300">
              Updates Employee Leave Tracker & Upcoming Holidays immediately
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
            <label className="block text-xs font-semibold text-slate-700">Holiday Name *</label>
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
              <label className="block text-xs font-semibold text-slate-700">Date *</label>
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
              placeholder="Observance details..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setShowHolidayModal(false)}
            className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={holidaySaving}
            className="px-5 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg cursor-pointer disabled:opacity-50"
          >
            {holidaySaving ? 'Saving...' : 'Save Holiday'}
          </button>
        </div>
      </form>
    </div>
  ) : null;

  const uploadLeaveModal = showUploadModal ? (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <form
        onSubmit={handleUploadSubmit}
        className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 my-8"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Supervisor Leave Upload
            </h3>
            <p className="text-xs text-slate-500">
              Supervisor-only tool to record leave for assigned team members
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowUploadModal(false)}
            className="p-1 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setUploadMode('single')}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              uploadMode === 'single'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Single Team Member
          </button>
          <button
            type="button"
            onClick={() => setUploadMode('csv')}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              uploadMode === 'csv'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Batch CSV Upload
          </button>
        </div>

        {uploadError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
            {uploadError}
          </div>
        )}
        {uploadNotice && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
            {uploadNotice}
          </div>
        )}

        {uploadMode === 'single' ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Team Member</label>
              <select
                value={uploadEmpId}
                onChange={(e) => setUploadEmpId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {supData.liveEmployees.map((m) => (
                  <option key={m.user.id} value={m.user.employeeId}>
                    {m.user.name} ({m.user.employeeId})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Leave Type</label>
              <select
                value={uploadLeaveType}
                onChange={(e) => setUploadLeaveType(e.target.value as LeaveType)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="Annual Leave">Annual Leave</option>
                <option value="Encashment Leave">Encashment Leave</option>
                <option value="Maternity Leave">Maternity Leave</option>
                <option value="Optional Holidays">Optional Holidays</option>
                <option value="Paternity Leave">Paternity Leave</option>
                <option value="Sick Leave">Sick Leave</option>
                <option value="Emergency Leave">Emergency Leave</option>
                <option value="Casual Leave">Casual Leave</option>
                <option value="Paid Leave">Paid Leave</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Start Date</label>
                <input
                  type="date"
                  value={uploadStart}
                  onChange={(e) => setUploadStart(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">End Date</label>
                <input
                  type="date"
                  value={uploadEnd}
                  min={uploadStart || undefined}
                  onChange={(e) => setUploadEnd(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Reason</label>
              <textarea
                rows={2}
                value={uploadReason}
                onChange={(e) => setUploadReason(e.target.value)}
                placeholder="Reason for uploaded leave..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">Upload CSV File or Paste Rows</label>
              <button
                type="button"
                onClick={handleDownloadSampleCsv}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Sample CSV</span>
              </button>
            </div>
            <label className="flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 text-xs text-slate-700 cursor-pointer">
              <FileSpreadsheet className="w-4 h-4 text-[#0F294A]" />
              <span>Choose .csv file from computer</span>
              <input type="file" accept=".csv,text/csv" onChange={handleCsvFileChange} className="hidden" />
            </label>
            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={`employeeId,leaveType,startDate,endDate,reason\nNX-EMP-202,Sick Leave,2026-12-21,2026-12-21,Medical follow-up`}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
        )}

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={uploadAutoApprove}
            onChange={(e) => setUploadAutoApprove(e.target.checked)}
          />
          <span>Automatically approve & deduct leave balance upon upload</span>
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowUploadModal(false)}
            className="px-4 py-2 text-xs border border-slate-300 rounded-lg cursor-pointer"
          >
            Close
          </button>
          <button
            type="submit"
            disabled={uploading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163864] rounded-lg cursor-pointer disabled:opacity-60"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Uploading...' : 'Upload Leave'}</span>
          </button>
        </div>
      </form>
    </div>
  ) : null;

  if (activeTab === 'home' || activeTab === 'overview' || activeTab === 'activities' || activeTab === 'my-portal') {
    const pendingCount = supData.leaveRequests.filter((l) => l.status === 'Pending').length;
    return (
      <>
        <EmployeeViews
          activeTab="overview"
          data={meData}
          onRefresh={onRefresh}
          onUserUpdated={onUserUpdated}
          onSelectTab={(tab) => {
            if (tab === 'leave') onSelectTab('my-leave');
            else if (tab === 'time-tracker') onSelectTab('my-time-tracker');
            else if (tab === 'notices') onSelectTab('my-notices');
            else if (tab === 'attendance') onSelectTab('team-monitor');
            else onSelectTab(tab);
          }}
          roleSummaryText={`Team Monitor: ${supData.overview.currentlyWorking}/${supData.overview.totalMembers} currently working · ${pendingCount} pending leave approval(s)`}
          roleActionLabel="Team Live Monitor"
          onRoleAction={() => onSelectTab('team-monitor')}
        />
        {uploadLeaveModal}
      </>
    );
  }

  if (activeTab === 'profile') {
    return (
      <>
        <ProfileSettingsView user={user} onUserUpdated={onUserUpdated} />
        {uploadLeaveModal}
      </>
    );
  }

  if (activeTab === 'my-records') {
    return (
      <>
        <EmployeeViews
          activeTab="dashboard"
          data={meData}
          onRefresh={onRefresh}
          onUserUpdated={onUserUpdated}
          onSelectTab={onSelectTab}
        />
        {uploadLeaveModal}
      </>
    );
  }

  if (activeTab === 'my-time-tracker' || activeTab === 'time-tracker' || activeTab === 'time-logs' || activeTab === 'timesheets') {
    return (
      <>
        <EmployeeViews
          activeTab={activeTab === 'timesheets' ? 'timesheets' : 'time-tracker'}
          data={meData}
          onRefresh={onRefresh}
          onUserUpdated={onUserUpdated}
          onSelectTab={onSelectTab}
        />
        {uploadLeaveModal}
      </>
    );
  }

  if (activeTab === 'my-leave' || activeTab === 'leave') {
    return (
      <>
        <EmployeeViews
          activeTab="leave"
          data={meData}
          onRefresh={onRefresh}
          onUserUpdated={onUserUpdated}
          onSelectTab={onSelectTab}
          onOpenSupervisorUploadLeave={handleOpenUploadModal}
        />
        {uploadLeaveModal}
      </>
    );
  }

  if (
    activeTab === 'calendar' ||
    activeTab === 'feeds' ||
    activeTab === 'my-notices' ||
    activeTab === 'files' ||
    activeTab === 'travel' ||
    activeTab === 'cases' ||
    activeTab === 'jobs' ||
    activeTab === 'more'
  ) {
    const mapped =
      activeTab === 'my-notices' ? 'notices' : activeTab === 'more' ? 'notices' : activeTab;
    return (
      <>
        <EmployeeViews
          activeTab={mapped}
          data={meData}
          onRefresh={onRefresh}
          onUserUpdated={onUserUpdated}
          onSelectTab={onSelectTab}
        />
        {uploadLeaveModal}
      </>
    );
  }

  if (activeTab === 'reports') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Supervisor Team Reports & Exports
            </h2>
            <p className="text-xs text-slate-500">
              Export live team attendance, working hours, and leave approvals for your teams
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                exportToExcel(
                  'nexora-team-attendance',
                  'Team Attendance',
                  [
                    { header: 'Employee ID', key: 'employeeId' },
                    { header: 'Name', key: 'name' },
                    { header: 'Department', key: 'department' },
                    { header: 'Check In', key: 'checkIn' },
                    { header: 'Check Out', key: 'checkOut' },
                    { header: 'Today Hours', key: 'todayHours' },
                    { header: 'Yesterday Hours', key: 'yesterdayHours' },
                    { header: 'Monthly Hours', key: 'monthlyHours' },
                    { header: 'Status', key: 'status' },
                  ],
                  supData.liveEmployees.map((r) => ({
                    employeeId: r.user.employeeId,
                    name: r.user.name,
                    department: r.user.departmentName,
                    checkIn: formatTimeShort(r.todayAttendance?.checkInTime ?? null),
                    checkOut: formatTimeShort(r.todayAttendance?.checkOutTime ?? null),
                    todayHours: r.todayHours.toFixed(2),
                    yesterdayHours: r.yesterdayHours.toFixed(2),
                    monthlyHours: r.monthlyTotalHours.toFixed(2),
                    status: r.availabilityLabel,
                  }))
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportToPdf(
                  'nexora-team-attendance',
                  `Nexora Technologies — ${user.name} Team Report`,
                  'Live Team Attendance Summary',
                  [
                    { header: 'ID', key: 'id' },
                    { header: 'Name', key: 'name' },
                    { header: 'Today Hrs', key: 'todayHrs' },
                    { header: 'Yesterday Hrs', key: 'yesterdayHrs' },
                    { header: 'Monthly Hrs', key: 'monthlyHrs' },
                    { header: 'Status', key: 'status' },
                  ],
                  supData.liveEmployees.map((r) => ({
                    id: r.user.employeeId,
                    name: r.user.name,
                    todayHrs: r.todayHours.toFixed(2),
                    yesterdayHrs: r.yesterdayHours.toFixed(2),
                    monthlyHrs: r.monthlyTotalHours.toFixed(2),
                    status: r.availabilityLabel,
                  }))
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        <EmployeeViews
          activeTab="reports"
          data={meData}
          onRefresh={onRefresh}
          onUserUpdated={onUserUpdated}
          onSelectTab={onSelectTab}
        />
        {uploadLeaveModal}
      </div>
    );
  }

  if (activeTab === 'team-details') {
    return (
      <div className="space-y-6">
        {supData.teams.map((team) => (
          <div
            key={team.id}
            className="bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="p-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    {team.name}
                  </h2>
                  <span className="text-xs text-slate-500">{team.departmentName}</span>
                </div>
                <p className="text-xs text-slate-600">
                  Team Leader: <strong className="text-slate-900">{team.leaderName}</strong> (
                  <span className="font-mono">{team.leaderEmployeeId}</span>) ·{' '}
                  {team.totalMembers} team members · {team.workingCount} currently working
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                <div className="px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-sans text-slate-500">Yesterday Team Hours</p>
                  <p className="text-sm font-bold text-slate-900">
                    {team.yesterdayTotalHours.toFixed(2)} hrs
                  </p>
                </div>
                <div className="px-3.5 py-2 rounded-lg bg-blue-50 border border-blue-200">
                  <p className="text-[11px] font-sans text-blue-700">Today Team Hours</p>
                  <p className="text-sm font-bold text-[#0F294A]">
                    {team.todayTotalHours.toFixed(2)} hrs
                  </p>
                </div>
              </div>
            </div>

            <div className="p-6 border-b border-slate-200">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
                Yesterday vs. Today Working Hours by Member
              </h3>
              <WorkingHoursBarChart
                items={team.members.map((m) => ({
                  label: `${m.user.name} (${m.user.employeeId})`,
                  todayHours: m.todayHours,
                  yesterdayHours: m.yesterdayHours,
                }))}
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Designation</th>
                    <th className="py-3 px-4 text-right">Yesterday Hrs</th>
                    <th className="py-3 px-4 text-right">Today Hrs</th>
                    <th className="py-3 px-4 text-right">Monthly Present</th>
                    <th className="py-3 px-4 text-right">Monthly Hrs</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {team.members.map((m) => (
                    <tr key={m.user.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar name={m.user.name} avatarUrl={m.user.avatarUrl} size="sm" />
                          <div>
                            <p className="font-semibold text-slate-900">{m.user.name}</p>
                            <p className="text-[11px] font-mono text-slate-500">
                              {m.user.employeeId}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{m.user.designation}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatHours(m.yesterdayHours)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatHours(m.todayHours)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {m.monthlyPresentDays} days
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0F294A]">
                        {formatHours(m.monthlyTotalHours)}
                      </td>
                      <td className="py-3 px-4">
                        <AttendanceStatusBadge status={m.currentStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {uploadLeaveModal}
      </div>
    );
  }

  if (activeTab === 'leave-approvals' || activeTab === 'approvals' || activeTab === 'delegation') {
    const todayStr = new Date().toISOString().slice(0, 10);
    const filteredLeaves = supData.leaveRequests.filter((l) => {
      if (leaveFilter === 'Pending') return l.status === 'Pending';
      if (leaveFilter === 'Approved') return l.status === 'Approved';
      if (leaveFilter === 'Rejected') return l.status === 'Rejected';
      if (leaveFilter === 'Cancelled') return l.status === 'Cancelled';
      if (leaveFilter === 'Upcoming') return l.status === 'Approved' && l.endDate >= todayStr;
      if (leaveFilter === 'Past')
        return (
          (l.status === 'Approved' && l.endDate < todayStr) ||
          l.status === 'Rejected' ||
          l.status === 'Cancelled'
        );
      return true;
    });

    const currentlyOnLeave = supData.liveEmployees.filter(
      (r) => r.currentStatus === 'on_leave'
    );

    return (
      <div className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Team Leave Approvals & Tracker
            </h2>
            <p className="text-xs text-slate-500">
              Review team requests or upload leave records directly. Approvals update balances,
              attendance records, and employee notifications immediately.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onSelectTab('my-leave')}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer whitespace-nowrap"
            >
              My Leave Tracker
            </button>
            <button
              type="button"
              onClick={() => {
                setHolidayError(null);
                setShowHolidayModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#0F294A] bg-white hover:bg-slate-50 text-[#0F294A] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Holidays</span>
            </button>
            <button
              type="button"
              onClick={handleOpenUploadModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Leave</span>
            </button>
          </div>
        </div>

        {/* Filter Bar + Currently On Leave Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-lg overflow-x-auto self-start">
            {(
              ['All', 'Pending', 'Upcoming', 'Past', 'Approved', 'Rejected', 'Cancelled'] as const
            ).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setLeaveFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  leaveFilter === tab
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {currentlyOnLeave.length > 0 && (
            <div className="text-xs text-orange-800 bg-orange-50 border border-orange-200 px-3 py-1.5 rounded-lg">
              On Leave Today:{' '}
              <strong>
                {currentlyOnLeave.map((c) => `${c.user.name} (${c.user.employeeId})`).join(', ')}
              </strong>
            </div>
          )}
        </div>

        {reviewMessage && (
          <div
            className={`p-3.5 rounded-lg border text-xs font-medium ${
              reviewMessage.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {reviewMessage.text}
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Leave Type</th>
                  <th className="py-3 px-4">From → To Date</th>
                  <th className="py-3 px-4 text-right">Days</th>
                  <th className="py-3 px-4">Reason & Team Email</th>
                  <th className="py-3 px-4">Requested</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredLeaves.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      No leave requests matching this filter.
                    </td>
                  </tr>
                ) : (
                  filteredLeaves.map((lv) => (
                    <tr key={lv.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{lv.employeeName}</p>
                        <p className="text-[11px] font-mono text-slate-500">{lv.employeeId}</p>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                        <p>{lv.leaveType}</p>
                        {lv.duration === 'Half Day' && (
                          <p className="text-[11px] text-slate-500">Half Day</p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {lv.startDate} → {lv.endDate}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {lv.days}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 max-w-xs">
                        <p>{lv.reason}</p>
                        {lv.teamEmail && (
                          <p className="text-[11px] font-mono text-[#1D4ED8] mt-0.5">
                            Team Email: {lv.teamEmail}
                          </p>
                        )}
                        {lv.status === 'Pending' && (
                          <input
                            type="text"
                            placeholder="Optional supervisor comment..."
                            value={reviewComments[lv.id] ?? ''}
                            onChange={(e) =>
                              setReviewComments((prev) => ({
                                ...prev,
                                [lv.id]: e.target.value,
                              }))
                            }
                            className="mt-2 w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                          />
                        )}
                        {lv.reviewComment && lv.status !== 'Pending' && (
                          <p className="text-[11px] text-slate-500 mt-1">
                            Note: {lv.reviewComment}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {lv.requestDate}
                      </td>
                      <td className="py-3.5 px-4">
                        <LeaveStatusBadge status={lv.status} />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {lv.status === 'Pending' ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={reviewingId === lv.id}
                              onClick={() => handleLeaveDecision(lv.id, 'Approved')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={reviewingId === lv.id}
                              onClick={() => handleLeaveDecision(lv.id, 'Rejected')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-red-300 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-500">
                            By {lv.reviewedByName ?? 'Supervisor'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        {uploadLeaveModal}
        {uploadHolidayModal}
      </div>
    );
  }

  if (activeTab === 'performance' || activeTab === 'goals' || activeTab === 'feedback') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <form
          onSubmit={handlePublishPerformance}
          className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <TrendingUp className="w-4 h-4 text-[#0F294A]" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Record Team Performance
            </h2>
          </div>

          {perfNotice && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 font-medium">
              {perfNotice}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Team Member</label>
            <select
              value={perfUserId}
              onChange={(e) => setPerfUserId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {supData.liveEmployees.map((m) => (
                <option key={m.user.id} value={m.user.id}>
                  {m.user.name} ({m.user.employeeId})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">Period</label>
              <input
                type="text"
                value={perfPeriod}
                onChange={(e) => setPerfPeriod(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">Rating (1–5)</label>
              <input
                type="number"
                step="0.1"
                min="1"
                max="5"
                value={perfRating}
                onChange={(e) => setPerfRating(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">Attendance %</label>
              <input
                type="number"
                min="0"
                max="100"
                value={perfAttendanceScore}
                onChange={(e) => setPerfAttendanceScore(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">Goals Met</label>
              <input
                type="number"
                min="0"
                value={perfGoalsCompleted}
                onChange={(e) => setPerfGoalsCompleted(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">Total Goals</label>
              <input
                type="number"
                min="1"
                value={perfGoalsTotal}
                onChange={(e) => setPerfGoalsTotal(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Review Summary</label>
            <textarea
              rows={3}
              value={perfSummary}
              onChange={(e) => setPerfSummary(e.target.value)}
              placeholder="Key deliverables, reliability, and growth areas..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={perfSaving}
            className="w-full py-2.5 px-4 bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            {perfSaving ? 'Publishing...' : 'Publish Performance Review'}
          </button>
        </form>

        <div className="lg:col-span-3 space-y-6">
          <AttendanceCalendarWidget
            records={meData.attendanceHistory}
            holidays={meData.allHolidays}
          />
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Recent Team Reviews
            </h3>
            <div className="space-y-3">
              {supData.performance.map((p) => {
                const member = supData.liveEmployees.find((m) => m.user.id === p.userId);
                return (
                  <div
                    key={p.id}
                    className="p-4 rounded-lg border border-slate-200 bg-slate-50/40 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {member?.user.name ?? p.userId} · {p.period}
                      </span>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#0F294A]">
                        {p.rating.toFixed(1)}/5.0 · {p.attendanceScore}% attendance
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{p.summary}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        {uploadLeaveModal}
      </div>
    );
  }

  // Default: Supervisor Live Team Overview & Attendance Monitoring
  const filteredRows = supData.liveEmployees.filter((row) => {
    if (statusFilter !== 'all' && row.currentStatus !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        row.user.name.toLowerCase().includes(q) ||
        row.user.employeeId.toLowerCase().includes(q) ||
        row.user.designation.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const pendingLeaves = supData.leaveRequests.filter((l) => l.status === 'Pending');
  const presentCount = supData.overview.currentlyWorking + supData.overview.checkedOut;

  return (
    <div className="space-y-6">
      {/* Team KPI Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-4">
        {[
          { label: 'Team Size', val: supData.overview.totalMembers, Icon: Users, tone: 'text-slate-900' },
          { label: 'Present Today', val: presentCount, Icon: CheckCircle2, tone: 'text-[#0F294A]' },
          { label: 'Working Now', val: supData.overview.currentlyWorking, Icon: CheckCircle2, tone: 'text-emerald-700' },
          { label: 'Checked Out', val: supData.overview.checkedOut, Icon: LogOut, tone: 'text-blue-700' },
          { label: 'On Leave', val: supData.overview.onLeave, Icon: Plane, tone: 'text-orange-700' },
          { label: 'Absent', val: supData.overview.absent, Icon: XCircle, tone: 'text-red-700' },
          { label: 'Not Checked In', val: supData.overview.notCheckedIn, Icon: MinusCircle, tone: 'text-slate-600' },
        ].map((kpi) => {
          const Icon = kpi.Icon;
          return (
            <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="truncate">{kpi.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${kpi.tone}`} />
              </div>
              <p className={`font-display text-2xl font-bold tabular-nums ${kpi.tone}`}>
                {kpi.val}
              </p>
            </div>
          );
        })}
      </div>

      {/* Pending Leave Banner + Supervisor-Only Upload Leave CTA */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Clock className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-slate-900">
              {pendingLeaves.length > 0
                ? `${pendingLeaves.length} Pending Team Leave Request${pendingLeaves.length > 1 ? 's' : ''}`
                : 'Team Leave Queue Up to Date'}
            </p>
            <p className="text-xs text-slate-500">
              {pendingLeaves.length > 0
                ? pendingLeaves.map((l) => `${l.employeeName} (${l.leaveType}, ${l.days}d)`).join(' · ')
                : 'Review team requests or upload leave entries directly for your team.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleOpenUploadModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#0F294A] text-[#0F294A] bg-white hover:bg-slate-50 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Leave</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('leave-approvals')}
            className="px-4 py-2 rounded-lg bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            Leave Approvals
          </button>
        </div>
      </div>

      {/* Employee Attendance Monitoring Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Team Attendance Monitoring
            </h2>
            <p className="text-xs text-slate-500">
              Live check-in/out timestamps, daily working hours, and current availability
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name or ID..."
                className="pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'working', label: 'Working' },
                  { id: 'checked_out', label: 'Checked Out' },
                  { id: 'on_leave', label: 'On Leave' },
                  { id: 'absent', label: 'Absent' },
                  { id: 'not_checked_in', label: 'Not In' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === f.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Employee ID</th>
                <th className="py-3 px-4">Check-in</th>
                <th className="py-3 px-4">Check-out</th>
                <th className="py-3 px-4 text-right">Today Hrs</th>
                <th className="py-3 px-4 text-right">Yesterday Hrs</th>
                <th className="py-3 px-4">Attendance Status</th>
                <th className="py-3 px-4">Current Availability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No team members match the current filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.user.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar
                          name={row.user.name}
                          avatarUrl={row.user.avatarUrl}
                          size="sm"
                        />
                        <div>
                          <p className="font-semibold text-slate-900">{row.user.name}</p>
                          <p className="text-[11px] text-slate-500">{row.user.designation}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {row.user.employeeId}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatTimeShort(row.todayAttendance?.checkInTime ?? null)}
                      {row.todayAttendance?.isLate && (
                        <span className="ml-1.5 text-[10px] font-sans font-semibold text-amber-700">
                          Late
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatTimeShort(row.todayAttendance?.checkOutTime ?? null)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatHours(row.todayHours)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatHours(row.yesterdayHours)}
                    </td>
                    <td className="py-3 px-4">
                      <AttendanceStatusBadge status={row.currentStatus} />
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {row.availabilityLabel}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {uploadLeaveModal}
    </div>
  );
}
