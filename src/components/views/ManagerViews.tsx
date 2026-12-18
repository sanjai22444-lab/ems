import { useState, type FormEvent } from 'react';
import {
  Activity,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Layers,
  List,
  Megaphone,
  Plus,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { exportToExcel, exportToPdf } from '../../lib/export';
import type {
  ActivityLog,
  Announcement,
  AttendanceRecord,
  AttendanceStatus,
  Department,
  Holiday,
  LeaveRequest,
  LiveEmployeeRow,
  PerformanceReview,
  Shift,
  Team,
  UserPublic,
  UserRole,
} from '../../types/ems';
import {
  AttendanceStatusBadge,
  LeaveStatusBadge,
  UserAvatar,
  formatHours,
  formatTimeShort,
} from '../Brand';
import {
  AttendanceTrendChart,
  WorkforceDonutChart,
  WorkingHoursBarChart,
  type DailySeriesPoint,
} from '../Charts';
import { EmployeeViews, type EmployeeDashboardData } from './EmployeeViews';
import { ProfileSettingsView } from './ProfileSettingsView';

export interface ManagerDashboardData {
  overview: {
    totalEmployees: number;
    totalSupervisors: number;
    totalManagers: number;
    totalHeadcount: number;
    presentToday: number;
    currentlyWorking: number;
    checkedOutToday: number;
    absentToday: number;
    onLeaveToday: number;
    notCheckedIn: number;
    totalActiveTeams: number;
    totalDepartments: number;
  };
  liveEmployees: LiveEmployeeRow[];
  employees: UserPublic[];
  departments: Department[];
  teams: Array<
    Team & {
      departmentName: string;
      leaderName: string;
      leaderEmployeeId: string;
      totalMembers: number;
      workingCount: number;
      todayTotalHours: number;
      yesterdayTotalHours: number;
      avgRating: number;
      members: LiveEmployeeRow[];
    }
  >;
  shifts: Shift[];
  leaveRequests: LeaveRequest[];
  upcomingLeaves: LeaveRequest[];
  leaveStatsByDept: Array<{
    departmentId: string;
    departmentName: string;
    total: number;
    approved: number;
    pending: number;
    rejected: number;
    totalDaysApproved: number;
  }>;
  leaveStatsByTeam: Array<{
    teamId: string;
    teamName: string;
    total: number;
    approved: number;
    pending: number;
    rejected: number;
  }>;
  departmentPerformance: Array<{
    departmentId: string;
    departmentName: string;
    headName: string;
    headcount: number;
    presentCount: number;
    attendanceRate: number;
    avgRating: number;
    totalTodayHours: number;
  }>;
  analytics: {
    dailySeries: DailySeriesPoint[];
    lateCheckIns: Array<AttendanceRecord & { employeeName: string }>;
    earlyCheckOuts: Array<AttendanceRecord & { employeeName: string }>;
    absenceReports: Array<AttendanceRecord & { employeeName: string }>;
  };
  holidays: Holiday[];
  announcements: Announcement[];
  performanceReviews: PerformanceReview[];
  activityLogs: ActivityLog[];
}

interface ManagerViewsProps {
  activeTab: string;
  user: UserPublic;
  data: ManagerDashboardData;
  meData: EmployeeDashboardData;
  onRefresh: () => Promise<void>;
  onUserUpdated: (user: UserPublic) => void;
  onSelectTab: (tab: string) => void;
}

export function ManagerViews({
  activeTab,
  user,
  data,
  meData,
  onRefresh,
  onUserUpdated,
  onSelectTab,
}: ManagerViewsProps) {
  // Home live workforce filters
  const [liveSearch, setLiveSearch] = useState('');
  const [liveStatusFilter, setLiveStatusFilter] = useState<AttendanceStatus | 'all'>('all');
  const [liveTeamFilter, setLiveTeamFilter] = useState<string>('all');

  // Directory filters & modals
  const [dirSearch, setDirSearch] = useState('');
  const [dirDept, setDirDept] = useState('all');
  const [dirRole, setDirRole] = useState<'all' | UserRole>('all');
  const [selectedProfile, setSelectedProfile] = useState<UserPublic | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<UserPublic | null>(null);
  const [dirError, setDirError] = useState<string | null>(null);
  const [dirSaving, setDirSaving] = useState(false);

  // Add/Edit Employee form fields
  const [empForm, setEmpForm] = useState({
    name: '',
    email: '',
    phone: '+1 (415) 890-4500',
    role: 'employee' as UserRole,
    departmentId: data.departments[0]?.id ?? '',
    teamId: data.teams[0]?.id ?? '',
    supervisorId: '',
    designation: '',
    shiftId: data.shifts[0]?.id ?? '',
    dateOfJoining: new Date().toISOString().slice(0, 10),
    location: 'San Francisco HQ',
  });

  // Analytics sub-tab
  const [analyticsTab, setAnalyticsTab] = useState<'late' | 'early' | 'absent' | 'hours'>('late');

  // Org & Teams forms
  const [deptForm, setDeptForm] = useState({ name: '', code: '', headName: '', description: '' });
  const [teamForm, setTeamForm] = useState({
    name: '',
    departmentId: data.departments[0]?.id ?? '',
    supervisorId: data.employees.find((e) => e.role === 'supervisor')?.id ?? '',
    description: '',
  });
  const [assignTeamId, setAssignTeamId] = useState<string | null>(null);
  const [assignSupervisorId, setAssignSupervisorId] = useState('');
  const [assignMemberIds, setAssignMemberIds] = useState<string[]>([]);

  // Leave filter & view
  const [leaveTab, setLeaveTab] = useState<
    'all' | 'Pending' | 'Approved' | 'Rejected' | 'Cancelled'
  >('all');
  const [mgrLeaveYear, setMgrLeaveYear] = useState<number>(new Date().getFullYear());
  const [mgrLeaveMode, setMgrLeaveMode] = useState<'list' | 'calendar'>('list');
  const [mgrCalendarMonth, setMgrCalendarMonth] = useState<number>(new Date().getMonth());

  // Operations forms (Shift, Holiday, Announcement)
  const [shiftForm, setShiftForm] = useState({
    name: '',
    startTime: '09:00',
    endTime: '18:00',
    graceMinutes: '15',
  });
  const [holidayForm, setHolidayForm] = useState({
    name: '',
    date: '',
    type: 'Company Holiday' as Holiday['type'],
    description: '',
  });
  const [annForm, setAnnForm] = useState({
    title: '',
    content: '',
    category: 'General' as Announcement['category'],
    pinned: false,
  });

  const [opFeedback, setOpFeedback] = useState<string | null>(null);

  if (activeTab === 'home' || activeTab === 'overview' || activeTab === 'activities') {
    const pendingLeaves = data.leaveRequests.filter((l) => l.status === 'Pending').length;
    return (
      <EmployeeViews
        activeTab="overview"
        data={meData}
        onRefresh={onRefresh}
        onUserUpdated={onUserUpdated}
        onSelectTab={(tab) => {
          if (tab === 'leave') onSelectTab('leaves');
          else if (tab === 'attendance') onSelectTab('analytics');
          else onSelectTab(tab);
        }}
        roleSummaryText={`Company Live: ${data.overview.presentToday}/${data.overview.totalHeadcount} present · ${data.overview.currentlyWorking} currently working · ${pendingLeaves} pending approval(s)`}
        roleActionLabel="Executive Dashboard"
        onRoleAction={() => onSelectTab('executive')}
      />
    );
  }

  if (activeTab === 'my-records') {
    return (
      <EmployeeViews
        activeTab="dashboard"
        data={meData}
        onRefresh={onRefresh}
        onUserUpdated={onUserUpdated}
        onSelectTab={onSelectTab}
      />
    );
  }

  if (
    activeTab === 'time-tracker' ||
    activeTab === 'time-logs' ||
    activeTab === 'timesheets' ||
    activeTab === 'calendar' ||
    activeTab === 'feeds' ||
    activeTab === 'files' ||
    activeTab === 'travel' ||
    activeTab === 'cases' ||
    activeTab === 'goals' ||
    activeTab === 'feedback'
  ) {
    return (
      <EmployeeViews
        activeTab={activeTab}
        data={meData}
        onRefresh={onRefresh}
        onUserUpdated={onUserUpdated}
        onSelectTab={onSelectTab}
      />
    );
  }

  if (activeTab === 'profile') {
    return <ProfileSettingsView user={user} onUserUpdated={onUserUpdated} />;
  }

  const supervisors = data.employees.filter(
    (e) => (e.role === 'supervisor' || e.role === 'manager') && e.employmentStatus === 'Active'
  );

  // Handlers
  const openAddEmployee = () => {
    setDirError(null);
    setEmpForm({
      name: '',
      email: '',
      phone: '+1 (415) 890-4500',
      role: 'employee',
      departmentId: data.departments[0]?.id ?? '',
      teamId: data.teams[0]?.id ?? '',
      supervisorId: '',
      designation: '',
      shiftId: data.shifts[0]?.id ?? '',
      dateOfJoining: new Date().toISOString().slice(0, 10),
      location: 'San Francisco HQ',
    });
    setShowAddModal(true);
  };

  const openEditEmployee = (emp: UserPublic) => {
    setDirError(null);
    setEditingEmployee(emp);
    setEmpForm({
      name: emp.name,
      email: emp.email,
      phone: emp.phone,
      role: emp.role,
      departmentId: emp.departmentId,
      teamId: emp.teamId ?? '',
      supervisorId: emp.supervisorId ?? '',
      designation: emp.designation,
      shiftId: emp.shiftId,
      dateOfJoining: emp.dateOfJoining,
      location: emp.location,
    });
  };

  const handleSaveNewEmployee = async (e: FormEvent) => {
    e.preventDefault();
    setDirError(null);
    setDirSaving(true);
    try {
      await apiFetch('/api/manager/employees', {
        method: 'POST',
        body: JSON.stringify({
          ...empForm,
          teamId: empForm.teamId || null,
          supervisorId: empForm.supervisorId || null,
        }),
      });
      setShowAddModal(false);
      await onRefresh();
    } catch (err) {
      setDirError(err instanceof Error ? err.message : 'Unable to create employee.');
    } finally {
      setDirSaving(false);
    }
  };

  const handleSaveEditEmployee = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingEmployee) return;
    setDirError(null);
    setDirSaving(true);
    try {
      await apiFetch(`/api/manager/employees/${editingEmployee.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: empForm.name,
          phone: empForm.phone,
          role: empForm.role,
          departmentId: empForm.departmentId,
          teamId: empForm.teamId || null,
          supervisorId: empForm.supervisorId || null,
          designation: empForm.designation,
          shiftId: empForm.shiftId,
          location: empForm.location,
        }),
      });
      setEditingEmployee(null);
      await onRefresh();
    } catch (err) {
      setDirError(err instanceof Error ? err.message : 'Unable to update employee.');
    } finally {
      setDirSaving(false);
    }
  };

  const handleToggleEmployeeStatus = async (emp: UserPublic) => {
    const nextStatus = emp.employmentStatus === 'Active' ? 'Inactive' : 'Active';
    await apiFetch(`/api/manager/employees/${emp.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ employmentStatus: nextStatus }),
    });
    await onRefresh();
  };

  const handleCreateDept = async (e: FormEvent) => {
    e.preventDefault();
    if (!deptForm.name.trim() || !deptForm.code.trim()) return;
    await apiFetch('/api/manager/departments', {
      method: 'POST',
      body: JSON.stringify(deptForm),
    });
    setDeptForm({ name: '', code: '', headName: '', description: '' });
    await onRefresh();
  };

  const handleCreateTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!teamForm.name.trim() || !teamForm.departmentId || !teamForm.supervisorId) return;
    await apiFetch('/api/manager/teams', {
      method: 'POST',
      body: JSON.stringify(teamForm),
    });
    setTeamForm({
      name: '',
      departmentId: data.departments[0]?.id ?? '',
      supervisorId: supervisors[0]?.id ?? '',
      description: '',
    });
    await onRefresh();
  };

  const openTeamAssignModal = (teamId: string) => {
    const team = data.teams.find((t) => t.id === teamId);
    if (!team) return;
    setAssignTeamId(teamId);
    setAssignSupervisorId(team.supervisorId);
    setAssignMemberIds(team.members.map((m) => m.user.id));
  };

  const handleSaveTeamAssignment = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignTeamId) return;
    await apiFetch(`/api/manager/teams/${assignTeamId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        supervisorId: assignSupervisorId,
        memberIds: assignMemberIds,
      }),
    });
    setAssignTeamId(null);
    await onRefresh();
  };

  const handleLeaveDecision = async (leaveId: string, decision: 'Approved' | 'Rejected') => {
    await apiFetch(`/api/leaves/${leaveId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, comment: 'Reviewed by Management' }),
    });
    await onRefresh();
  };

  const handleCreateShift = async (e: FormEvent) => {
    e.preventDefault();
    if (!shiftForm.name.trim()) return;
    await apiFetch('/api/manager/shifts', {
      method: 'POST',
      body: JSON.stringify({
        ...shiftForm,
        graceMinutes: Number(shiftForm.graceMinutes),
      }),
    });
    setShiftForm({ name: '', startTime: '09:00', endTime: '18:00', graceMinutes: '15' });
    setOpFeedback('New shift schedule saved.');
    await onRefresh();
  };

  const handleCreateHoliday = async (e: FormEvent) => {
    e.preventDefault();
    if (!holidayForm.name.trim() || !holidayForm.date) return;
    await apiFetch('/api/manager/holidays', {
      method: 'POST',
      body: JSON.stringify(holidayForm),
    });
    setHolidayForm({ name: '', date: '', type: 'Company Holiday', description: '' });
    setOpFeedback('Holiday added to company calendar.');
    await onRefresh();
  };

  const handleDeleteHoliday = async (id: string) => {
    await apiFetch(`/api/manager/holidays/${id}`, { method: 'DELETE' });
    await onRefresh();
  };

  const handleCreateAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!annForm.title.trim() || !annForm.content.trim()) return;
    await apiFetch('/api/manager/announcements', {
      method: 'POST',
      body: JSON.stringify(annForm),
    });
    setAnnForm({ title: '', content: '', category: 'General', pinned: false });
    setOpFeedback('Announcement published to all active personnel.');
    await onRefresh();
  };

  // ── ANALYTICS VIEW ───────────────────────────────────────────────────────────
  if (activeTab === 'analytics' || activeTab === 'attendance') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Daily & Weekly Workforce Attendance Trend
              </h2>
              <p className="text-xs text-slate-500">
                Company-wide daily presence, approved leave, and absence trajectory
              </p>
            </div>
            <AttendanceTrendChart data={data.analytics.dailySeries} />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Team Working Hours Comparison
              </h2>
              <p className="text-xs text-slate-500">Today vs. yesterday cumulative hours</p>
            </div>
            <WorkingHoursBarChart
              items={data.teams.map((t) => ({
                label: `${t.name} (${t.totalMembers})`,
                todayHours: t.todayTotalHours,
                yesterdayHours: t.yesterdayTotalHours,
              }))}
            />
          </div>
        </div>

        {/* Exception & Monthly Hours Reports */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Monthly Attendance Exceptions & Working Hours
              </h2>
              <p className="text-xs text-slate-500">
                Late check-ins, early check-outs, absences, and monthly cumulative hours
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              {[
                { id: 'late', label: `Late Check-Ins (${data.analytics.lateCheckIns.length})` },
                { id: 'early', label: `Early Outs (${data.analytics.earlyCheckOuts.length})` },
                { id: 'absent', label: `Absences (${data.analytics.absenceReports.length})` },
                { id: 'hours', label: 'Monthly Hours' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAnalyticsTab(t.id as typeof analyticsTab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    analyticsTab === t.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            {analyticsTab === 'hours' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Department · Team</th>
                    <th className="py-3 px-4 text-right">Present Days</th>
                    <th className="py-3 px-4 text-right">Yesterday Hrs</th>
                    <th className="py-3 px-4 text-right">Today Hrs</th>
                    <th className="py-3 px-4 text-right">Monthly Total Hrs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {data.liveEmployees.map((row) => (
                    <tr key={row.user.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {row.user.name}{' '}
                        <span className="font-mono font-normal text-slate-500">
                          ({row.user.employeeId})
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {row.user.departmentName}
                        {row.user.teamName ? ` · ${row.user.teamName}` : ''}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {row.monthlyPresentDays}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatHours(row.yesterdayHours)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                        {formatHours(row.todayHours)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#0F294A]">
                        {formatHours(row.monthlyTotalHours)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Employee ID</th>
                    <th className="py-3 px-4">Check In</th>
                    <th className="py-3 px-4">Check Out</th>
                    <th className="py-3 px-4 text-right">Duration</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {(analyticsTab === 'late'
                    ? data.analytics.lateCheckIns
                    : analyticsTab === 'early'
                    ? data.analytics.earlyCheckOuts
                    : data.analytics.absenceReports
                  ).map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-800">
                        {rec.date}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {rec.employeeName}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">{rec.employeeId}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {formatTimeShort(rec.checkInTime)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {formatTimeShort(rec.checkOutTime)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        {formatHours(rec.totalHours)}
                      </td>
                      <td className="py-3 px-4">
                        <AttendanceStatusBadge status={rec.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── EMPLOYEE DIRECTORY ───────────────────────────────────────────────────────
  if (activeTab === 'directory' || activeTab === 'jobs') {
    const filteredDir = data.employees.filter((emp) => {
      if (dirDept !== 'all' && emp.departmentId !== dirDept) return false;
      if (dirRole !== 'all' && emp.role !== dirRole) return false;
      if (dirSearch.trim()) {
        const q = dirSearch.toLowerCase();
        return (
          emp.name.toLowerCase().includes(q) ||
          emp.employeeId.toLowerCase().includes(q) ||
          emp.email.toLowerCase().includes(q) ||
          emp.designation.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return (
      <div className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Company Employee Directory
            </h2>
            <p className="text-xs text-slate-500">
              Add, edit, inspect, or deactivate employee, supervisor, and manager records
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Search name, ID, email..."
                className="pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              />
            </div>

            <select
              value={dirDept}
              onChange={(e) => setDirDept(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Departments</option>
              {data.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={dirRole}
              onChange={(e) => setDirRole(e.target.value as typeof dirRole)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Roles</option>
              <option value="employee">Employees</option>
              <option value="supervisor">Supervisors</option>
              <option value="manager">Managers</option>
            </select>

            <button
              type="button"
              onClick={openAddEmployee}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Employee</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">ID & Role</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Department & Team</th>
                  <th className="py-3 px-4">Supervisor</th>
                  <th className="py-3 px-4">Joined</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredDir.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar name={emp.name} avatarUrl={emp.avatarUrl} size="sm" />
                        <div>
                          <button
                            type="button"
                            onClick={() => setSelectedProfile(emp)}
                            className="font-semibold text-slate-900 hover:text-[#1E3A8A] hover:underline cursor-pointer text-left"
                          >
                            {emp.name}
                          </button>
                          <p className="text-[11px] text-slate-500">{emp.designation}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono text-slate-800">{emp.employeeId}</p>
                      <p className="text-[11px] capitalize text-slate-500">{emp.role}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="text-slate-700">{emp.email}</p>
                      <p className="text-[11px] font-mono text-slate-500">{emp.phone}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="text-slate-800 font-medium">{emp.departmentName}</p>
                      <p className="text-[11px] text-slate-500">{emp.teamName ?? 'No Team'}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {emp.supervisorName ?? 'Executive'}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {emp.dateOfJoining}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                          emp.employmentStatus === 'Active'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {emp.employmentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditEmployee(emp)}
                          className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                          title="Edit employee"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleEmployeeStatus(emp)}
                          disabled={emp.id === user.id}
                          className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 disabled:opacity-40 cursor-pointer"
                          title={
                            emp.employmentStatus === 'Active'
                              ? 'Deactivate employee'
                              : 'Reactivate employee'
                          }
                        >
                          {emp.employmentStatus === 'Active' ? (
                            <UserMinus className="w-3.5 h-3.5 text-red-600" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* View Employee Profile Modal */}
        {selectedProfile && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-3">
                  <UserAvatar
                    name={selectedProfile.name}
                    avatarUrl={selectedProfile.avatarUrl}
                    size="lg"
                  />
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      {selectedProfile.name}
                    </h3>
                    <p className="text-xs text-slate-600">
                      {selectedProfile.employeeId} · {selectedProfile.designation}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProfile(null)}
                  className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-500">Work Email</p>
                  <p className="font-medium text-slate-900">{selectedProfile.email}</p>
                </div>
                <div>
                  <p className="text-slate-500">Phone</p>
                  <p className="font-mono text-slate-900">{selectedProfile.phone}</p>
                </div>
                <div>
                  <p className="text-slate-500">Department</p>
                  <p className="font-medium text-slate-900">{selectedProfile.departmentName}</p>
                </div>
                <div>
                  <p className="text-slate-500">Team & Supervisor</p>
                  <p className="font-medium text-slate-900">
                    {selectedProfile.teamName ?? 'Unassigned'} ·{' '}
                    {selectedProfile.supervisorName ?? 'Executive'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Shift Schedule</p>
                  <p className="font-medium text-slate-900">{selectedProfile.shiftName}</p>
                </div>
                <div>
                  <p className="text-slate-500">Location & Joined</p>
                  <p className="font-medium text-slate-900">
                    {selectedProfile.location} · {selectedProfile.dateOfJoining}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Add / Edit Employee Modal */}
        {(showAddModal || editingEmployee) && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
            <form
              onSubmit={editingEmployee ? handleSaveEditEmployee : handleSaveNewEmployee}
              className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-4 my-8"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-display text-base font-bold text-slate-900">
                  {editingEmployee
                    ? `Edit Employee · ${editingEmployee.employeeId}`
                    : 'Add New Employee'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setEditingEmployee(null);
                  }}
                  className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {dirError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                  {dirError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Full Name</label>
                  <input
                    required
                    type="text"
                    value={empForm.name}
                    onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Work Email</label>
                  <input
                    required
                    disabled={Boolean(editingEmployee)}
                    type="email"
                    value={empForm.email}
                    onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Designation</label>
                  <input
                    required
                    type="text"
                    value={empForm.designation}
                    onChange={(e) => setEmpForm({ ...empForm, designation: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Phone</label>
                  <input
                    type="text"
                    value={empForm.phone}
                    onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">System Role</label>
                  <select
                    value={empForm.role}
                    onChange={(e) => setEmpForm({ ...empForm, role: e.target.value as UserRole })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="employee">Employee</option>
                    <option value="supervisor">Supervisor</option>
                    <option value="manager">Manager</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Department</label>
                  <select
                    value={empForm.departmentId}
                    onChange={(e) => setEmpForm({ ...empForm, departmentId: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {data.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Assigned Team</label>
                  <select
                    value={empForm.teamId}
                    onChange={(e) => setEmpForm({ ...empForm, teamId: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">No Team</option>
                    {data.teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Supervisor</label>
                  <select
                    value={empForm.supervisorId}
                    onChange={(e) => setEmpForm({ ...empForm, supervisorId: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Auto / None</option>
                    {supervisors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.employeeId})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Shift</label>
                  <select
                    value={empForm.shiftId}
                    onChange={(e) => setEmpForm({ ...empForm, shiftId: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {data.shifts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.startTime}–{s.endTime})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Office Location</label>
                  <input
                    type="text"
                    value={empForm.location}
                    onChange={(e) => setEmpForm({ ...empForm, location: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {!editingEmployee && (
                <p className="text-[11px] text-slate-500">
                  Initial login password will be set to{' '}
                  <span className="font-mono text-slate-800">Nexora@2026</span>.
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setEditingEmployee(null);
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={dirSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163864] rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {dirSaving ? 'Saving...' : editingEmployee ? 'Update Employee' : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ── DEPARTMENTS & TEAM MANAGEMENT ────────────────────────────────────────────
  if (activeTab === 'org' || activeTab === 'performance') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Departments List & Create */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Building2 className="w-4 h-4 text-[#0F294A]" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Departments ({data.departments.length})
              </h2>
            </div>

            <div className="divide-y divide-slate-100">
              {data.departments.map((dept) => {
                const count = data.employees.filter(
                  (e) => e.departmentId === dept.id && e.employmentStatus === 'Active'
                ).length;
                return (
                  <div key={dept.id} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {dept.name}{' '}
                        <span className="font-mono text-xs text-slate-500">({dept.code})</span>
                      </p>
                      <p className="text-xs text-slate-500">{dept.description}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Department Head: {dept.headName}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-[#0F294A] shrink-0">
                      {count} staff
                    </span>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleCreateDept}
              className="border-t border-slate-200 pt-4 space-y-3"
            >
              <p className="text-xs font-semibold text-slate-800">Add Department</p>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  type="text"
                  placeholder="Department Name"
                  value={deptForm.name}
                  onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  required
                  type="text"
                  placeholder="Code (e.g. FIN)"
                  value={deptForm.code}
                  onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono uppercase"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder="Department Head"
                  value={deptForm.headName}
                  onChange={(e) => setDeptForm({ ...deptForm, headName: e.target.value })}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Short description"
                  value={deptForm.description}
                  onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Department</span>
              </button>
            </form>
          </div>

          {/* Create Team */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Layers className="w-4 h-4 text-[#0F294A]" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Create & Assign Team
              </h2>
            </div>

            <form onSubmit={handleCreateTeam} className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Team Name</label>
                <input
                  required
                  type="text"
                  placeholder="e.g., Data Engineering"
                  value={teamForm.name}
                  onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Department</label>
                  <select
                    value={teamForm.departmentId}
                    onChange={(e) => setTeamForm({ ...teamForm, departmentId: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {data.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Team Leader / Supervisor
                  </label>
                  <select
                    value={teamForm.supervisorId}
                    onChange={(e) => setTeamForm({ ...teamForm, supervisorId: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {supervisors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.employeeId})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Mandate</label>
                <input
                  type="text"
                  placeholder="Team focus area..."
                  value={teamForm.description}
                  onChange={(e) => setTeamForm({ ...teamForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Team</span>
              </button>
            </form>
          </div>
        </div>

        {/* Department Performance Monitoring */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Department Performance Monitoring
            </h2>
            <p className="text-xs text-slate-500">
              Real-time attendance rate, cumulative working hours, and average performance rating by department
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Head</th>
                  <th className="py-3 px-4 text-right">Headcount</th>
                  <th className="py-3 px-4 text-right">Present Today</th>
                  <th className="py-3 px-4 text-right">Attendance Rate</th>
                  <th className="py-3 px-4 text-right">Today Hours</th>
                  <th className="py-3 px-4 text-right">Avg Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {data.departmentPerformance.map((dp) => (
                  <tr key={dp.departmentId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900">{dp.departmentName}</td>
                    <td className="py-3 px-4 text-slate-600">{dp.headName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                      {dp.headcount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                      {dp.presentCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {dp.attendanceRate}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {dp.totalTodayHours.toFixed(1)}h
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0F294A]">
                      {dp.avgRating.toFixed(2)} / 5.0
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* All Teams & Members Monitoring */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Active Teams, Supervisors & Performance
            </h2>
            <p className="text-xs text-slate-500">
              Click “Assign Members / Supervisor” to update team structure in real time
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Team</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Team Leader / Supervisor</th>
                  <th className="py-3 px-4 text-right">Members</th>
                  <th className="py-3 px-4 text-right">Working Now</th>
                  <th className="py-3 px-4 text-right">Today Hrs</th>
                  <th className="py-3 px-4 text-right">Avg Rating</th>
                  <th className="py-3 px-4 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {data.teams.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900">{t.name}</td>
                    <td className="py-3 px-4 text-slate-600">{t.departmentName}</td>
                    <td className="py-3 px-4">
                      <span className="font-medium text-slate-900">{t.leaderName}</span>{' '}
                      <span className="font-mono text-slate-500">({t.leaderEmployeeId})</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                      {t.totalMembers}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                      {t.workingCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {t.todayTotalHours.toFixed(1)}h
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0F294A]">
                      {t.avgRating.toFixed(1)} / 5.0
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openTeamAssignModal(t.id)}
                        className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer"
                      >
                        Assign Members / Supervisor
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {assignTeamId && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveTeamAssignment}
              className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Assign Supervisor & Team Members
                </h3>
                <button
                  type="button"
                  onClick={() => setAssignTeamId(null)}
                  className="p-1 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Assigned Supervisor / Team Leader
                </label>
                <select
                  value={assignSupervisorId}
                  onChange={(e) => setAssignSupervisorId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {supervisors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.employeeId})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Assign Employees to Team
                </label>
                <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {data.employees
                    .filter((e) => e.role === 'employee' && e.employmentStatus === 'Active')
                    .map((emp) => {
                      const checked = assignMemberIds.includes(emp.id);
                      return (
                        <label
                          key={emp.id}
                          className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                        >
                          <span>
                            <strong className="text-slate-900">{emp.name}</strong>{' '}
                            <span className="font-mono text-slate-500">({emp.employeeId})</span>
                          </span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setAssignMemberIds((prev) => [...prev, emp.id]);
                              } else {
                                setAssignMemberIds((prev) => prev.filter((id) => id !== emp.id));
                              }
                            }}
                          />
                        </label>
                      );
                    })}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAssignTeamId(null)}
                  className="px-4 py-2 text-xs border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg cursor-pointer"
                >
                  Save Team Assignment
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ── COMPANY LEAVE MANAGEMENT ─────────────────────────────────────────────────
  if (
    activeTab === 'leaves' ||
    activeTab === 'leave' ||
    activeTab === 'approvals' ||
    activeTab === 'delegation'
  ) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const yearStr = String(mgrLeaveYear);
    const yearLeaves = data.leaveRequests.filter(
      (l) => l.startDate.startsWith(yearStr) || l.endDate.startsWith(yearStr)
    );
    const yearHolidays = data.holidays.filter((h) => h.date.startsWith(yearStr));
    const filtered =
      leaveTab === 'all' ? yearLeaves : yearLeaves.filter((l) => l.status === leaveTab);

    const activeStaff = data.employees.filter((e) => e.employmentStatus === 'Active');
    const upcomingCompanyLeaves = yearLeaves.filter(
      (l) => l.endDate >= todayStr && l.status !== 'Rejected' && l.status !== 'Cancelled'
    );
    const pastCompanyLeaves = yearLeaves.filter(
      (l) => l.endDate < todayStr || l.status === 'Rejected' || l.status === 'Cancelled'
    );

    const totalApprovedDays = yearLeaves
      .filter((l) => l.status === 'Approved')
      .reduce((sum, l) => sum + l.days, 0);
    const pendingCount = yearLeaves.filter((l) => l.status === 'Pending').length;
    const rejectedOrCancelledCount = yearLeaves.filter(
      (l) => l.status === 'Rejected' || l.status === 'Cancelled'
    ).length;

    const firstDayOfMonth = new Date(mgrLeaveYear, mgrCalendarMonth, 1);
    const startDow = firstDayOfMonth.getDay();
    const daysInMonth = new Date(mgrLeaveYear, mgrCalendarMonth + 1, 0).getDate();
    const mgrCalLabel = firstDayOfMonth.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
    const mgrCalCells: Array<{ day: number | null; dateStr?: string }> = [];
    for (let i = 0; i < startDow; i++) mgrCalCells.push({ day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      mgrCalCells.push({
        day: d,
        dateStr: `${mgrLeaveYear}-${String(mgrCalendarMonth + 1).padStart(2, '0')}-${String(
          d
        ).padStart(2, '0')}`,
      });
    }

    return (
      <div className="space-y-6">
        {/* Top Company Leave Tracker Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <p className="text-xs text-slate-500">Approved Days ({mgrLeaveYear})</p>
              <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {totalApprovedDays}{' '}
                <span className="text-xs font-sans font-normal text-slate-500">days</span>
              </p>
            </div>
            <div className="h-9 w-px bg-slate-200 hidden sm:block" />
            <div>
              <p className="text-xs text-slate-500">Pending Approvals</p>
              <p className="font-display text-2xl font-bold text-amber-700 font-mono tabular-nums">
                {pendingCount}
              </p>
            </div>
            <div className="h-9 w-px bg-slate-200 hidden sm:block" />
            <div>
              <p className="text-xs text-slate-500">Rejected / Cancelled</p>
              <p className="font-display text-2xl font-bold text-slate-700 font-mono tabular-nums">
                {rejectedOrCancelledCount}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMgrLeaveYear((y) => y - 1)}
                className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                aria-label="Previous year"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                01-Jan-{mgrLeaveYear} – 31-Dec-{mgrLeaveYear}
              </span>
              <button
                type="button"
                onClick={() => setMgrLeaveYear((y) => y + 1)}
                className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                aria-label="Next year"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setMgrLeaveMode('list')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  mgrLeaveMode === 'list'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>List</span>
              </button>
              <button
                type="button"
                onClick={() => setMgrLeaveMode('calendar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  mgrLeaveMode === 'calendar'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Calendar</span>
              </button>
            </div>
          </div>
        </div>

        {/* All Employee Leave Balances */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                All Employee Leave Balances
              </h2>
              <p className="text-xs text-slate-500">
                Live available / total leave allowances across all Nexora Technologies personnel
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500">{activeStaff.length} staff</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4 text-right">Annual</th>
                  <th className="py-3 px-4 text-right">Encashment</th>
                  <th className="py-3 px-4 text-right">Maternity</th>
                  <th className="py-3 px-4 text-right">Optional Hol.</th>
                  <th className="py-3 px-4 text-right">Paternity</th>
                  <th className="py-3 px-4 text-right">Sick</th>
                  <th className="py-3 px-4 text-right">Emergency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeStaff.map((emp) => {
                  const fmtBal = (b?: { total: number; used: number }) =>
                    b ? `${Math.max(0, b.total - b.used)}/${b.total}` : '—';
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{emp.name}</p>
                        <p className="text-[11px] font-mono text-slate-500">{emp.employeeId}</p>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                        {emp.departmentName}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#0F294A]">
                        {fmtBal(emp.leaveBalance.annual)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {fmtBal(emp.leaveBalance.encashment)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {fmtBal(emp.leaveBalance.maternity)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {fmtBal(emp.leaveBalance.optionalHolidays)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {fmtBal(emp.leaveBalance.paternity)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {fmtBal(emp.leaveBalance.sick)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {fmtBal(emp.leaveBalance.emergency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Leave Statistics by Department */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Leave Statistics by Department
            </h2>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Department</th>
                  <th className="py-2 text-right">Approved</th>
                  <th className="py-2 text-right">Pending</th>
                  <th className="py-2 text-right">Rejected</th>
                  <th className="py-2 text-right">Approved Days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.leaveStatsByDept.map((d) => (
                  <tr key={d.departmentId}>
                    <td className="py-2.5 font-medium text-slate-900">{d.departmentName}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-emerald-700">
                      {d.approved}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-amber-700">
                      {d.pending}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-red-700">
                      {d.rejected}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {d.totalDaysApproved}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Upcoming Leaves & Observed Holidays */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Upcoming Leaves & Observed Holidays ({mgrLeaveYear})
            </h2>
            {upcomingCompanyLeaves.length === 0 && yearHolidays.length === 0 ? (
              <p className="text-xs text-slate-500">
                No upcoming leaves or holidays scheduled for {mgrLeaveYear}.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {yearHolidays
                  .filter((h) => h.date >= todayStr)
                  .map((h) => (
                    <div key={h.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-[#0F294A]">{h.name}</p>
                        <p className="text-slate-500">{h.type}</p>
                      </div>
                      <span className="font-mono tabular-nums text-[#1D4ED8] font-medium">
                        {h.date}
                      </span>
                    </div>
                  ))}
                {upcomingCompanyLeaves.map((lv) => (
                  <div key={lv.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {lv.employeeName}{' '}
                        <span className="font-mono font-normal text-slate-500">
                          ({lv.employeeId})
                        </span>
                      </p>
                      <p className="text-slate-500">
                        {lv.leaveType} · {lv.status}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-slate-800 font-medium">
                      {lv.startDate} → {lv.endDate} ({lv.days}d)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {mgrLeaveMode === 'calendar' ? (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Company Leave & Holiday Calendar ({mgrLeaveYear})
                </h3>
                <p className="text-xs text-slate-500">
                  Company-wide view of employee leaves and observed holidays
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (mgrCalendarMonth === 0) {
                      setMgrCalendarMonth(11);
                      setMgrLeaveYear((y) => y - 1);
                    } else {
                      setMgrCalendarMonth((m) => m - 1);
                    }
                  }}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-semibold text-slate-900 min-w-[125px] text-center">
                  {mgrCalLabel}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (mgrCalendarMonth === 11) {
                      setMgrCalendarMonth(0);
                      setMgrLeaveYear((y) => y + 1);
                    } else {
                      setMgrCalendarMonth((m) => m + 1);
                    }
                  }}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-500">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {mgrCalCells.map((cell, idx) => {
                if (!cell.day || !cell.dateStr) {
                  return <div key={`m-empty-${idx}`} className="h-16 rounded-lg bg-slate-50/50" />;
                }
                const hol = data.holidays.find((h) => h.date === cell.dateStr);
                const dayLeaves = data.leaveRequests.filter(
                  (l) =>
                    l.status !== 'Cancelled' &&
                    l.status !== 'Rejected' &&
                    l.startDate <= cell.dateStr! &&
                    l.endDate >= cell.dateStr!
                );
                let tone = 'bg-white border-slate-200 text-slate-700';
                let label = '';
                if (hol) {
                  tone = 'bg-blue-50 border-blue-200 text-[#0F294A]';
                  label = hol.name;
                } else if (dayLeaves.some((l) => l.status === 'Approved')) {
                  tone = 'bg-emerald-50 border-emerald-200 text-emerald-900';
                  label = `${dayLeaves.length} on leave`;
                } else if (dayLeaves.some((l) => l.status === 'Pending')) {
                  tone = 'bg-orange-50 border-orange-200 text-orange-900';
                  label = `${dayLeaves.length} pending`;
                }
                return (
                  <div
                    key={cell.dateStr}
                    className={`h-16 p-1.5 rounded-lg border flex flex-col justify-between text-left ${tone}`}
                  >
                    <span className="text-xs font-mono tabular-nums font-semibold">
                      {cell.day}
                    </span>
                    {label && (
                      <span className="text-[10px] font-medium truncate" title={label}>
                        {label}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* All Leave Requests & Supervisor Decision History */
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  All Company Leave Requests & Approval History ({mgrLeaveYear})
                </h2>
                <p className="text-xs text-slate-500">
                  {upcomingCompanyLeaves.length} upcoming/pending · {pastCompanyLeaves.length} past
                  or finalized
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start overflow-x-auto">
                {(['all', 'Pending', 'Approved', 'Rejected', 'Cancelled'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setLeaveTab(t)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      leaveTab === t
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t === 'all' ? 'All' : t}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Leave Type</th>
                    <th className="py-3 px-4">From → To</th>
                    <th className="py-3 px-4 text-right">Days</th>
                    <th className="py-3 px-4">Reason & Team Email</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Reviewed By</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        No leave requests recorded for {mgrLeaveYear} under this filter.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((lv) => (
                      <tr key={lv.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-semibold text-slate-900">{lv.employeeName}</p>
                          <p className="text-[11px] font-mono text-slate-500">{lv.employeeId}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-800 whitespace-nowrap">
                          <p>{lv.leaveType}</p>
                          {lv.duration === 'Half Day' && (
                            <p className="text-[11px] text-slate-500">Half Day</p>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {lv.startDate} → {lv.endDate}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                          {lv.days}
                        </td>
                        <td className="py-3 px-4 text-slate-600 max-w-xs">
                          <p className="truncate">{lv.reason}</p>
                          {lv.teamEmail && (
                            <p className="text-[11px] font-mono text-[#1D4ED8] mt-0.5">
                              {lv.teamEmail}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <LeaveStatusBadge status={lv.status} />
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {lv.reviewedByName ?? 'Awaiting Supervisor'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {lv.status === 'Pending' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleLeaveDecision(lv.id, 'Approved')}
                                className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                title="Approve"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleLeaveDecision(lv.id, 'Rejected')}
                                className="p-1.5 rounded border border-red-300 text-red-700 hover:bg-red-50 cursor-pointer"
                                title="Reject"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Finalized</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── REPORTS & EXPORTS (EXCEL / PDF) ──────────────────────────────────────────
  if (activeTab === 'reports') {
    const attendanceRows = data.liveEmployees.map((r) => ({
      employeeId: r.user.employeeId,
      name: r.user.name,
      department: r.user.departmentName,
      team: r.user.teamName ?? '—',
      supervisor: r.user.supervisorName ?? 'Executive',
      checkIn: formatTimeShort(r.todayAttendance?.checkInTime ?? null),
      checkOut: formatTimeShort(r.todayAttendance?.checkOutTime ?? null),
      todayHours: r.todayHours.toFixed(2),
      yesterdayHours: r.yesterdayHours.toFixed(2),
      status: r.availabilityLabel,
    }));

    const attendanceCols = [
      { header: 'Employee ID', key: 'employeeId' },
      { header: 'Name', key: 'name' },
      { header: 'Department', key: 'department' },
      { header: 'Team', key: 'team' },
      { header: 'Supervisor', key: 'supervisor' },
      { header: 'Check In', key: 'checkIn' },
      { header: 'Check Out', key: 'checkOut' },
      { header: 'Today Hrs', key: 'todayHours' },
      { header: 'Yesterday Hrs', key: 'yesterdayHours' },
      { header: 'Status', key: 'status' },
    ];

    const hoursRows = data.liveEmployees.map((r) => ({
      employeeId: r.user.employeeId,
      name: r.user.name,
      department: r.user.departmentName,
      presentDays: r.monthlyPresentDays,
      yesterdayHours: r.yesterdayHours.toFixed(2),
      todayHours: r.todayHours.toFixed(2),
      monthlyTotalHours: r.monthlyTotalHours.toFixed(2),
    }));

    const hoursCols = [
      { header: 'Employee ID', key: 'employeeId' },
      { header: 'Name', key: 'name' },
      { header: 'Department', key: 'department' },
      { header: 'Present Days', key: 'presentDays' },
      { header: 'Yesterday Hrs', key: 'yesterdayHours' },
      { header: 'Today Hrs', key: 'todayHours' },
      { header: 'Monthly Total Hrs', key: 'monthlyTotalHours' },
    ];

    const leaveRows = data.leaveRequests.map((l) => ({
      employeeId: l.employeeId,
      employeeName: l.employeeName,
      leaveType: l.leaveType,
      startDate: l.startDate,
      endDate: l.endDate,
      days: l.days,
      status: l.status,
      reviewedBy: l.reviewedByName ?? 'Pending',
      reason: l.reason,
    }));

    const leaveCols = [
      { header: 'Employee ID', key: 'employeeId' },
      { header: 'Employee Name', key: 'employeeName' },
      { header: 'Leave Type', key: 'leaveType' },
      { header: 'From', key: 'startDate' },
      { header: 'To', key: 'endDate' },
      { header: 'Days', key: 'days' },
      { header: 'Status', key: 'status' },
      { header: 'Reviewed By', key: 'reviewedBy' },
      { header: 'Reason', key: 'reason' },
    ];

    const teamPerfRows = data.teams.map((t) => ({
      teamName: t.name,
      department: t.departmentName,
      leader: t.leaderName,
      members: t.totalMembers,
      workingNow: t.workingCount,
      todayHours: t.todayTotalHours.toFixed(2),
      yesterdayHours: t.yesterdayTotalHours.toFixed(2),
      avgRating: t.avgRating.toFixed(2),
    }));

    const teamPerfCols = [
      { header: 'Team Name', key: 'teamName' },
      { header: 'Department', key: 'department' },
      { header: 'Team Leader', key: 'leader' },
      { header: 'Members', key: 'members' },
      { header: 'Working Now', key: 'workingNow' },
      { header: 'Today Hrs', key: 'todayHours' },
      { header: 'Yesterday Hrs', key: 'yesterdayHours' },
      { header: 'Avg Performance Rating', key: 'avgRating' },
    ];

    const reportCards = [
      {
        title: 'Employee Attendance Report',
        desc: 'Live check-in/out logs, status indicators, and daily hours for all active personnel.',
        count: `${attendanceRows.length} employees`,
        onExcel: () =>
          exportToExcel('nexora-attendance-report', 'Attendance', attendanceCols, attendanceRows),
        onPdf: () =>
          exportToPdf(
            'nexora-attendance-report',
            'Employee Attendance Report',
            'Live Company-Wide Attendance Snapshot',
            attendanceCols,
            attendanceRows
          ),
      },
      {
        title: 'Monthly Working Hours Report',
        desc: 'Cumulative monthly hours, present day counts, and daily hour comparisons.',
        count: `${hoursRows.length} records`,
        onExcel: () =>
          exportToExcel('nexora-monthly-hours', 'Monthly Hours', hoursCols, hoursRows),
        onPdf: () =>
          exportToPdf(
            'nexora-monthly-hours',
            'Monthly Working Hours Report',
            'Cumulative Workforce Hours Summary',
            hoursCols,
            hoursRows
          ),
      },
      {
        title: 'Company Leave Report',
        desc: 'Complete history of Casual, Sick, Paid, and Emergency leave requests and approvals.',
        count: `${leaveRows.length} requests`,
        onExcel: () => exportToExcel('nexora-leave-report', 'Leave Report', leaveCols, leaveRows),
        onPdf: () =>
          exportToPdf(
            'nexora-leave-report',
            'Company Leave Report',
            'All Employee Leave Requests & Approvals',
            leaveCols,
            leaveRows
          ),
      },
      {
        title: 'Team Performance Report',
        desc: 'Team-wise headcount, supervisor leadership, cumulative hours, and average performance ratings.',
        count: `${teamPerfRows.length} teams`,
        onExcel: () =>
          exportToExcel('nexora-team-performance', 'Team Performance', teamPerfCols, teamPerfRows),
        onPdf: () =>
          exportToPdf(
            'nexora-team-performance',
            'Team Performance Report',
            'Department & Team Operational Summary',
            teamPerfCols,
            teamPerfRows
          ),
      },
    ];

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Enterprise Reports & Export Center
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Generate and download live database-backed Excel (.xlsx) spreadsheets or formatted PDF
            documents for executive review.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {reportCards.map((card) => (
            <div
              key={card.title}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    {card.title}
                  </h3>
                  <span className="font-mono text-xs text-slate-500">{card.count}</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{card.desc}</p>
              </div>

              <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={card.onExcel}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F294A] hover:bg-[#163864] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Export Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={card.onPdf}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  <span>Export PDF (.pdf)</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ── SHIFTS, HOLIDAYS, ANNOUNCEMENTS & ACTIVITY ───────────────────────────────
  if (activeTab === 'operations' || activeTab === 'more') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              Manager Administration & Operations
            </h2>
            <p className="text-xs text-slate-500">
              Manage shifts, holidays, announcements, employee directory, and department teams
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectTab('directory')}
              className="px-3 py-1.5 rounded-lg bg-[#0F294A] text-white text-xs font-semibold cursor-pointer"
            >
              Employee Directory
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('org')}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              Departments & Teams
            </button>
          </div>
        </div>
        {opFeedback && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
            {opFeedback}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Shift Management */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <Clock className="w-4 h-4 text-[#0F294A]" />
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Shift Management
              </h2>
            </div>
            <div className="space-y-2.5">
              {data.shifts.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                >
                  <p className="font-semibold text-slate-900">{s.name}</p>
                  <p className="font-mono text-slate-600 mt-0.5">
                    {s.startTime} – {s.endTime} · {s.graceMinutes}m grace
                  </p>
                </div>
              ))}
            </div>
            <form onSubmit={handleCreateShift} className="space-y-2.5 border-t border-slate-100 pt-3">
              <input
                required
                type="text"
                placeholder="New shift name"
                value={shiftForm.name}
                onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="time"
                  value={shiftForm.startTime}
                  onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
                <input
                  type="time"
                  value={shiftForm.endTime}
                  onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
                <input
                  type="number"
                  placeholder="Grace"
                  value={shiftForm.graceMinutes}
                  onChange={(e) => setShiftForm({ ...shiftForm, graceMinutes: e.target.value })}
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-[#0F294A] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Add Shift
              </button>
            </form>
          </div>

          {/* Holiday Calendar Management */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <Calendar className="w-4 h-4 text-[#0F294A]" />
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Holiday Calendar
              </h2>
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
              {data.holidays.map((h) => (
                <div key={h.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{h.name}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {h.date} · {h.type}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteHoliday(h.id)}
                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    title="Remove holiday"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <form onSubmit={handleCreateHoliday} className="space-y-2.5 border-t border-slate-100 pt-3">
              <input
                required
                type="text"
                placeholder="Holiday name"
                value={holidayForm.name}
                onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  type="date"
                  value={holidayForm.date}
                  onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <select
                  value={holidayForm.type}
                  onChange={(e) =>
                    setHolidayForm({ ...holidayForm, type: e.target.value as Holiday['type'] })
                  }
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Company Holiday">Company</option>
                  <option value="Public Holiday">Public</option>
                  <option value="Optional Holiday">Optional</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-[#0F294A] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Add Holiday
              </button>
            </form>
          </div>

          {/* Publish Announcements */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <Megaphone className="w-4 h-4 text-[#0F294A]" />
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Broadcast Announcement
              </h2>
            </div>
            <form onSubmit={handleCreateAnnouncement} className="space-y-2.5">
              <input
                required
                type="text"
                placeholder="Announcement headline"
                value={annForm.title}
                onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <select
                value={annForm.category}
                onChange={(e) =>
                  setAnnForm({
                    ...annForm,
                    category: e.target.value as Announcement['category'],
                  })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="General">General</option>
                <option value="Policy">Policy</option>
                <option value="HR Update">HR Update</option>
                <option value="Event">Event</option>
              </select>
              <textarea
                required
                rows={4}
                placeholder="Write announcement message for all Nexora Technologies personnel..."
                value={annForm.content}
                onChange={(e) => setAnnForm({ ...annForm, content: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={annForm.pinned}
                  onChange={(e) => setAnnForm({ ...annForm, pinned: e.target.checked })}
                />
                <span>Pin announcement to top</span>
              </label>
              <button
                type="submit"
                className="w-full py-2 bg-[#0F294A] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Publish Announcement
              </button>
            </form>
          </div>
        </div>

        {/* Activity History Log */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#0F294A]" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              System Activity History
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Target / Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.activityLogs.slice(0, 20).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {log.actorName}
                    </td>
                    <td className="py-2.5 px-4 capitalize text-slate-600 whitespace-nowrap">
                      {log.actorRole}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[#0F294A] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{log.target}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ── DEFAULT: EXECUTIVE MAIN HOME DASHBOARD (REAL-TIME WORKFORCE TELEMETRY) ───
  const filteredLive = data.liveEmployees.filter((row) => {
    if (liveStatusFilter !== 'all' && row.currentStatus !== liveStatusFilter) return false;
    if (liveTeamFilter !== 'all' && row.user.teamId !== liveTeamFilter) return false;
    if (liveSearch.trim()) {
      const q = liveSearch.toLowerCase();
      return (
        row.user.name.toLowerCase().includes(q) ||
        row.user.employeeId.toLowerCase().includes(q) ||
        (row.user.teamName ?? '').toLowerCase().includes(q) ||
        (row.user.supervisorName ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* 9-Metric Company Overview Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {[
          { label: 'Total Employees', val: data.overview.totalEmployees, sub: `${data.overview.totalHeadcount} active staff`, Icon: Users, color: 'text-slate-900' },
          { label: 'Total Supervisors', val: data.overview.totalSupervisors, sub: `${data.overview.totalManagers} managers`, Icon: Shield, color: 'text-[#0F294A]' },
          { label: 'Departments & Teams', val: `${data.overview.totalDepartments} / ${data.overview.totalActiveTeams}`, sub: 'Active org units', Icon: Building2, color: 'text-[#1E3A8A]' },
          { label: 'Present / Working', val: `${data.overview.presentToday} / ${data.overview.currentlyWorking}`, sub: `${data.overview.checkedOutToday} checked out`, Icon: CheckCircle2, color: 'text-emerald-700' },
          { label: 'Absent / On Leave', val: `${data.overview.absentToday} / ${data.overview.onLeaveToday}`, sub: `${data.overview.notCheckedIn} not checked in`, Icon: Calendar, color: 'text-orange-700' },
        ].map((kpi) => {
          const Icon = kpi.Icon;
          return (
            <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{kpi.label}</span>
                <Icon className={`w-4 h-4 ${kpi.color}`} />
              </div>
              <p className={`font-display text-2xl font-bold tabular-nums ${kpi.color}`}>
                {kpi.val}
              </p>
              <p className="text-[11px] text-slate-500">{kpi.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Workforce Breakdown Donut + Attendance Trend Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Live Workforce Status
            </h2>
            <p className="text-xs text-slate-500">Real-time attendance distribution across Nexora</p>
          </div>
          <WorkforceDonutChart
            centerValue={data.overview.totalHeadcount}
            centerLabel="Active Staff"
            segments={[
              { label: 'Present / Working', value: data.overview.currentlyWorking, color: '#16A34A' },
              { label: 'Checked Out', value: data.overview.checkedOutToday, color: '#2563EB' },
              { label: 'On Leave', value: data.overview.onLeaveToday, color: '#EA580C' },
              { label: 'Absent', value: data.overview.absentToday, color: '#DC2626' },
              { label: 'Not Checked In', value: data.overview.notCheckedIn, color: '#64748B' },
            ]}
          />
        </div>

        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Daily Attendance & Working Hours Trend
            </h2>
            <p className="text-xs text-slate-500">
              Hover any day to inspect present, leave, absent counts, and average hours
            </p>
          </div>
          <AttendanceTrendChart data={data.analytics.dailySeries} />
        </div>
      </div>

      {/* Team-Wise Availability & Leadership */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Team-Wise Availability & Leadership
            </h2>
            <p className="text-xs text-slate-500">
              Team leaders, active headcount, and yesterday vs. today working hours
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            {data.teams.length} teams
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {data.teams.map((t) => (
            <div
              key={t.id}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{t.name}</h3>
                  <p className="text-xs text-slate-500">
                    Lead: <span className="text-slate-800 font-medium">{t.leaderName}</span>
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs font-semibold text-emerald-700">
                  {t.workingCount}/{t.totalMembers}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 pt-2 border-t border-slate-200/70">
                <span>Today: {t.todayTotalHours.toFixed(1)}h</span>
                <span>Yest: {t.yesterdayTotalHours.toFixed(1)}h</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Workforce Matrix Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Real-Time Employee Attendance & Availability
            </h2>
            <p className="text-xs text-slate-500">
              Live check-in/out times, yesterday & today hours, and team leader assignment
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={liveSearch}
                onChange={(e) => setLiveSearch(e.target.value)}
                placeholder="Search employee, ID, team..."
                className="pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <select
              value={liveTeamFilter}
              onChange={(e) => setLiveTeamFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Teams</option>
              {data.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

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
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLiveStatusFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    liveStatusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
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
                <th className="py-3 px-4">Team & Leader</th>
                <th className="py-3 px-4">Check In</th>
                <th className="py-3 px-4">Check Out</th>
                <th className="py-3 px-4 text-right">Today Hrs</th>
                <th className="py-3 px-4 text-right">Yesterday Hrs</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredLive.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No employees match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredLive.map((row) => (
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
                          <p className="text-[11px] font-mono text-slate-500">
                            {row.user.employeeId} · {row.user.designation}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-medium text-slate-800">
                        {row.user.teamName ?? row.user.departmentName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Lead: {row.user.supervisorName ?? 'Executive'}
                      </p>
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
