export type UserRole = 'employee' | 'supervisor' | 'manager';

export type AttendanceStatus =
  | 'working'
  | 'checked_out'
  | 'on_leave'
  | 'absent'
  | 'not_checked_in';

export type LeaveType =
  | 'Annual Leave'
  | 'Encashment Leave'
  | 'Maternity Leave'
  | 'Optional Holidays'
  | 'Paternity Leave'
  | 'Sick Leave'
  | 'Emergency Leave'
  | 'Casual Leave'
  | 'Paid Leave';

export type LeaveDuration = 'Full Day' | 'Half Day';

export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';

export type EmploymentStatus = 'Active' | 'Inactive';

export interface LeaveBalanceBucket {
  total: number;
  used: number;
}

export interface LeaveBalance {
  annual: LeaveBalanceBucket;
  encashment: LeaveBalanceBucket;
  maternity: LeaveBalanceBucket;
  optionalHolidays: LeaveBalanceBucket;
  paternity: LeaveBalanceBucket;
  sick: LeaveBalanceBucket;
  emergency: LeaveBalanceBucket;
  casual: LeaveBalanceBucket;
  paid: LeaveBalanceBucket;
}

export interface UserPublic {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  departmentId: string;
  departmentName: string;
  teamId: string | null;
  teamName: string | null;
  supervisorId: string | null;
  supervisorName: string | null;
  designation: string;
  shiftId: string;
  shiftName: string;
  dateOfJoining: string;
  dateOfBirth?: string;
  employmentStatus: EmploymentStatus;
  avatarUrl?: string;
  location: string;
  emergencyContact: string;
  leaveBalance: LeaveBalance;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  headName: string;
  description: string;
  createdAt: string;
}

export interface Team {
  id: string;
  name: string;
  departmentId: string;
  supervisorId: string;
  description: string;
  createdAt: string;
}

export interface Shift {
  id: string;
  name: string;
  startTime: string; // HH:MM (24h)
  endTime: string;   // HH:MM (24h)
  graceMinutes: number;
  workDays: string[];
}

export interface AttendanceRecord {
  id: string;
  userId: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  checkInTime: string | null;  // ISO string
  checkOutTime: string | null; // ISO string
  totalHours: number;          // decimal hours
  status: AttendanceStatus;
  isLate: boolean;
  isEarlyOut: boolean;
  notes?: string;
}

export interface LeaveRequest {
  id: string;
  userId: string;
  employeeId: string;
  employeeName: string;
  departmentId: string;
  teamId: string | null;
  supervisorId: string | null;
  leaveType: LeaveType;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  duration?: LeaveDuration;
  days: number;
  teamEmail?: string;
  reason: string;
  status: LeaveStatus;
  requestDate: string; // YYYY-MM-DD
  reviewedBy: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewComment?: string;
}

export interface Holiday {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  type: 'Public Holiday' | 'Company Holiday' | 'Optional Holiday';
  description: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  category: 'Policy' | 'General' | 'HR Update' | 'Event';
  authorName: string;
  authorRole: UserRole;
  createdAt: string;
  pinned: boolean;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'leave' | 'attendance' | 'announcement' | 'system';
  read: boolean;
  createdAt: string;
}

export interface PerformanceReview {
  id: string;
  userId: string;
  reviewerId: string;
  reviewerName: string;
  period: string;
  rating: number; // 1 to 5
  attendanceScore: number; // 0 to 100
  goalsCompleted: number;
  goalsTotal: number;
  summary: string;
  updatedAt: string;
}

export interface ActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  target: string;
  timestamp: string;
}

export interface TimeEntry {
  id: string;
  userId: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  project: string;
  task: string;
  category: 'Development' | 'Meetings' | 'Operations' | 'Design' | 'Support';
  startTime: string; // ISO
  endTime: string | null; // ISO (null when running)
  durationMinutes: number;
  status: 'running' | 'completed';
}

export interface LiveEmployeeRow {
  user: UserPublic;
  todayAttendance: AttendanceRecord | null;
  yesterdayHours: number;
  todayHours: number;
  monthlyPresentDays: number;
  monthlyTotalHours: number;
  currentStatus: AttendanceStatus;
  availabilityLabel: string;
}

export interface ReportingManagerInfo {
  id: string;
  employeeId: string;
  name: string;
  designation: string;
  departmentName: string;
  email: string;
  avatarUrl?: string;
  currentStatus: AttendanceStatus;
  availabilityLabel: string;
}

export interface DepartmentMemberInfo {
  id: string;
  employeeId: string;
  name: string;
  designation: string;
  role: UserRole;
  departmentName: string;
  avatarUrl?: string;
  currentStatus: AttendanceStatus;
  availabilityLabel: string;
}

export interface TravelRequest {
  id: string;
  userId: string;
  employeeId: string;
  employeeName: string;
  destination: string;
  purpose: string;
  startDate: string;
  endDate: string;
  estimatedBudget: number;
  status: 'Pending' | 'Approved' | 'Completed';
  createdAt: string;
}

export interface HrCase {
  id: string;
  userId: string;
  employeeId: string;
  employeeName: string;
  subject: string;
  category: 'Attendance Regularization' | 'Leave Policy' | 'Payroll & Benefits' | 'IT & Access';
  priority: 'Normal' | 'High';
  description: string;
  status: 'Open' | 'In Progress' | 'Resolved';
  createdAt: string;
}

export interface HomeDashboardInsights {
  scopeLabel: 'Department' | 'Team' | 'Company';
  scopeSubject: string;
  employeeOverview: {
    totalEmployees: number;
    present: number;
    absent: number;
    onLeave: number;
    currentlyWorking: number;
    checkedOut: number;
    notCheckedIn: number;
  };
  liveAvailability: Array<{
    id: string;
    employeeId: string;
    name: string;
    designation: string;
    departmentName: string;
    role: UserRole;
    avatarUrl?: string;
    currentStatus: AttendanceStatus;
    availabilityLabel: string;
    checkInTime: string | null;
    todayHours: number;
  }>;
  leaveSummary: {
    pending: number;
    approved: number;
    rejected: number;
    upcoming: number;
    recentRequests: Array<{
      id: string;
      employeeName: string;
      employeeId: string;
      leaveType: LeaveType;
      startDate: string;
      endDate: string;
      days: number;
      status: LeaveStatus;
    }>;
  };
  workingHoursAnalytics: {
    scopeMode: 'personal' | 'aggregate';
    dailyHours: number;
    weeklyHours: number;
    monthlyHours: number;
    avgDailyHours: number;
    dailyBreakdown: Array<{
      date: string;
      label: string;
      hours: number;
    }>;
  };
  alerts: Array<{
    id: string;
    userId: string;
    employeeId: string;
    employeeName: string;
    date: string;
    type: 'late_check_in' | 'early_check_out';
    time: string | null;
    detail: string;
  }>;
  onLeaveToday: Array<{
    userId: string;
    employeeId: string;
    name: string;
    designation: string;
    departmentName: string;
    avatarUrl?: string;
    leaveType: string;
    startDate: string;
    endDate: string;
    days: number;
  }>;
  celebrations: Array<{
    id: string;
    userId: string;
    employeeId: string;
    name: string;
    designation: string;
    departmentName: string;
    avatarUrl?: string;
    type: 'birthday' | 'anniversary';
    dateLabel: string;
    milestone: string;
    daysUntil: number;
    isToday: boolean;
  }>;
  attendancePercentage: {
    overallRate: number;
    presentPct: number;
    onLeavePct: number;
    absentPct: number;
    totalTrackedRecords: number;
    dailyRates: Array<{
      date: string;
      label: string;
      attendanceRate: number;
      presentCount: number;
      totalCount: number;
    }>;
  };
}


