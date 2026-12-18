import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityLog,
  Announcement,
  AppNotification,
  AttendanceRecord,
  AttendanceStatus,
  Department,
  EmploymentStatus,
  Holiday,
  HomeDashboardInsights,
  HrCase,
  LeaveBalance,
  LeaveDuration,
  LeaveRequest,
  LeaveType,
  LiveEmployeeRow,
  PerformanceReview,
  Shift,
  Team,
  TimeEntry,
  TravelRequest,
  UserPublic,
  UserRole,
} from '../src/types/ems.ts';

export interface StoredUser {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  departmentId: string;
  teamId: string | null;
  supervisorId: string | null;
  designation: string;
  shiftId: string;
  dateOfJoining: string;
  dateOfBirth?: string;
  employmentStatus: EmploymentStatus;
  avatarUrl?: string;
  location: string;
  emergencyContact: string;
  leaveBalance: LeaveBalance;
  resetToken?: string | null;
  resetTokenExpiresAt?: number | null;
}

export interface DatabaseState {
  brand: string;
  users: StoredUser[];
  departments: Department[];
  teams: Team[];
  shifts: Shift[];
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  timeEntries: TimeEntry[];
  holidays: Holiday[];
  announcements: Announcement[];
  notifications: AppNotification[];
  performanceReviews: PerformanceReview[];
  activityLogs: ActivityLog[];
  travelRequests: TravelRequest[];
  hrCases: HrCase[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'ems-db.json');
const SECRET_FILE = path.join(DATA_DIR, '.session-secret');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  ensureDataDir();
  if (fs.existsSync(SECRET_FILE)) {
    return fs.readFileSync(SECRET_FILE, 'utf8').trim();
  }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
  return secret;
}

const SESSION_SECRET = getSessionSecret();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signAuthToken(payload: { userId: string; role: UserRole; exp: number }): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyAuthToken(token: string): { userId: string; role: UserRole; exp: number } | null {
  try {
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed.userId || !parsed.role || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function toDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return toDateStr(dt);
}

export function countLeaveDays(startDate: string, endDate: string): number {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  if (end < start) return 0;
  let count = 0;
  const cur = new Date(start);
  while (cur <= end) {
    const day = cur.getDay();
    if (day !== 0 && day !== 6) {
      count += 1;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return count > 0 ? count : 1;
}

export const ALL_LEAVE_TYPES: LeaveType[] = [
  'Annual Leave',
  'Encashment Leave',
  'Maternity Leave',
  'Optional Holidays',
  'Paternity Leave',
  'Sick Leave',
  'Emergency Leave',
  'Casual Leave',
  'Paid Leave',
];

export function getLeaveBalanceKey(leaveType: LeaveType): keyof LeaveBalance {
  const keyMap: Record<LeaveType, keyof LeaveBalance> = {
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
  return keyMap[leaveType];
}

export function normalizeLeaveBalance(raw?: Partial<LeaveBalance>): LeaveBalance {
  const paidUsed = raw?.paid?.used ?? 2;
  return {
    annual: raw?.annual ?? { total: 18, used: paidUsed },
    encashment: raw?.encashment ?? { total: 5, used: 0 },
    maternity: raw?.maternity ?? { total: 90, used: 0 },
    optionalHolidays: raw?.optionalHolidays ?? { total: 4, used: 1 },
    paternity: raw?.paternity ?? { total: 15, used: 0 },
    sick: raw?.sick ?? { total: 10, used: 1 },
    emergency: raw?.emergency ?? { total: 5, used: 0 },
    casual: raw?.casual ?? { total: 12, used: 2 },
    paid: raw?.paid ?? { total: 15, used: paidUsed },
  };
}

function buildInitialSeed(): DatabaseState {
  const today = toDateStr(new Date());
  const yesterday = addDays(today, -1);
  const defaultHash = hashPassword('Nexora@2026');

  const departments: Department[] = [
    {
      id: 'dept-eng',
      name: 'Engineering',
      code: 'ENG',
      headName: 'Robert Keller',
      description: 'Core systems architecture, platform APIs, and enterprise web engineering.',
      createdAt: '2024-01-15T09:00:00.000Z',
    },
    {
      id: 'dept-cloud',
      name: 'Cloud Operations',
      code: 'OPS',
      headName: 'Claire Vance',
      description: 'Site reliability, Kubernetes infrastructure, security compliance, and 24/7 uptime.',
      createdAt: '2024-01-15T09:00:00.000Z',
    },
    {
      id: 'dept-design',
      name: 'Product & Design',
      code: 'PRD',
      headName: 'Elena Rostova',
      description: 'Enterprise UX research, design systems, and product experience architecture.',
      createdAt: '2024-02-01T09:00:00.000Z',
    },
    {
      id: 'dept-people',
      name: 'People & Finance',
      code: 'PNF',
      headName: 'Claire Vance',
      description: 'Human capital operations, payroll administration, and corporate governance.',
      createdAt: '2024-01-15T09:00:00.000Z',
    },
  ];

  const shifts: Shift[] = [
    {
      id: 'shift-general',
      name: 'General Shift',
      startTime: '09:00',
      endTime: '18:00',
      graceMinutes: 15,
      workDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    },
    {
      id: 'shift-early',
      name: 'Early EMEA Overlap',
      startTime: '07:30',
      endTime: '16:30',
      graceMinutes: 15,
      workDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    },
    {
      id: 'shift-late',
      name: 'Americas Support Shift',
      startTime: '11:00',
      endTime: '20:00',
      graceMinutes: 15,
      workDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    },
  ];

  const teams: Team[] = [
    {
      id: 'team-core',
      name: 'Core Platform',
      departmentId: 'dept-eng',
      supervisorId: 'usr-sup-1',
      description: 'Distributed backend services, authentication, and telemetry pipelines.',
      createdAt: '2024-02-10T09:00:00.000Z',
    },
    {
      id: 'team-frontend',
      name: 'Enterprise Frontend',
      departmentId: 'dept-eng',
      supervisorId: 'usr-sup-2',
      description: 'Client applications, analytics dashboards, and enterprise UI architecture.',
      createdAt: '2024-02-10T09:00:00.000Z',
    },
    {
      id: 'team-cloud',
      name: 'Cloud Infrastructure',
      departmentId: 'dept-cloud',
      supervisorId: 'usr-sup-3',
      description: 'Multi-region cloud deployments, observability, and disaster recovery.',
      createdAt: '2024-03-01T09:00:00.000Z',
    },
    {
      id: 'team-design',
      name: 'Product Design',
      departmentId: 'dept-design',
      supervisorId: 'usr-sup-4',
      description: 'Design system governance, customer workflows, and accessibility audits.',
      createdAt: '2024-03-05T09:00:00.000Z',
    },
  ];

  const users: StoredUser[] = [
    // Managers
    {
      id: 'usr-mgr-1',
      employeeId: 'NX-MGR-001',
      name: 'Claire Vance',
      email: 'claire.vance@nexora.tech',
      phone: '+1 (415) 890-2101',
      passwordHash: defaultHash,
      role: 'manager',
      departmentId: 'dept-people',
      teamId: null,
      supervisorId: null,
      designation: 'VP of Operations',
      shiftId: 'shift-general',
      dateOfJoining: '2021-04-12',
      dateOfBirth: '1986-07-19',
      employmentStatus: 'Active',
      avatarUrl: '/src/assets/images/avatar_manager_exec_1797568513227.jpg',
      location: 'San Francisco HQ',
      emergencyContact: 'Martin Vance · +1 (415) 890-2199',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 2 },
        sick: { total: 10, used: 1 },
        paid: { total: 18, used: 4 },
        emergency: { total: 5, used: 0 },
      }),
    },
    {
      id: 'usr-mgr-2',
      employeeId: 'NX-MGR-002',
      name: 'Robert Keller',
      email: 'robert.keller@nexora.tech',
      phone: '+1 (415) 890-2102',
      passwordHash: defaultHash,
      role: 'manager',
      departmentId: 'dept-eng',
      teamId: null,
      supervisorId: null,
      designation: 'Director of Engineering',
      shiftId: 'shift-general',
      dateOfJoining: '2021-08-03',
      dateOfBirth: `1983-${addDays(today, 9).slice(5)}`,
      employmentStatus: 'Active',
      location: 'San Francisco HQ',
      emergencyContact: 'Laura Keller · +1 (415) 890-2180',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 1 },
        sick: { total: 10, used: 0 },
        paid: { total: 18, used: 5 },
        emergency: { total: 5, used: 0 },
      }),
    },
    // Supervisors
    {
      id: 'usr-sup-1',
      employeeId: 'NX-SUP-101',
      name: 'Marcus Chen',
      email: 'marcus.chen@nexora.tech',
      phone: '+1 (415) 890-3101',
      passwordHash: defaultHash,
      role: 'supervisor',
      departmentId: 'dept-eng',
      teamId: 'team-core',
      supervisorId: 'usr-mgr-2',
      designation: 'Core Platform Lead',
      shiftId: 'shift-general',
      dateOfJoining: '2022-02-14',
      dateOfBirth: `1990-${addDays(today, 12).slice(5)}`,
      employmentStatus: 'Active',
      avatarUrl: '/src/assets/images/avatar_supervisor_lead_1797568517059.jpg',
      location: 'San Francisco HQ',
      emergencyContact: 'Grace Chen · +1 (415) 890-3190',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 3 },
        sick: { total: 10, used: 1 },
        paid: { total: 15, used: 4 },
        emergency: { total: 5, used: 0 },
      }),
    },
    {
      id: 'usr-sup-2',
      employeeId: 'NX-SUP-102',
      name: 'Priya Nair',
      email: 'priya.nair@nexora.tech',
      phone: '+1 (415) 890-3102',
      passwordHash: defaultHash,
      role: 'supervisor',
      departmentId: 'dept-eng',
      teamId: 'team-frontend',
      supervisorId: 'usr-mgr-2',
      designation: 'Frontend Engineering Lead',
      shiftId: 'shift-general',
      dateOfJoining: `2022-${addDays(today, 6).slice(5)}`,
      dateOfBirth: '1991-09-22',
      employmentStatus: 'Active',
      location: 'Austin Hub',
      emergencyContact: 'Rohan Nair · +1 (512) 774-1099',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 2 },
        sick: { total: 10, used: 2 },
        paid: { total: 15, used: 3 },
        emergency: { total: 5, used: 0 },
      }),
    },
    {
      id: 'usr-sup-3',
      employeeId: 'NX-SUP-103',
      name: 'David Okafor',
      email: 'david.okafor@nexora.tech',
      phone: '+1 (415) 890-3103',
      passwordHash: defaultHash,
      role: 'supervisor',
      departmentId: 'dept-cloud',
      teamId: 'team-cloud',
      supervisorId: 'usr-mgr-1',
      designation: 'Cloud Operations Lead',
      shiftId: 'shift-early',
      dateOfJoining: '2022-09-19',
      dateOfBirth: '1989-11-04',
      employmentStatus: 'Active',
      location: 'New York Office',
      emergencyContact: 'Amara Okafor · +1 (212) 602-8841',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 1 },
        sick: { total: 10, used: 0 },
        paid: { total: 15, used: 2 },
        emergency: { total: 5, used: 1 },
      }),
    },
    {
      id: 'usr-sup-4',
      employeeId: 'NX-SUP-104',
      name: 'Elena Rostova',
      email: 'elena.rostova@nexora.tech',
      phone: '+1 (415) 890-3104',
      passwordHash: defaultHash,
      role: 'supervisor',
      departmentId: 'dept-design',
      teamId: 'team-design',
      supervisorId: 'usr-mgr-1',
      designation: 'Principal Design Lead',
      shiftId: 'shift-general',
      dateOfJoining: '2022-11-01',
      dateOfBirth: '1992-04-17',
      employmentStatus: 'Active',
      location: 'San Francisco HQ',
      emergencyContact: 'Viktor Rostov · +1 (415) 890-3177',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 2 },
        sick: { total: 10, used: 1 },
        paid: { total: 15, used: 5 },
        emergency: { total: 5, used: 0 },
      }),
    },
    // Employees
    {
      id: 'usr-emp-1',
      employeeId: 'NX-EMP-201',
      name: 'Hannah Brooks',
      email: 'hannah.brooks@nexora.tech',
      phone: '+1 (415) 890-4101',
      passwordHash: defaultHash,
      role: 'employee',
      departmentId: 'dept-eng',
      teamId: 'team-core',
      supervisorId: 'usr-sup-1',
      designation: 'Senior Software Engineer',
      shiftId: 'shift-general',
      dateOfJoining: '2023-03-06',
      dateOfBirth: `1994-${addDays(today, 4).slice(5)}`,
      employmentStatus: 'Active',
      avatarUrl: '/src/assets/images/avatar_employee_dev_1797568516627.jpg',
      location: 'San Francisco HQ',
      emergencyContact: 'Daniel Brooks · +1 (415) 890-4199',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 2 },
        sick: { total: 10, used: 1 },
        paid: { total: 15, used: 3 },
        emergency: { total: 5, used: 0 },
      }),
    },
    {
      id: 'usr-emp-2',
      employeeId: 'NX-EMP-202',
      name: 'Arjun Mehta',
      email: 'arjun.mehta@nexora.tech',
      phone: '+1 (415) 890-4102',
      passwordHash: defaultHash,
      role: 'employee',
      departmentId: 'dept-eng',
      teamId: 'team-core',
      supervisorId: 'usr-sup-1',
      designation: 'Backend Systems Engineer',
      shiftId: 'shift-general',
      dateOfJoining: '2023-06-12',
      dateOfBirth: '1995-08-29',
      employmentStatus: 'Active',
      location: 'San Francisco HQ',
      emergencyContact: 'Kavita Mehta · +1 (415) 890-4182',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 4 },
        sick: { total: 10, used: 2 },
        paid: { total: 15, used: 2 },
        emergency: { total: 5, used: 0 },
      }),
    },
    {
      id: 'usr-emp-3',
      employeeId: 'NX-EMP-203',
      name: 'Sofia Alvarez',
      email: 'sofia.alvarez@nexora.tech',
      phone: '+1 (415) 890-4103',
      passwordHash: defaultHash,
      role: 'employee',
      departmentId: 'dept-eng',
      teamId: 'team-core',
      supervisorId: 'usr-sup-1',
      designation: 'Distributed Systems Engineer',
      shiftId: 'shift-general',
      dateOfJoining: `2023-${addDays(today, 2).slice(5)}`,
      dateOfBirth: '1993-02-11',
      employmentStatus: 'Active',
      location: 'Austin Hub',
      emergencyContact: 'Carlos Alvarez · +1 (512) 443-9021',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 1 },
        sick: { total: 10, used: 0 },
        paid: { total: 15, used: 4 },
        emergency: { total: 5, used: 1 },
      }),
    },
    {
      id: 'usr-emp-4',
      employeeId: 'NX-EMP-204',
      name: "Liam O'Connor",
      email: 'liam.oconnor@nexora.tech',
      phone: '+1 (415) 890-4104',
      passwordHash: defaultHash,
      role: 'employee',
      departmentId: 'dept-eng',
      teamId: 'team-core',
      supervisorId: 'usr-sup-1',
      designation: 'QA Automation Engineer',
      shiftId: 'shift-general',
      dateOfJoining: '2024-01-22',
      dateOfBirth: '1996-10-14',
      employmentStatus: 'Active',
      location: 'San Francisco HQ',
      emergencyContact: "Claire O'Connor · +1 (415) 890-4165",
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 3 },
        sick: { total: 10, used: 1 },
        paid: { total: 15, used: 0 },
        emergency: { total: 5, used: 0 },
      }),
    },
    {
      id: 'usr-emp-5',
      employeeId: 'NX-EMP-205',
      name: 'Maya Lin',
      email: 'maya.lin@nexora.tech',
      phone: '+1 (415) 890-4105',
      passwordHash: defaultHash,
      role: 'employee',
      departmentId: 'dept-eng',
      teamId: 'team-frontend',
      supervisorId: 'usr-sup-2',
      designation: 'Staff Frontend Engineer',
      shiftId: 'shift-general',
      dateOfJoining: '2023-04-10',
      dateOfBirth: `1992-${today.slice(5)}`,
      employmentStatus: 'Active',
      location: 'Austin Hub',
      emergencyContact: 'Wei Lin · +1 (512) 892-3310',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 2 },
        sick: { total: 10, used: 0 },
        paid: { total: 15, used: 5 },
        emergency: { total: 5, used: 0 },
      }),
    },
    {
      id: 'usr-emp-6',
      employeeId: 'NX-EMP-206',
      name: 'Noah Wright',
      email: 'noah.wright@nexora.tech',
      phone: '+1 (415) 890-4106',
      passwordHash: defaultHash,
      role: 'employee',
      departmentId: 'dept-eng',
      teamId: 'team-frontend',
      supervisorId: 'usr-sup-2',
      designation: 'UI Platform Engineer',
      shiftId: 'shift-late',
      dateOfJoining: '2024-03-11',
      dateOfBirth: '1997-05-03',
      employmentStatus: 'Active',
      location: 'Remote (US-West)',
      emergencyContact: 'Hannah Wright · +1 (206) 519-0032',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 5 },
        sick: { total: 10, used: 3 },
        paid: { total: 15, used: 1 },
        emergency: { total: 5, used: 0 },
      }),
    },
    {
      id: 'usr-emp-7',
      employeeId: 'NX-EMP-207',
      name: 'Zara Patel',
      email: 'zara.patel@nexora.tech',
      phone: '+1 (415) 890-4107',
      passwordHash: defaultHash,
      role: 'employee',
      departmentId: 'dept-cloud',
      teamId: 'team-cloud',
      supervisorId: 'usr-sup-3',
      designation: 'Site Reliability Engineer',
      shiftId: 'shift-early',
      dateOfJoining: `2022-${addDays(today, 7).slice(5)}`,
      dateOfBirth: '1994-01-27',
      employmentStatus: 'Active',
      location: 'New York Office',
      emergencyContact: 'Dev Patel · +1 (212) 488-7719',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 1 },
        sick: { total: 10, used: 1 },
        paid: { total: 15, used: 2 },
        emergency: { total: 5, used: 0 },
      }),
    },
    {
      id: 'usr-emp-8',
      employeeId: 'NX-EMP-208',
      name: 'Ethan Kim',
      email: 'ethan.kim@nexora.tech',
      phone: '+1 (415) 890-4108',
      passwordHash: defaultHash,
      role: 'employee',
      departmentId: 'dept-cloud',
      teamId: 'team-cloud',
      supervisorId: 'usr-sup-3',
      designation: 'DevOps Infrastructure Engineer',
      shiftId: 'shift-early',
      dateOfJoining: '2024-02-05',
      dateOfBirth: '1995-06-19',
      employmentStatus: 'Active',
      location: 'New York Office',
      emergencyContact: 'Jisoo Kim · +1 (212) 488-7790',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 2 },
        sick: { total: 10, used: 2 },
        paid: { total: 15, used: 0 },
        emergency: { total: 5, used: 0 },
      }),
    },
    {
      id: 'usr-emp-9',
      employeeId: 'NX-EMP-209',
      name: 'Lucas Moreau',
      email: 'lucas.moreau@nexora.tech',
      phone: '+1 (415) 890-4109',
      passwordHash: defaultHash,
      role: 'employee',
      departmentId: 'dept-design',
      teamId: 'team-design',
      supervisorId: 'usr-sup-4',
      designation: 'Senior Product Designer',
      shiftId: 'shift-general',
      dateOfJoining: '2023-10-16',
      dateOfBirth: '1991-12-02',
      employmentStatus: 'Active',
      location: 'San Francisco HQ',
      emergencyContact: 'Camille Moreau · +1 (415) 890-4150',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 3 },
        sick: { total: 10, used: 0 },
        paid: { total: 15, used: 3 },
        emergency: { total: 5, used: 0 },
      }),
    },
  ];

  for (const u of users) {
    u.leaveBalance = normalizeLeaveBalance(u.leaveBalance);
  }

  const attendance: AttendanceRecord[] = [];
  const makeIso = (dateStr: string, hh: number, mm: number) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, hh, mm, 0).toISOString();
  };

  for (let offset = 14; offset >= 1; offset--) {
    const dStr = addDays(today, -offset);
    const [y, m, d] = dStr.split('-').map(Number);
    const dayOfWeek = new Date(y, m - 1, d).getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) continue;

    users.forEach((u, idx) => {
      const seedVal = (offset * 7 + idx * 3) % 23;
      if (u.id === 'usr-emp-4' && offset === 1) {
        attendance.push({
          id: `att-${u.id}-${dStr}`,
          userId: u.id,
          employeeId: u.employeeId,
          date: dStr,
          checkInTime: null,
          checkOutTime: null,
          totalHours: 0,
          status: 'on_leave',
          isLate: false,
          isEarlyOut: false,
          notes: 'Approved Paid Leave',
        });
        return;
      }
      if (seedVal === 0 && u.role === 'employee') {
        attendance.push({
          id: `att-${u.id}-${dStr}`,
          userId: u.id,
          employeeId: u.employeeId,
          date: dStr,
          checkInTime: null,
          checkOutTime: null,
          totalHours: 0,
          status: 'absent',
          isLate: false,
          isEarlyOut: false,
        });
        return;
      }

      const lateShift = u.shiftId === 'shift-late';
      const earlyShift = u.shiftId === 'shift-early';
      const baseInHour = earlyShift ? 7 : lateShift ? 11 : 9;
      const baseInMin = earlyShift ? 30 : 0;
      const isLate = seedVal === 5 || seedVal === 14;
      const inMinOffset = isLate ? 24 : (idx % 10);
      const inTotalMin = baseInHour * 60 + baseInMin + inMinOffset;
      const inH = Math.floor(inTotalMin / 60);
      const inM = inTotalMin % 60;

      const isEarlyOut = seedVal === 9;
      const workDurationHours = isEarlyOut ? 7.25 : 8.5 + ((idx + offset) % 3) * 0.25;
      const outTotalMin = Math.round(inTotalMin + workDurationHours * 60);
      const outH = Math.min(23, Math.floor(outTotalMin / 60));
      const outM = outTotalMin % 60;

      attendance.push({
        id: `att-${u.id}-${dStr}`,
        userId: u.id,
        employeeId: u.employeeId,
        date: dStr,
        checkInTime: makeIso(dStr, inH, inM),
        checkOutTime: makeIso(dStr, outH, outM),
        totalHours: Number(workDurationHours.toFixed(2)),
        status: 'checked_out',
        isLate,
        isEarlyOut,
      });
    });
  }

  const todayConfigs: Record<
    string,
    { status: AttendanceStatus; inH?: number; inM?: number; outH?: number; outM?: number; isLate?: boolean; notes?: string }
  > = {
    'usr-mgr-1': { status: 'working', inH: 8, inM: 52 },
    'usr-mgr-2': { status: 'working', inH: 9, inM: 4 },
    'usr-sup-1': { status: 'working', inH: 8, inM: 55 },
    'usr-sup-2': { status: 'working', inH: 9, inM: 8 },
    'usr-sup-3': { status: 'checked_out', inH: 7, inM: 28, outH: 16, outM: 35 },
    'usr-sup-4': { status: 'working', inH: 9, inM: 12 },
    'usr-emp-1': { status: 'not_checked_in' },
    'usr-emp-2': { status: 'working', inH: 9, inM: 22, isLate: true },
    'usr-emp-3': { status: 'working', inH: 8, inM: 58 },
    'usr-emp-4': { status: 'on_leave', notes: 'Approved Paid Leave' },
    'usr-emp-5': { status: 'working', inH: 9, inM: 3 },
    'usr-emp-6': { status: 'absent', notes: 'Unscheduled absence' },
    'usr-emp-7': { status: 'checked_out', inH: 7, inM: 32, outH: 16, outM: 42 },
    'usr-emp-8': { status: 'working', inH: 7, inM: 49, isLate: true },
    'usr-emp-9': { status: 'working', inH: 9, inM: 6 },
  };

  for (const u of users) {
    const cfg = todayConfigs[u.id];
    if (!cfg || cfg.status === 'not_checked_in') continue;
    if (cfg.status === 'on_leave' || cfg.status === 'absent') {
      attendance.push({
        id: `att-${u.id}-${today}`,
        userId: u.id,
        employeeId: u.employeeId,
        date: today,
        checkInTime: null,
        checkOutTime: null,
        totalHours: 0,
        status: cfg.status,
        isLate: false,
        isEarlyOut: false,
        notes: cfg.notes,
      });
    } else if (cfg.status === 'working' && cfg.inH !== undefined && cfg.inM !== undefined) {
      attendance.push({
        id: `att-${u.id}-${today}`,
        userId: u.id,
        employeeId: u.employeeId,
        date: today,
        checkInTime: makeIso(today, cfg.inH, cfg.inM),
        checkOutTime: null,
        totalHours: 0,
        status: 'working',
        isLate: Boolean(cfg.isLate),
        isEarlyOut: false,
      });
    } else if (
      cfg.status === 'checked_out' &&
      cfg.inH !== undefined &&
      cfg.inM !== undefined &&
      cfg.outH !== undefined &&
      cfg.outM !== undefined
    ) {
      const checkInIso = makeIso(today, cfg.inH, cfg.inM);
      const checkOutIso = makeIso(today, cfg.outH, cfg.outM);
      const hrs = Number(
        ((new Date(checkOutIso).getTime() - new Date(checkInIso).getTime()) / 3600000).toFixed(2)
      );
      attendance.push({
        id: `att-${u.id}-${today}`,
        userId: u.id,
        employeeId: u.employeeId,
        date: today,
        checkInTime: checkInIso,
        checkOutTime: checkOutIso,
        totalHours: hrs,
        status: 'checked_out',
        isLate: Boolean(cfg.isLate),
        isEarlyOut: false,
      });
    }
  }

  const leaveRequests: LeaveRequest[] = [
    {
      id: 'lv-1001',
      userId: 'usr-emp-4',
      employeeId: 'NX-EMP-204',
      employeeName: "Liam O'Connor",
      departmentId: 'dept-eng',
      teamId: 'team-core',
      supervisorId: 'usr-sup-1',
      leaveType: 'Paid Leave',
      startDate: yesterday,
      endDate: addDays(today, 1),
      days: 3,
      reason: 'Scheduled family travel out of state.',
      status: 'Approved',
      requestDate: addDays(today, -6),
      reviewedBy: 'usr-sup-1',
      reviewedByName: 'Marcus Chen',
      reviewedAt: addDays(today, -5) + 'T14:20:00.000Z',
      reviewComment: 'Approved. Sprint coverage assigned to Arjun.',
    },
    {
      id: 'lv-1002',
      userId: 'usr-emp-2',
      employeeId: 'NX-EMP-202',
      employeeName: 'Arjun Mehta',
      departmentId: 'dept-eng',
      teamId: 'team-core',
      supervisorId: 'usr-sup-1',
      leaveType: 'Casual Leave',
      startDate: addDays(today, 4),
      endDate: addDays(today, 5),
      days: 2,
      reason: 'Personal appointment and home relocation errands.',
      status: 'Pending',
      requestDate: yesterday,
      reviewedBy: null,
      reviewedByName: null,
      reviewedAt: null,
    },
    {
      id: 'lv-1003',
      userId: 'usr-emp-3',
      employeeId: 'NX-EMP-203',
      employeeName: 'Sofia Alvarez',
      departmentId: 'dept-eng',
      teamId: 'team-core',
      supervisorId: 'usr-sup-1',
      leaveType: 'Sick Leave',
      startDate: addDays(today, 2),
      endDate: addDays(today, 2),
      days: 1,
      reason: 'Dental surgery follow-up consultation.',
      status: 'Pending',
      requestDate: today,
      reviewedBy: null,
      reviewedByName: null,
      reviewedAt: null,
    },
    {
      id: 'lv-1004',
      userId: 'usr-emp-5',
      employeeId: 'NX-EMP-205',
      employeeName: 'Maya Lin',
      departmentId: 'dept-eng',
      teamId: 'team-frontend',
      supervisorId: 'usr-sup-2',
      leaveType: 'Paid Leave',
      startDate: addDays(today, 7),
      endDate: addDays(today, 9),
      days: 3,
      reason: 'Annual winter holiday trip.',
      status: 'Pending',
      requestDate: today,
      reviewedBy: null,
      reviewedByName: null,
      reviewedAt: null,
    },
    {
      id: 'lv-1005',
      userId: 'usr-emp-1',
      employeeId: 'NX-EMP-201',
      employeeName: 'Hannah Brooks',
      departmentId: 'dept-eng',
      teamId: 'team-core',
      supervisorId: 'usr-sup-1',
      leaveType: 'Casual Leave',
      startDate: addDays(today, -12),
      endDate: addDays(today, -11),
      days: 2,
      reason: 'Attending sister graduation ceremony.',
      status: 'Approved',
      requestDate: addDays(today, -18),
      reviewedBy: 'usr-sup-1',
      reviewedByName: 'Marcus Chen',
      reviewedAt: addDays(today, -16) + 'T11:05:00.000Z',
      reviewComment: 'Approved, enjoy the ceremony.',
    },
    {
      id: 'lv-1006',
      userId: 'usr-emp-1',
      employeeId: 'NX-EMP-201',
      employeeName: 'Hannah Brooks',
      departmentId: 'dept-eng',
      teamId: 'team-core',
      supervisorId: 'usr-sup-1',
      leaveType: 'Paid Leave',
      startDate: addDays(today, 10),
      endDate: addDays(today, 11),
      duration: 'Full Day',
      days: 2,
      teamEmail: 'core-platform@nexora.tech',
      reason: 'Year-end family gathering.',
      status: 'Approved',
      requestDate: addDays(today, -4),
      reviewedBy: 'usr-sup-1',
      reviewedByName: 'Marcus Chen',
      reviewedAt: addDays(today, -3) + 'T10:15:00.000Z',
      reviewComment: 'Scheduled and approved.',
    },
    {
      id: 'lv-1007',
      userId: 'usr-emp-7',
      employeeId: 'NX-EMP-207',
      employeeName: 'Zara Patel',
      departmentId: 'dept-cloud',
      teamId: 'team-cloud',
      supervisorId: 'usr-sup-3',
      leaveType: 'Emergency Leave',
      startDate: addDays(today, -8),
      endDate: addDays(today, -8),
      duration: 'Full Day',
      days: 1,
      teamEmail: 'cloud-ops@nexora.tech',
      reason: 'Urgent utility repair at residence.',
      status: 'Rejected',
      requestDate: addDays(today, -9),
      reviewedBy: 'usr-sup-3',
      reviewedByName: 'David Okafor',
      reviewedAt: addDays(today, -9) + 'T16:40:00.000Z',
      reviewComment: 'Critical production cutover window; converted to flex half-day.',
    },
  ];

  const timeEntries: TimeEntry[] = [
    {
      id: 'tm-101',
      userId: 'usr-emp-1',
      employeeId: 'NX-EMP-201',
      date: yesterday,
      project: 'Nexora Identity Gateway',
      task: 'Implement OAuth token rotation & unit tests',
      category: 'Development',
      startTime: makeIso(yesterday, 9, 15),
      endTime: makeIso(yesterday, 13, 0),
      durationMinutes: 225,
      status: 'completed',
    },
    {
      id: 'tm-102',
      userId: 'usr-emp-1',
      employeeId: 'NX-EMP-201',
      date: yesterday,
      project: 'Core Platform v4.2',
      task: 'Architecture review & telemetry latency profiling',
      category: 'Meetings',
      startTime: makeIso(yesterday, 14, 0),
      endTime: makeIso(yesterday, 17, 30),
      durationMinutes: 210,
      status: 'completed',
    },
    {
      id: 'tm-103',
      userId: 'usr-sup-1',
      employeeId: 'NX-SUP-101',
      date: yesterday,
      project: 'Core Platform Leadership',
      task: 'Sprint planning, PR reviews & team capacity allocation',
      category: 'Operations',
      startTime: makeIso(yesterday, 9, 30),
      endTime: makeIso(yesterday, 16, 45),
      durationMinutes: 435,
      status: 'completed',
    },
    {
      id: 'tm-104',
      userId: 'usr-emp-2',
      employeeId: 'NX-EMP-202',
      date: today,
      project: 'Billing Ledger API',
      task: 'Optimize batch invoice settlement worker',
      category: 'Development',
      startTime: makeIso(today, 9, 30),
      endTime: null,
      durationMinutes: 0,
      status: 'running',
    },
  ];

  const holidays: Holiday[] = [
    {
      id: 'hol-1',
      name: 'Christmas Day',
      date: `${new Date().getFullYear()}-12-25`,
      type: 'Public Holiday',
      description: 'Company-wide year-end public holiday.',
    },
    {
      id: 'hol-2',
      name: 'New Year’s Day',
      date: `${new Date().getFullYear() + 1}-01-01`,
      type: 'Public Holiday',
      description: 'All Nexora Technologies offices closed.',
    },
    {
      id: 'hol-3',
      name: 'Nexora Founders Day',
      date: `${new Date().getFullYear() + 1}-02-14`,
      type: 'Company Holiday',
      description: 'Annual company anniversary and recharge day.',
    },
    {
      id: 'hol-4',
      name: 'Presidents’ Day',
      date: `${new Date().getFullYear() + 1}-02-15`,
      type: 'Public Holiday',
      description: 'US offices observed public holiday.',
    },
    {
      id: 'hol-5',
      name: 'Spring Engineering Recharge',
      date: `${new Date().getFullYear() + 1}-03-26`,
      type: 'Optional Holiday',
      description: 'Floating wellness day available across teams.',
    },
  ];

  const announcements: Announcement[] = [
    {
      id: 'ann-1',
      title: 'Q4 Attendance & Year-End Leave Carryover Policy',
      content:
        'Up to 5 unused Paid Leave days will automatically carry over into Q1. Please submit any remaining December leave requests to your team supervisor by Friday.',
      category: 'Policy',
      authorName: 'Claire Vance',
      authorRole: 'manager',
      createdAt: addDays(today, -2) + 'T10:15:00.000Z',
      pinned: true,
    },
    {
      id: 'ann-2',
      title: 'Core Platform v4.2 Release Freeze Window',
      content:
        'Core Platform and Cloud Infrastructure teams are observing a production change freeze next Tuesday between 14:00 and 18:00 PST.',
      category: 'General',
      authorName: 'Robert Keller',
      authorRole: 'manager',
      createdAt: yesterday + 'T15:30:00.000Z',
      pinned: false,
    },
    {
      id: 'ann-3',
      title: 'Annual Security & Compliance Refresher Open',
      content:
        'All Nexora Technologies personnel should complete the 20-minute annual workstation security attestation before month-end.',
      category: 'HR Update',
      authorName: 'Claire Vance',
      authorRole: 'manager',
      createdAt: addDays(today, -5) + 'T09:00:00.000Z',
      pinned: false,
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'not-1',
      userId: 'usr-emp-1',
      title: 'Leave Request Approved',
      message: 'Marcus Chen approved your 2-day Paid Leave request.',
      type: 'leave',
      read: false,
      createdAt: addDays(today, -1) + 'T11:05:00.000Z',
    },
    {
      id: 'not-2',
      userId: 'usr-emp-1',
      title: 'Shift Reminder',
      message: 'Your General Corporate Shift begins at 09:00. Remember to check in upon starting work.',
      type: 'attendance',
      read: false,
      createdAt: today + 'T08:45:00.000Z',
    },
    {
      id: 'not-3',
      userId: 'usr-sup-1',
      title: '2 Pending Leave Requests',
      message: 'Arjun Mehta and Sofia Alvarez submitted leave requests awaiting your review.',
      type: 'leave',
      read: false,
      createdAt: today + 'T09:10:00.000Z',
    },
    {
      id: 'not-4',
      userId: 'usr-mgr-1',
      title: 'Daily Attendance Summary Ready',
      message: '12 of 15 personnel have logged activity or approved leave status today.',
      type: 'system',
      read: false,
      createdAt: today + 'T09:30:00.000Z',
    },
  ];

  const performanceReviews: PerformanceReview[] = [
    {
      id: 'perf-1',
      userId: 'usr-emp-1',
      reviewerId: 'usr-sup-1',
      reviewerName: 'Marcus Chen',
      period: 'Q4 2026',
      rating: 4.8,
      attendanceScore: 98,
      goalsCompleted: 9,
      goalsTotal: 10,
      summary: 'Led zero-downtime auth token migration and mentored two junior engineers.',
      updatedAt: addDays(today, -3) + 'T16:00:00.000Z',
    },
    {
      id: 'perf-2',
      userId: 'usr-emp-2',
      reviewerId: 'usr-sup-1',
      reviewerName: 'Marcus Chen',
      period: 'Q4 2026',
      rating: 4.4,
      attendanceScore: 92,
      goalsCompleted: 8,
      goalsTotal: 10,
      summary: 'Strong API throughput improvements; occasional morning check-in delays noted.',
      updatedAt: addDays(today, -3) + 'T16:15:00.000Z',
    },
    {
      id: 'perf-3',
      userId: 'usr-emp-5',
      reviewerId: 'usr-sup-2',
      reviewerName: 'Priya Nair',
      period: 'Q4 2026',
      rating: 4.9,
      attendanceScore: 99,
      goalsCompleted: 10,
      goalsTotal: 10,
      summary: 'Delivered the unified design system and cut bundle size by 28%.',
      updatedAt: addDays(today, -4) + 'T14:00:00.000Z',
    },
    {
      id: 'perf-4',
      userId: 'usr-emp-7',
      reviewerId: 'usr-sup-3',
      reviewerName: 'David Okafor',
      period: 'Q4 2026',
      rating: 4.6,
      attendanceScore: 96,
      goalsCompleted: 9,
      goalsTotal: 10,
      summary: 'Maintained 99.98% cluster SLA during peak traffic load tests.',
      updatedAt: addDays(today, -5) + 'T12:00:00.000Z',
    },
  ];

  const activityLogs: ActivityLog[] = [
    {
      id: 'act-1',
      actorId: 'usr-sup-1',
      actorName: 'Marcus Chen',
      actorRole: 'supervisor',
      action: 'Approved Leave Request',
      target: "Liam O'Connor · Paid Leave (3 days)",
      timestamp: addDays(today, -5) + 'T14:20:00.000Z',
    },
    {
      id: 'act-2',
      actorId: 'usr-mgr-1',
      actorName: 'Claire Vance',
      actorRole: 'manager',
      action: 'Published Company Announcement',
      target: 'Q4 Attendance & Year-End Leave Carryover Policy',
      timestamp: addDays(today, -2) + 'T10:15:00.000Z',
    },
    {
      id: 'act-3',
      actorId: 'usr-emp-3',
      actorName: 'Sofia Alvarez',
      actorRole: 'employee',
      action: 'Submitted Leave Request',
      target: 'Sick Leave (1 day)',
      timestamp: today + 'T08:40:00.000Z',
    },
  ];

  const travelRequests: TravelRequest[] = [
    {
      id: 'trv-1',
      userId: 'usr-emp-1',
      employeeId: 'NX-EMP-201',
      employeeName: 'Hannah Brooks',
      destination: 'Austin Technology Hub',
      purpose: 'Q4 Platform Reliability Architecture Summit',
      startDate: addDays(today, 12),
      endDate: addDays(today, 14),
      estimatedBudget: 1250,
      status: 'Approved',
      createdAt: addDays(today, -3) + 'T09:30:00.000Z',
    },
    {
      id: 'trv-2',
      userId: 'usr-sup-1',
      employeeId: 'NX-SUP-101',
      employeeName: 'Marcus Chen',
      destination: 'New York Client Center',
      purpose: 'Enterprise API Migration Workshop',
      startDate: addDays(today, 19),
      endDate: addDays(today, 21),
      estimatedBudget: 1850,
      status: 'Pending',
      createdAt: addDays(today, -1) + 'T14:00:00.000Z',
    },
  ];

  const hrCases: HrCase[] = [
    {
      id: 'cas-1',
      userId: 'usr-emp-1',
      employeeId: 'NX-EMP-201',
      employeeName: 'Hannah Brooks',
      subject: 'Update emergency contact directory listing',
      category: 'Payroll & Benefits',
      priority: 'Normal',
      description: 'Requested secondary phone number verification in HR portal.',
      status: 'Resolved',
      createdAt: addDays(today, -7) + 'T11:20:00.000Z',
    },
    {
      id: 'cas-2',
      userId: 'usr-emp-2',
      employeeId: 'NX-EMP-202',
      employeeName: "Liam O'Connor",
      subject: 'Remote VPN certificate renewal',
      category: 'IT & Access',
      priority: 'High',
      description: 'Need updated staging environment VPN credentials for Q4 release.',
      status: 'In Progress',
      createdAt: addDays(today, -1) + 'T15:10:00.000Z',
    },
  ];

  return {
    brand: 'Nexora Technologies',
    users,
    departments,
    teams,
    shifts,
    attendance,
    leaveRequests,
    timeEntries,
    holidays,
    announcements,
    notifications,
    performanceReviews,
    activityLogs,
    travelRequests,
    hrCases,
  };
}

class EmsStore {
  private state: DatabaseState;
  private listeners: Set<(event: { type: string; ts: number }) => void> = new Set();

  constructor() {
    ensureDataDir();
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed.brand !== 'Nexora Technologies' || !Array.isArray(parsed.timeEntries)) {
          this.state = buildInitialSeed();
          this.save();
        } else {
          const seed = buildInitialSeed();
          const seedUserDobMap = new Map(seed.users.map((u) => [u.id, u.dateOfBirth]));
          let patched = false;
          const usersNormalized = parsed.users.map((u) => {
            let nextUser = u;
            if (!nextUser.dateOfBirth && seedUserDobMap.get(u.id)) {
              patched = true;
              nextUser = { ...nextUser, dateOfBirth: seedUserDobMap.get(u.id) };
            }
            if (!nextUser.leaveBalance?.annual || !nextUser.leaveBalance?.encashment) {
              patched = true;
              nextUser = { ...nextUser, leaveBalance: normalizeLeaveBalance(nextUser.leaveBalance) };
            }
            return nextUser;
          });
          this.state = {
            ...parsed,
            users: usersNormalized,
            travelRequests: Array.isArray(parsed.travelRequests)
              ? parsed.travelRequests
              : seed.travelRequests,
            hrCases: Array.isArray(parsed.hrCases) ? parsed.hrCases : seed.hrCases,
          };
          if (patched) this.save();
        }
      } catch {
        this.state = buildInitialSeed();
        this.save();
      }
    } else {
      this.state = buildInitialSeed();
      this.save();
    }
  }

  private save() {
    ensureDataDir();
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  }

  public subscribe(listener: (event: { type: string; ts: number }) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(type: string) {
    const payload = { type, ts: Date.now() };
    for (const listener of this.listeners) {
      listener(payload);
    }
  }

  public getState(): DatabaseState {
    return this.state;
  }

  public toPublicUser(u: StoredUser): UserPublic {
    const dept = this.state.departments.find((d) => d.id === u.departmentId);
    const team = u.teamId ? this.state.teams.find((t) => t.id === u.teamId) : null;
    const sup = u.supervisorId ? this.state.users.find((s) => s.id === u.supervisorId) : null;
    const shift = this.state.shifts.find((s) => s.id === u.shiftId);

    return {
      id: u.id,
      employeeId: u.employeeId,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      departmentId: u.departmentId,
      departmentName: dept?.name ?? 'Unassigned',
      teamId: u.teamId,
      teamName: team?.name ?? null,
      supervisorId: u.supervisorId,
      supervisorName: sup?.name ?? null,
      designation: u.designation,
      shiftId: u.shiftId,
      shiftName: shift ? `${shift.name} (${shift.startTime}–${shift.endTime})` : 'Standard Shift',
      dateOfJoining: u.dateOfJoining,
      dateOfBirth: u.dateOfBirth,
      employmentStatus: u.employmentStatus,
      avatarUrl: u.avatarUrl,
      location: u.location,
      emergencyContact: u.emergencyContact,
      leaveBalance: u.leaveBalance,
    };
  }

  public findUserById(id: string): StoredUser | undefined {
    return this.state.users.find((u) => u.id === id);
  }

  public findUserByIdentifier(identifier: string): StoredUser | undefined {
    const normalized = identifier.trim().toLowerCase();
    return this.state.users.find(
      (u) => u.email.toLowerCase() === normalized || u.employeeId.toLowerCase() === normalized
    );
  }

  public registerEmployee(input: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    departmentId?: string;
    designation?: string;
  }): { ok: true; user: StoredUser } | { ok: false; error: string } {
    const emailNormalized = input.email.trim().toLowerCase();
    if (!input.name.trim() || !emailNormalized || input.password.length < 8) {
      return { ok: false, error: 'Name, valid email, and password (min 8 chars) are required.' };
    }
    if (this.state.users.some((u) => u.email.toLowerCase() === emailNormalized)) {
      return { ok: false, error: 'An account with this email already exists.' };
    }
    const deptId = input.departmentId || this.state.departments[0]?.id || 'dept-eng';
    const matchingTeam = this.state.teams.find((t) => t.departmentId === deptId) || this.state.teams[0];
    const nextNum = 200 + this.state.users.length + 1;
    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      employeeId: `NX-EMP-${nextNum}`,
      name: input.name.trim(),
      email: emailNormalized,
      phone: input.phone?.trim() || '+1 (415) 890-4900',
      passwordHash: hashPassword(input.password),
      role: 'employee',
      departmentId: deptId,
      teamId: matchingTeam?.id ?? null,
      supervisorId: matchingTeam?.supervisorId ?? null,
      designation: input.designation?.trim() || 'Software Engineer',
      shiftId: this.state.shifts[0]?.id || 'shift-general',
      dateOfJoining: toDateStr(new Date()),
      employmentStatus: 'Active',
      location: 'San Francisco HQ',
      emergencyContact: 'Pending HR update',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 0 },
        sick: { total: 10, used: 0 },
        paid: { total: 15, used: 0 },
        emergency: { total: 5, used: 0 },
      }),
    };
    this.state.users.push(newUser);
    this.addNotification(
      newUser.id,
      'Welcome to Nexora Technologies',
      `Your Employee account (${newUser.employeeId}) has been created.`,
      'system'
    );
    this.addActivity(newUser, 'Registered Employee Account', `${newUser.name} (${newUser.employeeId})`);
    this.save();
    this.emit('directory');
    return { ok: true, user: newUser };
  }

  public addNotification(
    userId: string,
    title: string,
    message: string,
    type: AppNotification['type']
  ) {
    this.state.notifications.unshift({
      id: `not-${crypto.randomUUID().slice(0, 8)}`,
      userId,
      title,
      message,
      type,
      read: false,
      createdAt: new Date().toISOString(),
    });
    if (this.state.notifications.length > 300) {
      this.state.notifications = this.state.notifications.slice(0, 300);
    }
  }

  public addActivity(actor: StoredUser, action: string, target: string) {
    this.state.activityLogs.unshift({
      id: `act-${crypto.randomUUID().slice(0, 8)}`,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      action,
      target,
      timestamp: new Date().toISOString(),
    });
    if (this.state.activityLogs.length > 250) {
      this.state.activityLogs = this.state.activityLogs.slice(0, 250);
    }
  }

  public buildLiveEmployeeRow(u: StoredUser): LiveEmployeeRow {
    const today = toDateStr(new Date());
    const yesterday = addDays(today, -1);
    const monthPrefix = today.slice(0, 7);

    const todayRec =
      this.state.attendance.find((a) => a.userId === u.id && a.date === today) || null;
    const yesterdayRec =
      this.state.attendance.find((a) => a.userId === u.id && a.date === yesterday) || null;

    const approvedLeaveToday = this.state.leaveRequests.find(
      (l) =>
        l.userId === u.id &&
        l.status === 'Approved' &&
        l.startDate <= today &&
        l.endDate >= today
    );

    let currentStatus: AttendanceStatus = 'not_checked_in';
    if (approvedLeaveToday) {
      currentStatus = 'on_leave';
    } else if (todayRec) {
      currentStatus = todayRec.status;
    }

    let todayHours = todayRec?.totalHours ?? 0;
    if (currentStatus === 'working' && todayRec?.checkInTime) {
      const elapsed = (Date.now() - new Date(todayRec.checkInTime).getTime()) / 3600000;
      todayHours = Number(Math.max(0, elapsed).toFixed(2));
    }

    const monthlyRecords = this.state.attendance.filter(
      (a) => a.userId === u.id && a.date.startsWith(monthPrefix)
    );
    const monthlyPresentDays = monthlyRecords.filter(
      (a) => a.status === 'working' || a.status === 'checked_out'
    ).length;
    const monthlyTotalHours = Number(
      (
        monthlyRecords.reduce((acc, r) => acc + r.totalHours, 0) +
        (currentStatus === 'working' ? todayHours : 0)
      ).toFixed(2)
    );

    const statusLabels: Record<AttendanceStatus, string> = {
      working: 'Available · Working',
      checked_out: 'Offline · Checked Out',
      on_leave: 'Unavailable · On Leave',
      absent: 'Unavailable · Absent',
      not_checked_in: 'Pending · Not Checked In',
    };

    return {
      user: this.toPublicUser(u),
      todayAttendance: todayRec
        ? { ...todayRec, status: currentStatus }
        : approvedLeaveToday
        ? {
            id: `att-${u.id}-${today}`,
            userId: u.id,
            employeeId: u.employeeId,
            date: today,
            checkInTime: null,
            checkOutTime: null,
            totalHours: 0,
            status: 'on_leave',
            isLate: false,
            isEarlyOut: false,
            notes: approvedLeaveToday.leaveType,
          }
        : null,
      yesterdayHours: yesterdayRec?.totalHours ?? 0,
      todayHours,
      monthlyPresentDays,
      monthlyTotalHours,
      currentStatus,
      availabilityLabel: statusLabels[currentStatus],
    };
  }

  public checkIn(user: StoredUser): { ok: true; record: AttendanceRecord } | { ok: false; error: string } {
    const today = toDateStr(new Date());
    const existing = this.state.attendance.find((a) => a.userId === user.id && a.date === today);
    const onApprovedLeave = this.state.leaveRequests.find(
      (l) => l.userId === user.id && l.status === 'Approved' && l.startDate <= today && l.endDate >= today
    );

    if (onApprovedLeave) {
      return { ok: false, error: 'You are scheduled on approved leave today.' };
    }
    if (existing && (existing.status === 'working' || existing.status === 'checked_out')) {
      return { ok: false, error: 'You have already checked in for today.' };
    }

    const now = new Date();
    const shift = this.state.shifts.find((s) => s.id === user.shiftId);
    let isLate = false;
    if (shift) {
      const [sh, sm] = shift.startTime.split(':').map(Number);
      const shiftMinutes = sh * 60 + sm + shift.graceMinutes;
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      isLate = nowMinutes > shiftMinutes;
    }

    const record: AttendanceRecord = {
      id: existing?.id ?? `att-${user.id}-${today}`,
      userId: user.id,
      employeeId: user.employeeId,
      date: today,
      checkInTime: now.toISOString(),
      checkOutTime: null,
      totalHours: 0,
      status: 'working',
      isLate,
      isEarlyOut: false,
    };

    if (existing) {
      const idx = this.state.attendance.findIndex((a) => a.id === existing.id);
      this.state.attendance[idx] = record;
    } else {
      this.state.attendance.unshift(record);
    }

    this.addActivity(user, 'Checked In', `${user.name} (${today})`);
    if (user.supervisorId) {
      this.addNotification(
        user.supervisorId,
        'Team Check-In',
        `${user.name} checked in at ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`,
        'attendance'
      );
    }

    this.save();
    this.emit('attendance');
    return { ok: true, record };
  }

  public checkOut(user: StoredUser): { ok: true; record: AttendanceRecord } | { ok: false; error: string } {
    const today = toDateStr(new Date());
    const idx = this.state.attendance.findIndex((a) => a.userId === user.id && a.date === today);
    if (idx === -1) {
      return { ok: false, error: 'You must check in before checking out.' };
    }
    const existing = this.state.attendance[idx];
    if (existing.status !== 'working' || !existing.checkInTime) {
      return {
        ok: false,
        error:
          existing.status === 'checked_out'
            ? 'You have already checked out for today.'
            : 'No active check-in session found for today.',
      };
    }

    const now = new Date();
    const diffHours = Math.max(
      0.01,
      (now.getTime() - new Date(existing.checkInTime).getTime()) / 3600000
    );

    const shift = this.state.shifts.find((s) => s.id === user.shiftId);
    let isEarlyOut = false;
    if (shift) {
      const [eh, em] = shift.endTime.split(':').map(Number);
      const shiftEndMin = eh * 60 + em;
      const nowMin = now.getHours() * 60 + now.getMinutes();
      isEarlyOut = nowMin < shiftEndMin - 15;
    }

    const updated: AttendanceRecord = {
      ...existing,
      checkOutTime: now.toISOString(),
      totalHours: Number(diffHours.toFixed(2)),
      status: 'checked_out',
      isEarlyOut,
    };

    this.state.attendance[idx] = updated;
    this.addActivity(user, 'Checked Out', `${user.name} · ${updated.totalHours.toFixed(2)} hrs`);
    this.save();
    this.emit('attendance');
    return { ok: true, record: updated };
  }

  public applyLeave(
    user: StoredUser,
    input: {
      leaveType: LeaveType;
      startDate: string;
      endDate: string;
      duration?: LeaveDuration;
      teamEmail?: string;
      reason: string;
    }
  ): { ok: true; request: LeaveRequest } | { ok: false; error: string } {
    if (!input.startDate || !input.endDate || !input.reason.trim()) {
      return { ok: false, error: 'All required leave fields must be filled out.' };
    }
    if (input.endDate < input.startDate) {
      return { ok: false, error: 'To Date cannot be earlier than From Date.' };
    }
    const duration: LeaveDuration = input.duration === 'Half Day' ? 'Half Day' : 'Full Day';
    const workingDays = countLeaveDays(input.startDate, input.endDate);
    const days =
      duration === 'Half Day'
        ? input.startDate === input.endDate
          ? 0.5
          : Math.max(0.5, workingDays - 0.5)
        : workingDays;

    user.leaveBalance = normalizeLeaveBalance(user.leaveBalance);
    const balKey = getLeaveBalanceKey(input.leaveType);
    const remaining = user.leaveBalance[balKey].total - user.leaveBalance[balKey].used;
    if (days > remaining) {
      return {
        ok: false,
        error: `Insufficient ${input.leaveType} balance (${remaining} day(s) available, ${days} requested).`,
      };
    }

    const overlap = this.state.leaveRequests.find(
      (l) =>
        l.userId === user.id &&
        l.status !== 'Rejected' &&
        l.status !== 'Cancelled' &&
        !(input.endDate < l.startDate || input.startDate > l.endDate)
    );
    if (overlap) {
      return {
        ok: false,
        error: `Overlaps with existing ${overlap.status.toLowerCase()} leave (${overlap.startDate} to ${overlap.endDate}).`,
      };
    }

    const request: LeaveRequest = {
      id: `lv-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      employeeId: user.employeeId,
      employeeName: user.name,
      departmentId: user.departmentId,
      teamId: user.teamId,
      supervisorId: user.supervisorId,
      leaveType: input.leaveType,
      startDate: input.startDate,
      endDate: input.endDate,
      duration,
      days,
      teamEmail: input.teamEmail?.trim() || undefined,
      reason: input.reason.trim(),
      status: 'Pending',
      requestDate: toDateStr(new Date()),
      reviewedBy: null,
      reviewedByName: null,
      reviewedAt: null,
    };

    this.state.leaveRequests.unshift(request);
    this.addActivity(user, 'Applied for Leave', `${input.leaveType} (${days} day${days === 1 ? '' : 's'})`);

    if (user.supervisorId) {
      this.addNotification(
        user.supervisorId,
        'New Leave Request',
        `${user.name} requested ${days} day(s) of ${input.leaveType} (${input.startDate} to ${input.endDate}).`,
        'leave'
      );
    }

    this.save();
    this.emit('leave');
    return { ok: true, request };
  }

  public cancelLeave(
    user: StoredUser,
    leaveId: string
  ): { ok: true; request: LeaveRequest } | { ok: false; error: string } {
    const idx = this.state.leaveRequests.findIndex((l) => l.id === leaveId && l.userId === user.id);
    if (idx === -1) {
      return { ok: false, error: 'Leave request not found.' };
    }
    const req = this.state.leaveRequests[idx];
    if (req.status === 'Rejected' || req.status === 'Cancelled') {
      return { ok: false, error: `Leave request is already ${req.status.toLowerCase()}.` };
    }
    const today = toDateStr(new Date());
    if (req.status === 'Approved' && req.endDate < today) {
      return { ok: false, error: 'Completed past leave requests cannot be cancelled.' };
    }
    if (req.status === 'Approved') {
      user.leaveBalance = normalizeLeaveBalance(user.leaveBalance);
      const balKey = getLeaveBalanceKey(req.leaveType);
      user.leaveBalance[balKey].used = Math.max(0, user.leaveBalance[balKey].used - req.days);
    }
    const updated: LeaveRequest = {
      ...req,
      status: 'Cancelled',
    };
    this.state.leaveRequests[idx] = updated;
    this.addActivity(user, 'Cancelled Leave Request', `${req.leaveType} (${req.startDate})`);
    this.save();
    this.emit('leave');
    return { ok: true, request: updated };
  }

  public reviewLeave(
    reviewer: StoredUser,
    leaveId: string,
    decision: 'Approved' | 'Rejected',
    comment?: string
  ): { ok: true; request: LeaveRequest } | { ok: false; error: string } {
    const idx = this.state.leaveRequests.findIndex((l) => l.id === leaveId);
    if (idx === -1) {
      return { ok: false, error: 'Leave request not found.' };
    }
    const req = this.state.leaveRequests[idx];
    if (req.status !== 'Pending') {
      return { ok: false, error: `Leave request has already been ${req.status.toLowerCase()}.` };
    }

    if (reviewer.role === 'supervisor') {
      const targetUser = this.findUserById(req.userId);
      const reviewerTeams = this.state.teams
        .filter((t) => t.supervisorId === reviewer.id)
        .map((t) => t.id);
      const isDirectReport =
        req.supervisorId === reviewer.id ||
        targetUser?.supervisorId === reviewer.id ||
        (req.teamId && reviewerTeams.includes(req.teamId));
      if (!isDirectReport) {
        return { ok: false, error: 'You can only review leave requests for your assigned team.' };
      }
    }

    const updated: LeaveRequest = {
      ...req,
      status: decision,
      reviewedBy: reviewer.id,
      reviewedByName: reviewer.name,
      reviewedAt: new Date().toISOString(),
      reviewComment: comment?.trim() || undefined,
    };
    this.state.leaveRequests[idx] = updated;

    const employee = this.findUserById(req.userId);
    if (employee) {
      if (decision === 'Approved') {
        employee.leaveBalance = normalizeLeaveBalance(employee.leaveBalance);
        const balKey = getLeaveBalanceKey(req.leaveType);
        employee.leaveBalance[balKey].used += req.days;

        const today = toDateStr(new Date());
        if (req.startDate <= today && req.endDate >= today) {
          const attIdx = this.state.attendance.findIndex(
            (a) => a.userId === employee.id && a.date === today
          );
          const leaveAtt: AttendanceRecord = {
            id: attIdx >= 0 ? this.state.attendance[attIdx].id : `att-${employee.id}-${today}`,
            userId: employee.id,
            employeeId: employee.employeeId,
            date: today,
            checkInTime: null,
            checkOutTime: null,
            totalHours: 0,
            status: 'on_leave',
            isLate: false,
            isEarlyOut: false,
            notes: `Approved ${req.leaveType}`,
          };
          if (attIdx >= 0) {
            this.state.attendance[attIdx] = leaveAtt;
          } else {
            this.state.attendance.unshift(leaveAtt);
          }
        }
      }

      this.addNotification(
        employee.id,
        `Leave Request ${decision}`,
        `${reviewer.name} ${decision.toLowerCase()} your ${req.leaveType} (${req.startDate} to ${req.endDate}).${comment ? ` Note: ${comment}` : ''}`,
        'leave'
      );
    }

    this.addActivity(
      reviewer,
      `${decision} Leave Request`,
      `${req.employeeName} · ${req.leaveType} (${req.days}d)`
    );

    this.save();
    this.emit('leave');
    return { ok: true, request: updated };
  }

  // Supervisor-only Leave Upload (supports single or batch entries for team members)
  public uploadTeamLeaves(
    supervisor: StoredUser,
    entries: Array<{
      employeeIdentifier: string;
      leaveType: LeaveType;
      startDate: string;
      endDate: string;
      reason: string;
      autoApprove?: boolean;
    }>
  ): {
    created: LeaveRequest[];
    errors: Array<{ row: number; message: string }>;
  } {
    const myTeamIds = new Set(
      this.state.teams.filter((t) => t.supervisorId === supervisor.id).map((t) => t.id)
    );
    const validTypes = ALL_LEAVE_TYPES;

    const created: LeaveRequest[] = [];
    const errors: Array<{ row: number; message: string }> = [];

    entries.forEach((entry, idx) => {
      const rowNum = idx + 1;
      const target = this.findUserByIdentifier(entry.employeeIdentifier);
      if (!target) {
        errors.push({ row: rowNum, message: `Employee "${entry.employeeIdentifier}" not found.` });
        return;
      }

      const isTeamMember =
        target.supervisorId === supervisor.id ||
        (target.teamId !== null && myTeamIds.has(target.teamId));
      if (!isTeamMember) {
        errors.push({
          row: rowNum,
          message: `${target.name} (${target.employeeId}) is not assigned to your team.`,
        });
        return;
      }

      if (!validTypes.includes(entry.leaveType)) {
        errors.push({ row: rowNum, message: `Invalid leave type "${entry.leaveType}".` });
        return;
      }
      if (!entry.startDate || !entry.endDate || entry.endDate < entry.startDate) {
        errors.push({ row: rowNum, message: `Invalid date range for ${target.name}.` });
        return;
      }

      const days = countLeaveDays(entry.startDate, entry.endDate);
      target.leaveBalance = normalizeLeaveBalance(target.leaveBalance);
      const balKey = getLeaveBalanceKey(entry.leaveType);
      const remaining = target.leaveBalance[balKey].total - target.leaveBalance[balKey].used;
      if (days > remaining) {
        errors.push({
          row: rowNum,
          message: `${target.name} has only ${remaining} ${entry.leaveType} day(s) remaining.`,
        });
        return;
      }

      const approveNow = entry.autoApprove !== false;
      const req: LeaveRequest = {
        id: `lv-${crypto.randomUUID().slice(0, 8)}`,
        userId: target.id,
        employeeId: target.employeeId,
        employeeName: target.name,
        departmentId: target.departmentId,
        teamId: target.teamId,
        supervisorId: supervisor.id,
        leaveType: entry.leaveType,
        startDate: entry.startDate,
        endDate: entry.endDate,
        days,
        reason: entry.reason.trim() || 'Uploaded by Supervisor',
        status: approveNow ? 'Approved' : 'Pending',
        requestDate: toDateStr(new Date()),
        reviewedBy: approveNow ? supervisor.id : null,
        reviewedByName: approveNow ? supervisor.name : null,
        reviewedAt: approveNow ? new Date().toISOString() : null,
        reviewComment: approveNow ? 'Uploaded and approved by Supervisor' : undefined,
      };

      this.state.leaveRequests.unshift(req);
      if (approveNow) {
        target.leaveBalance[balKey].used += days;
        const today = toDateStr(new Date());
        if (req.startDate <= today && req.endDate >= today) {
          const attIdx = this.state.attendance.findIndex(
            (a) => a.userId === target.id && a.date === today
          );
          const leaveAtt: AttendanceRecord = {
            id: attIdx >= 0 ? this.state.attendance[attIdx].id : `att-${target.id}-${today}`,
            userId: target.id,
            employeeId: target.employeeId,
            date: today,
            checkInTime: null,
            checkOutTime: null,
            totalHours: 0,
            status: 'on_leave',
            isLate: false,
            isEarlyOut: false,
            notes: `Approved ${req.leaveType}`,
          };
          if (attIdx >= 0) this.state.attendance[attIdx] = leaveAtt;
          else this.state.attendance.unshift(leaveAtt);
        }
      }

      this.addNotification(
        target.id,
        approveNow ? 'Leave Uploaded & Approved' : 'Leave Uploaded for Review',
        `${supervisor.name} uploaded ${days} day(s) of ${req.leaveType} (${req.startDate} to ${req.endDate}).`,
        'leave'
      );
      created.push(req);
    });

    if (created.length > 0) {
      this.addActivity(
        supervisor,
        'Uploaded Team Leave',
        `${created.length} leave record(s) uploaded`
      );
      this.save();
      this.emit('leave');
    }

    return { created, errors };
  }

  // Time Tracker Operations
  public startTimeEntry(
    user: StoredUser,
    input: { project: string; task: string; category: TimeEntry['category'] }
  ): { ok: true; entry: TimeEntry } | { ok: false; error: string } {
    if (!input.project.trim() || !input.task.trim()) {
      return { ok: false, error: 'Project name and task description are required.' };
    }
    const existingRunning = this.state.timeEntries.find(
      (t) => t.userId === user.id && t.status === 'running'
    );
    if (existingRunning) {
      return {
        ok: false,
        error: `Stop your active timer ("${existingRunning.project}") before starting a new one.`,
      };
    }

    const now = new Date();
    const entry: TimeEntry = {
      id: `tm-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      employeeId: user.employeeId,
      date: toDateStr(now),
      project: input.project.trim(),
      task: input.task.trim(),
      category: input.category,
      startTime: now.toISOString(),
      endTime: null,
      durationMinutes: 0,
      status: 'running',
    };

    this.state.timeEntries.unshift(entry);
    this.addActivity(user, 'Started Time Tracker', `${entry.project} · ${entry.task}`);
    this.save();
    this.emit('time');
    return { ok: true, entry };
  }

  public stopTimeEntry(
    user: StoredUser,
    entryId: string
  ): { ok: true; entry: TimeEntry } | { ok: false; error: string } {
    const idx = this.state.timeEntries.findIndex(
      (t) => t.id === entryId && t.userId === user.id
    );
    if (idx === -1) {
      return { ok: false, error: 'Time tracker entry not found.' };
    }
    const current = this.state.timeEntries[idx];
    if (current.status !== 'running') {
      return { ok: false, error: 'This timer has already been stopped.' };
    }
    const now = new Date();
    const mins = Math.max(
      1,
      Math.round((now.getTime() - new Date(current.startTime).getTime()) / 60000)
    );
    const updated: TimeEntry = {
      ...current,
      endTime: now.toISOString(),
      durationMinutes: mins,
      status: 'completed',
    };
    this.state.timeEntries[idx] = updated;
    this.addActivity(user, 'Logged Time Entry', `${updated.project} (${mins}m)`);
    this.save();
    this.emit('time');
    return { ok: true, entry: updated };
  }

  public logManualTimeEntry(
    user: StoredUser,
    input: {
      date: string;
      project: string;
      task: string;
      category: TimeEntry['category'];
      durationMinutes: number;
    }
  ): { ok: true; entry: TimeEntry } | { ok: false; error: string } {
    if (!input.date || !input.project.trim() || !input.task.trim() || input.durationMinutes <= 0) {
      return { ok: false, error: 'Date, project, task, and positive duration are required.' };
    }
    const [y, m, d] = input.date.split('-').map(Number);
    const startDt = new Date(y, m - 1, d, 9, 0, 0);
    const endDt = new Date(startDt.getTime() + input.durationMinutes * 60000);
    const entry: TimeEntry = {
      id: `tm-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      employeeId: user.employeeId,
      date: input.date,
      project: input.project.trim(),
      task: input.task.trim(),
      category: input.category,
      startTime: startDt.toISOString(),
      endTime: endDt.toISOString(),
      durationMinutes: Math.round(input.durationMinutes),
      status: 'completed',
    };
    this.state.timeEntries.unshift(entry);
    this.addActivity(user, 'Logged Manual Time', `${entry.project} (${entry.durationMinutes}m)`);
    this.save();
    this.emit('time');
    return { ok: true, entry };
  }

  public createTravelRequest(
    user: StoredUser,
    input: {
      destination: string;
      purpose: string;
      startDate: string;
      endDate: string;
      estimatedBudget: number;
    }
  ): { ok: true; request: TravelRequest } | { ok: false; error: string } {
    if (!input.destination.trim() || !input.purpose.trim() || !input.startDate || !input.endDate) {
      return { ok: false, error: 'Destination, purpose, and dates are required.' };
    }
    if (input.endDate < input.startDate) {
      return { ok: false, error: 'Return date cannot precede departure date.' };
    }
    const req: TravelRequest = {
      id: `trv-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      employeeId: user.employeeId,
      employeeName: user.name,
      destination: input.destination.trim(),
      purpose: input.purpose.trim(),
      startDate: input.startDate,
      endDate: input.endDate,
      estimatedBudget: Math.max(0, Number(input.estimatedBudget) || 0),
      status: 'Pending',
      createdAt: new Date().toISOString(),
    };
    this.state.travelRequests.unshift(req);
    this.addActivity(user, 'Submitted Travel Request', `${req.destination} (${req.startDate})`);
    this.save();
    this.emit('travel');
    return { ok: true, request: req };
  }

  public createHrCase(
    user: StoredUser,
    input: {
      subject: string;
      category: HrCase['category'];
      priority: HrCase['priority'];
      description: string;
    }
  ): { ok: true; item: HrCase } | { ok: false; error: string } {
    if (!input.subject.trim() || !input.description.trim()) {
      return { ok: false, error: 'Subject and description are required.' };
    }
    const item: HrCase = {
      id: `cas-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      employeeId: user.employeeId,
      employeeName: user.name,
      subject: input.subject.trim(),
      category: input.category,
      priority: input.priority,
      description: input.description.trim(),
      status: 'Open',
      createdAt: new Date().toISOString(),
    };
    this.state.hrCases.unshift(item);
    this.addActivity(user, 'Opened HR Support Case', item.subject);
    this.save();
    this.emit('case');
    return { ok: true, item };
  }

  public createHoliday(
    actor: StoredUser,
    input: {
      name: string;
      date: string;
      type?: Holiday['type'];
      description?: string;
    }
  ): { ok: true; holiday: Holiday } | { ok: false; error: string } {
    if (!input.name.trim() || !input.date) {
      return { ok: false, error: 'Holiday name and date are required.' };
    }
    const validTypes: Holiday['type'][] = ['Public Holiday', 'Company Holiday', 'Optional Holiday'];
    const holidayType =
      input.type && validTypes.includes(input.type) ? input.type : 'Company Holiday';
    const holiday: Holiday = {
      id: `hol-${crypto.randomUUID().slice(0, 6)}`,
      name: input.name.trim(),
      date: input.date,
      type: holidayType,
      description: input.description?.trim() || 'Observed by Nexora Technologies.',
    };
    this.state.holidays.push(holiday);
    for (const u of this.state.users) {
      if (u.employmentStatus === 'Active' && u.id !== actor.id) {
        this.addNotification(
          u.id,
          `Holiday Added: ${holiday.name}`,
          `${holiday.date} (${holiday.type}) added to the Nexora Technologies calendar.`,
          'system'
        );
      }
    }
    this.addActivity(actor, 'Added Holiday', `${holiday.name} (${holiday.date})`);
    this.save();
    this.emit('holiday');
    return { ok: true, holiday };
  }

  public buildHomeInsights(user: StoredUser): HomeDashboardInsights {
    const now = new Date();
    const today = toDateStr(now);
    const monthPrefix = today.slice(0, 7);
    const jsDay = now.getDay();
    const offsetToMon = jsDay === 0 ? -6 : 1 - jsDay;
    const weekStart = addDays(today, offsetToMon);
    const weekEnd = addDays(weekStart, 6);

    const activeUsers = this.state.users.filter((u) => u.employmentStatus === 'Active');
    const deptName =
      this.state.departments.find((d) => d.id === user.departmentId)?.name ?? 'Department';

    let scopeLabel: HomeDashboardInsights['scopeLabel'] = 'Department';
    let scopeSubject = deptName;
    let scopedUsers: StoredUser[] = [];
    let metricUserIds: Set<string>;
    let scopedLeaves: LeaveRequest[] = [];
    let scopeMode: 'personal' | 'aggregate' = 'personal';

    if (user.role === 'manager') {
      scopeLabel = 'Company';
      scopeSubject = 'Nexora Technologies';
      scopedUsers = activeUsers;
      metricUserIds = new Set(activeUsers.map((u) => u.id));
      scopedLeaves = [...this.state.leaveRequests];
      scopeMode = 'aggregate';
    } else if (user.role === 'supervisor') {
      const myTeamIds = new Set(
        this.state.teams.filter((t) => t.supervisorId === user.id).map((t) => t.id)
      );
      const myTeams = this.state.teams.filter((t) => t.supervisorId === user.id);
      const teamMembers = activeUsers.filter(
        (u) => u.supervisorId === user.id || (u.teamId !== null && myTeamIds.has(u.teamId))
      );
      scopeLabel = 'Team';
      scopeSubject = myTeams.length > 0 ? myTeams.map((t) => t.name).join(' · ') : 'Assigned Team';
      scopedUsers =
        teamMembers.length > 0
          ? teamMembers
          : activeUsers.filter((u) => u.departmentId === user.departmentId && u.id !== user.id);
      metricUserIds = new Set(scopedUsers.map((u) => u.id));
      scopedLeaves = this.state.leaveRequests.filter(
        (l) =>
          l.supervisorId === user.id ||
          (l.teamId !== null && myTeamIds.has(l.teamId)) ||
          metricUserIds.has(l.userId)
      );
      scopeMode = 'aggregate';
    } else {
      scopedUsers = activeUsers.filter((u) => u.departmentId === user.departmentId);
      metricUserIds = new Set([user.id]);
      scopedLeaves = this.state.leaveRequests.filter((l) => l.userId === user.id);
      scopeMode = 'personal';
    }

    const liveRows = scopedUsers.map((u) => this.buildLiveEmployeeRow(u));
    const statusPriority: Record<AttendanceStatus, number> = {
      working: 0,
      checked_out: 1,
      not_checked_in: 2,
      on_leave: 3,
      absent: 4,
    };

    const currentlyWorking = liveRows.filter((r) => r.currentStatus === 'working').length;
    const checkedOut = liveRows.filter((r) => r.currentStatus === 'checked_out').length;
    const onLeaveCount = liveRows.filter((r) => r.currentStatus === 'on_leave').length;
    const absentCount = liveRows.filter((r) => r.currentStatus === 'absent').length;
    const notCheckedInCount = liveRows.filter((r) => r.currentStatus === 'not_checked_in').length;

    const liveAvailability = [...liveRows]
      .sort(
        (a, b) =>
          statusPriority[a.currentStatus] - statusPriority[b.currentStatus] ||
          a.user.name.localeCompare(b.user.name)
      )
      .map((r) => ({
        id: r.user.id,
        employeeId: r.user.employeeId,
        name: r.user.name,
        designation: r.user.designation,
        departmentName: r.user.departmentName,
        role: r.user.role,
        avatarUrl: r.user.avatarUrl,
        currentStatus: r.currentStatus,
        availabilityLabel: r.availabilityLabel,
        checkInTime: r.todayAttendance?.checkInTime ?? null,
        todayHours: r.todayHours,
      }));

    const onLeaveToday = liveRows
      .filter((r) => r.currentStatus === 'on_leave')
      .map((r) => {
        const leave = this.state.leaveRequests.find(
          (l) =>
            l.userId === r.user.id &&
            l.status === 'Approved' &&
            l.startDate <= today &&
            l.endDate >= today
        );
        return {
          userId: r.user.id,
          employeeId: r.user.employeeId,
          name: r.user.name,
          designation: r.user.designation,
          departmentName: r.user.departmentName,
          avatarUrl: r.user.avatarUrl,
          leaveType: leave?.leaveType ?? r.todayAttendance?.notes ?? 'Approved Leave',
          startDate: leave?.startDate ?? today,
          endDate: leave?.endDate ?? today,
          days: leave?.days ?? 1,
        };
      });

    const sortedLeaves = [...scopedLeaves].sort((a, b) =>
      b.requestDate.localeCompare(a.requestDate)
    );
    const leaveSummary = {
      pending: scopedLeaves.filter((l) => l.status === 'Pending').length,
      approved: scopedLeaves.filter((l) => l.status === 'Approved').length,
      rejected: scopedLeaves.filter((l) => l.status === 'Rejected').length,
      upcoming: scopedLeaves.filter((l) => l.status === 'Approved' && l.endDate >= today).length,
      recentRequests: sortedLeaves.slice(0, 5).map((l) => ({
        id: l.id,
        employeeName: l.employeeName,
        employeeId: l.employeeId,
        leaveType: l.leaveType,
        startDate: l.startDate,
        endDate: l.endDate,
        days: l.days,
        status: l.status,
      })),
    };

    // Working hours calculation (real attendance + live session hours)
    const getRecordHours = (rec: AttendanceRecord): number => {
      if (rec.status === 'working' && rec.checkInTime) {
        return Math.max(0, (Date.now() - new Date(rec.checkInTime).getTime()) / 3600000);
      }
      return rec.totalHours;
    };

    const metricAttendance = this.state.attendance.filter((a) => metricUserIds.has(a.userId));
    const dailyHours = Number(
      metricAttendance
        .filter((a) => a.date === today)
        .reduce((sum, a) => sum + getRecordHours(a), 0)
        .toFixed(2)
    );
    const weeklyHours = Number(
      metricAttendance
        .filter((a) => a.date >= weekStart && a.date <= weekEnd)
        .reduce((sum, a) => sum + getRecordHours(a), 0)
        .toFixed(2)
    );
    const monthlyAttRecords = metricAttendance.filter((a) => a.date.startsWith(monthPrefix));
    const monthlyHours = Number(
      monthlyAttRecords.reduce((sum, a) => sum + getRecordHours(a), 0).toFixed(2)
    );
    const workedRecords = monthlyAttRecords.filter(
      (a) => a.status === 'working' || a.status === 'checked_out'
    );
    const avgDailyHours =
      workedRecords.length > 0 ? Number((monthlyHours / workedRecords.length).toFixed(2)) : 0;

    // Daily breakdown for last 7 distinct working dates present in attendance
    const allDatesDesc = Array.from(new Set(this.state.attendance.map((a) => a.date)))
      .sort((a, b) => b.localeCompare(a));
    const last7Dates = allDatesDesc.slice(0, 7).reverse();
    const dailyBreakdown = last7Dates.map((dStr) => {
      const [yy, mm, dd] = dStr.split('-').map(Number);
      const dt = new Date(yy, mm - 1, dd);
      const label = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const hours = Number(
        metricAttendance
          .filter((a) => a.date === dStr)
          .reduce((sum, a) => sum + getRecordHours(a), 0)
          .toFixed(2)
      );
      return { date: dStr, label, hours };
    });

    // Late check-in & Early check-out alerts
    const userNameMap = new Map(this.state.users.map((u) => [u.id, u.name]));
    const alerts: HomeDashboardInsights['alerts'] = [];
    const alertRecords = metricAttendance
      .filter((a) => a.isLate || a.isEarlyOut)
      .sort((a, b) => b.date.localeCompare(a.date));

    for (const rec of alertRecords) {
      const employeeName = userNameMap.get(rec.userId) ?? rec.employeeId;
      if (rec.isLate) {
        alerts.push({
          id: `${rec.id}-late`,
          userId: rec.userId,
          employeeId: rec.employeeId,
          employeeName,
          date: rec.date,
          type: 'late_check_in',
          time: rec.checkInTime,
          detail: 'Checked in past shift grace period',
        });
      }
      if (rec.isEarlyOut) {
        alerts.push({
          id: `${rec.id}-early`,
          userId: rec.userId,
          employeeId: rec.employeeId,
          employeeName,
          date: rec.date,
          type: 'early_check_out',
          time: rec.checkOutTime,
          detail: 'Checked out before shift completion',
        });
      }
      if (alerts.length >= 8) break;
    }

    // Employee Birthdays & Work Anniversaries (upcoming 45 days from DB records)
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const celebrations: HomeDashboardInsights['celebrations'] = [];

    const checkMilestone = (
      u: StoredUser,
      sourceDate: string | undefined,
      type: 'birthday' | 'anniversary'
    ) => {
      if (!sourceDate || !/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)) return;
      const [origYear, mm, dd] = sourceDate.split('-').map(Number);
      if (!mm || !dd) return;
      let candidate = new Date(todayStart.getFullYear(), mm - 1, dd);
      if (candidate.getTime() < todayStart.getTime()) {
        candidate = new Date(todayStart.getFullYear() + 1, mm - 1, dd);
      }
      const diffDays = Math.round(
        (candidate.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24)
      );
      if (diffDays < 0 || diffDays > 45) return;

      const years = candidate.getFullYear() - origYear;
      if (type === 'anniversary' && years < 1) return;

      const userDept =
        this.state.departments.find((d) => d.id === u.departmentId)?.name ?? 'Nexora';
      celebrations.push({
        id: `${type}-${u.id}`,
        userId: u.id,
        employeeId: u.employeeId,
        name: u.name,
        designation: u.designation,
        departmentName: userDept,
        avatarUrl: u.avatarUrl,
        type,
        dateLabel: candidate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        milestone:
          type === 'birthday'
            ? 'Birthday'
            : `${years} Year${years > 1 ? 's' : ''} at Nexora`,
        daysUntil: diffDays,
        isToday: diffDays === 0,
      });
    };

    const celebrationUsers =
      user.role === 'manager'
        ? activeUsers
        : user.role === 'supervisor'
        ? activeUsers.filter(
            (u) =>
              u.id === user.id ||
              u.supervisorId === user.id ||
              u.departmentId === user.departmentId
          )
        : scopedUsers;

    for (const u of celebrationUsers) {
      checkMilestone(u, u.dateOfBirth, 'birthday');
      checkMilestone(u, u.dateOfJoining, 'anniversary');
    }
    celebrations.sort((a, b) => a.daysUntil - b.daysUntil || a.name.localeCompare(b.name));

    // Attendance Percentage Chart stats
    const trackedAtt = metricAttendance.filter(
      (a) =>
        a.status === 'working' ||
        a.status === 'checked_out' ||
        a.status === 'on_leave' ||
        a.status === 'absent'
    );
    const totalTrackedRecords = trackedAtt.length;
    const totalPresent = trackedAtt.filter(
      (a) => a.status === 'working' || a.status === 'checked_out'
    ).length;
    const totalLeaveRecs = trackedAtt.filter((a) => a.status === 'on_leave').length;
    const totalAbsentRecs = trackedAtt.filter((a) => a.status === 'absent').length;

    const overallRate =
      totalTrackedRecords > 0
        ? Number(((totalPresent / totalTrackedRecords) * 100).toFixed(1))
        : 0;
    const presentPct = overallRate;
    const onLeavePct =
      totalTrackedRecords > 0
        ? Number(((totalLeaveRecs / totalTrackedRecords) * 100).toFixed(1))
        : 0;
    const absentPct =
      totalTrackedRecords > 0
        ? Number(((totalAbsentRecs / totalTrackedRecords) * 100).toFixed(1))
        : 0;

    const last10Dates = allDatesDesc.slice(0, 10).reverse();
    const dailyRates = last10Dates.map((dStr) => {
      const [yy, mm, dd] = dStr.split('-').map(Number);
      const dt = new Date(yy, mm - 1, dd);
      const label = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const recs = metricAttendance.filter(
        (a) =>
          a.date === dStr &&
          (a.status === 'working' ||
            a.status === 'checked_out' ||
            a.status === 'on_leave' ||
            a.status === 'absent')
      );
      const presentOnDay = recs.filter(
        (a) => a.status === 'working' || a.status === 'checked_out'
      ).length;
      const totalOnDay = recs.length;
      const attendanceRate =
        totalOnDay > 0 ? Math.round((presentOnDay / totalOnDay) * 100) : 0;
      return {
        date: dStr,
        label,
        attendanceRate,
        presentCount: presentOnDay,
        totalCount: totalOnDay,
      };
    });

    return {
      scopeLabel,
      scopeSubject,
      employeeOverview: {
        totalEmployees: liveRows.length,
        present: currentlyWorking + checkedOut,
        absent: absentCount,
        onLeave: onLeaveCount,
        currentlyWorking,
        checkedOut,
        notCheckedIn: notCheckedInCount,
      },
      liveAvailability,
      leaveSummary,
      workingHoursAnalytics: {
        scopeMode,
        dailyHours,
        weeklyHours,
        monthlyHours,
        avgDailyHours,
        dailyBreakdown,
      },
      alerts,
      onLeaveToday,
      celebrations: celebrations.slice(0, 8),
      attendancePercentage: {
        overallRate,
        presentPct,
        onLeavePct,
        absentPct,
        totalTrackedRecords,
        dailyRates,
      },
    };
  }

  public saveAndEmit(type: string) {
    this.save();
    this.emit(type);
  }
}

export const store = new EmsStore();
