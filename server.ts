import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  ALL_LEAVE_TYPES,
  addDays,
  hashPassword,
  normalizeLeaveBalance,
  signAuthToken,
  store,
  toDateStr,
  verifyAuthToken,
  verifyPassword,
  type StoredUser,
} from './server/store.ts';
import type { HrCase, LeaveDuration, LeaveType, TimeEntry, UserRole } from './src/types/ems.ts';

declare global {
  namespace Express {
    interface Request {
      authUser?: StoredUser;
    }
  }
}

function getBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const decoded = verifyAuthToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const user = store.findUserById(decoded.userId);
  if (!user || user.employmentStatus !== 'Active') {
    res.status(401).json({ error: 'Account is inactive or unavailable.' });
    return;
  }
  req.authUser = user;
  next();
}

function requireRole(...roles: UserRole[]) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Access denied. This resource requires ${roles.join(' or ')} privileges.`,
      });
      return;
    }
    next();
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // SSE endpoint for real-time updates
  app.get('/api/events', requireAuth, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);

    const unsubscribe = store.subscribe((ev) => {
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
    });

    const keepAlive = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  // ── AUTHENTICATION ────────────────────────────────────────────────────────────
  app.post('/api/auth/login', (req, res) => {
    const { identifier, password, portalRole } = req.body as {
      identifier?: string;
      password?: string;
      portalRole?: UserRole;
    };

    if (!identifier || !password || !portalRole) {
      res.status(400).json({ error: 'Email/Employee ID, password, and portal role are required.' });
      return;
    }
    if (!['employee', 'supervisor', 'manager'].includes(portalRole)) {
      res.status(400).json({ error: 'Invalid login portal.' });
      return;
    }

    const user = store.findUserByIdentifier(identifier);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid credentials. Check your Email / Employee ID and password.' });
      return;
    }
    if (user.employmentStatus !== 'Active') {
      res.status(403).json({ error: 'Your account has been deactivated. Contact HR or a Manager.' });
      return;
    }
    if (user.role !== portalRole) {
      const portalLabel =
        portalRole.charAt(0).toUpperCase() + portalRole.slice(1);
      const userRoleLabel =
        user.role.charAt(0).toUpperCase() + user.role.slice(1);
      res.status(403).json({
        error: `This account is registered as a ${userRoleLabel}. Please sign in through the ${userRoleLabel} Login portal instead of the ${portalLabel} Login portal.`,
      });
      return;
    }

    const token = signAuthToken({
      userId: user.id,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });

    store.addActivity(user, 'Signed In', `${portalRole} portal`);
    store.saveAndEmit('activity');

    res.json({
      token,
      user: store.toPublicUser(user),
    });
  });

  app.get('/api/auth/departments', (_req, res) => {
    const state = store.getState();
    res.json({
      departments: state.departments.map((d) => ({ id: d.id, name: d.name, code: d.code })),
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, email, password, phone, departmentId, designation } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      phone?: string;
      departmentId?: string;
      designation?: string;
    };
    const result = store.registerEmployee({
      name: name || '',
      email: email || '',
      password: password || '',
      phone,
      departmentId,
      designation,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const token = signAuthToken({
      userId: result.user.id,
      role: result.user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });
    res.status(201).json({
      token,
      user: store.toPublicUser(result.user),
    });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const { identifier, portalRole } = req.body as {
      identifier?: string;
      portalRole?: UserRole;
    };
    if (!identifier || !portalRole) {
      res.status(400).json({ error: 'Please enter your Email or Employee ID.' });
      return;
    }
    const user = store.findUserByIdentifier(identifier);
    if (!user || user.role !== portalRole) {
      res.status(404).json({
        error: `No ${portalRole} account found matching that Email or Employee ID.`,
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    user.resetToken = code;
    user.resetTokenExpiresAt = Date.now() + 15 * 60 * 1000;
    store.saveAndEmit('auth');

    res.json({
      ok: true,
      message: 'A 6-digit password reset code has been issued.',
      verificationCode: code,
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const { identifier, portalRole, code, newPassword } = req.body as {
      identifier?: string;
      portalRole?: UserRole;
      code?: string;
      newPassword?: string;
    };

    if (!identifier || !portalRole || !code || !newPassword) {
      res.status(400).json({ error: 'All reset fields are required.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }

    const user = store.findUserByIdentifier(identifier);
    if (
      !user ||
      user.role !== portalRole ||
      !user.resetToken ||
      user.resetToken !== code.trim() ||
      !user.resetTokenExpiresAt ||
      Date.now() > user.resetTokenExpiresAt
    ) {
      res.status(400).json({ error: 'Invalid or expired verification code.' });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    user.resetToken = null;
    user.resetTokenExpiresAt = null;
    store.addActivity(user, 'Reset Password', `${user.email}`);
    store.saveAndEmit('auth');

    res.json({ ok: true, message: 'Password updated successfully. You may now sign in.' });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: store.toPublicUser(req.authUser!) });
  });

  app.patch('/api/profile', requireAuth, (req, res) => {
    const user = req.authUser!;
    const { phone, location, emergencyContact, currentPassword, newPassword } = req.body as {
      phone?: string;
      location?: string;
      emergencyContact?: string;
      currentPassword?: string;
      newPassword?: string;
    };

    if (phone !== undefined) user.phone = String(phone).trim();
    if (location !== undefined) user.location = String(location).trim();
    if (emergencyContact !== undefined) user.emergencyContact = String(emergencyContact).trim();

    if (newPassword) {
      if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }
      user.passwordHash = hashPassword(newPassword);
    }

    store.addActivity(user, 'Updated Profile', user.employeeId);
    store.saveAndEmit('directory');
    res.json({ user: store.toPublicUser(user) });
  });

  // ── EMPLOYEE SELF-SERVICE & PERSONAL DASHBOARD ───────────────────────────────
  app.get('/api/me/dashboard', requireAuth, (req, res) => {
    const user = req.authUser!;
    const state = store.getState();
    const today = toDateStr(new Date());
    const monthPrefix = today.slice(0, 7);

    const liveRow = store.buildLiveEmployeeRow(user);
    const myAttendance = state.attendance
      .filter((a) => a.userId === user.id)
      .sort((a, b) => b.date.localeCompare(a.date));

    const monthlyAtt = myAttendance.filter((a) => a.date.startsWith(monthPrefix));
    const presentDays = monthlyAtt.filter(
      (a) => a.status === 'working' || a.status === 'checked_out'
    ).length;
    const absentDays = monthlyAtt.filter((a) => a.status === 'absent').length;
    const leaveDays = monthlyAtt.filter((a) => a.status === 'on_leave').length;
    const lateDays = monthlyAtt.filter((a) => a.isLate).length;
    const totalMonthHours = Number(
      (
        monthlyAtt.reduce((sum, a) => sum + a.totalHours, 0) +
        (liveRow.currentStatus === 'working' ? liveRow.todayHours : 0)
      ).toFixed(2)
    );

    const myLeaves = state.leaveRequests
      .filter((l) => l.userId === user.id)
      .sort((a, b) => b.requestDate.localeCompare(a.requestDate));

    const upcomingHolidays = state.holidays
      .filter((h) => h.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date));

    const announcements = [...state.announcements].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });

    const notifications = state.notifications
      .filter((n) => n.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 30);

    const performance = state.performanceReviews.filter((p) => p.userId === user.id);
    const shift = state.shifts.find((s) => s.id === user.shiftId) || null;
    const timeEntries = state.timeEntries
      .filter((t) => t.userId === user.id)
      .sort((a, b) => b.startTime.localeCompare(a.startTime))
      .slice(0, 60);

    const managerRecord = user.supervisorId
      ? state.users.find((u) => u.id === user.supervisorId && u.employmentStatus === 'Active')
      : state.users.find(
          (u) => u.role === 'manager' && u.id !== user.id && u.employmentStatus === 'Active'
        );

    const reportingManager = managerRecord
      ? (() => {
          const mgrLive = store.buildLiveEmployeeRow(managerRecord);
          return {
            id: mgrLive.user.id,
            employeeId: mgrLive.user.employeeId,
            name: mgrLive.user.name,
            designation: mgrLive.user.designation,
            departmentName: mgrLive.user.departmentName,
            email: mgrLive.user.email,
            avatarUrl: mgrLive.user.avatarUrl,
            currentStatus: mgrLive.currentStatus,
            availabilityLabel: mgrLive.availabilityLabel,
          };
        })()
      : null;

    const departmentMembers = state.users
      .filter(
        (u) =>
          u.employmentStatus === 'Active' &&
          u.id !== user.id &&
          u.departmentId === user.departmentId
      )
      .map((u) => {
        const live = store.buildLiveEmployeeRow(u);
        return {
          id: live.user.id,
          employeeId: live.user.employeeId,
          name: live.user.name,
          designation: live.user.designation,
          role: live.user.role,
          departmentName: live.user.departmentName,
          avatarUrl: live.user.avatarUrl,
          currentStatus: live.currentStatus,
          availabilityLabel: live.availabilityLabel,
        };
      });

    const travelRequests =
      user.role === 'manager'
        ? state.travelRequests
        : state.travelRequests.filter((t) => t.userId === user.id);

    const hrCases =
      user.role === 'manager'
        ? state.hrCases
        : state.hrCases.filter((c) => c.userId === user.id);

    const activityLogs = state.activityLogs.slice(0, 20);

    const departments = state.departments.map((d) => ({
      ...d,
      memberCount: state.users.filter(
        (u) => u.departmentId === d.id && u.employmentStatus === 'Active'
      ).length,
    }));

    res.json({
      profile: liveRow.user,
      today: liveRow,
      monthlySummary: {
        month: monthPrefix,
        presentDays,
        absentDays,
        leaveDays,
        lateDays,
        totalHours: totalMonthHours,
      },
      attendanceHistory: myAttendance.slice(0, 45),
      leaveRequests: myLeaves,
      timeEntries,
      holidays: upcomingHolidays,
      allHolidays: state.holidays,
      announcements,
      notifications,
      performance,
      shift,
      reportingManager,
      departmentMembers,
      travelRequests,
      hrCases,
      activityLogs,
      departments,
      homeInsights: store.buildHomeInsights(user),
    });
  });

  app.post('/api/travel', requireAuth, (req, res) => {
    const { destination, purpose, startDate, endDate, estimatedBudget } = req.body as {
      destination?: string;
      purpose?: string;
      startDate?: string;
      endDate?: string;
      estimatedBudget?: number;
    };
    const result = store.createTravelRequest(req.authUser!, {
      destination: destination || '',
      purpose: purpose || '',
      startDate: startDate || '',
      endDate: endDate || '',
      estimatedBudget: Number(estimatedBudget) || 0,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ request: result.request });
  });

  app.post('/api/cases', requireAuth, (req, res) => {
    const { subject, category, priority, description } = req.body as {
      subject?: string;
      category?: HrCase['category'];
      priority?: HrCase['priority'];
      description?: string;
    };
    const validCategories: HrCase['category'][] = [
      'Attendance Regularization',
      'Leave Policy',
      'Payroll & Benefits',
      'IT & Access',
    ];
    const safeCategory =
      category && validCategories.includes(category) ? category : 'Attendance Regularization';
    const safePriority: HrCase['priority'] = priority === 'High' ? 'High' : 'Normal';
    const result = store.createHrCase(req.authUser!, {
      subject: subject || '',
      category: safeCategory,
      priority: safePriority,
      description: description || '',
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ item: result.item });
  });

  // ── TIME TRACKER ENDPOINTS ───────────────────────────────────────────────────
  app.post('/api/time-entries/start', requireAuth, (req, res) => {
    const { project, task, category } = req.body as {
      project?: string;
      task?: string;
      category?: TimeEntry['category'];
    };
    const validCategories: TimeEntry['category'][] = [
      'Development',
      'Meetings',
      'Operations',
      'Design',
      'Support',
    ];
    const cat = category && validCategories.includes(category) ? category : 'Development';
    const result = store.startTimeEntry(req.authUser!, {
      project: project || '',
      task: task || '',
      category: cat,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ entry: result.entry });
  });

  app.post('/api/time-entries/:id/stop', requireAuth, (req, res) => {
    const result = store.stopTimeEntry(req.authUser!, req.params.id);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ entry: result.entry });
  });

  app.post('/api/time-entries/manual', requireAuth, (req, res) => {
    const { date, project, task, category, durationMinutes } = req.body as {
      date?: string;
      project?: string;
      task?: string;
      category?: TimeEntry['category'];
      durationMinutes?: number;
    };
    const validCategories: TimeEntry['category'][] = [
      'Development',
      'Meetings',
      'Operations',
      'Design',
      'Support',
    ];
    const cat = category && validCategories.includes(category) ? category : 'Development';
    const result = store.logManualTimeEntry(req.authUser!, {
      date: date || '',
      project: project || '',
      task: task || '',
      category: cat,
      durationMinutes: Number(durationMinutes || 0),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ entry: result.entry });
  });

  app.delete('/api/time-entries/:id', requireAuth, (req, res) => {
    const state = store.getState();
    const before = state.timeEntries.length;
    state.timeEntries = state.timeEntries.filter(
      (t) => !(t.id === req.params.id && t.userId === req.authUser!.id)
    );
    if (state.timeEntries.length === before) {
      res.status(404).json({ error: 'Time entry not found.' });
      return;
    }
    store.saveAndEmit('time');
    res.json({ ok: true });
  });

  app.post('/api/attendance/check-in', requireAuth, (req, res) => {
    const result = store.checkIn(req.authUser!);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ record: result.record });
  });

  app.post('/api/attendance/check-out', requireAuth, (req, res) => {
    const result = store.checkOut(req.authUser!);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ record: result.record });
  });

  app.post('/api/leaves', requireAuth, (req, res) => {
    const { leaveType, startDate, endDate, duration, teamEmail, reason } = req.body as {
      leaveType?: LeaveType;
      startDate?: string;
      endDate?: string;
      duration?: LeaveDuration;
      teamEmail?: string;
      reason?: string;
    };
    if (!leaveType || !ALL_LEAVE_TYPES.includes(leaveType)) {
      res.status(400).json({ error: 'Please select a valid leave type.' });
      return;
    }
    const result = store.applyLeave(req.authUser!, {
      leaveType,
      startDate: startDate || '',
      endDate: endDate || '',
      duration,
      teamEmail,
      reason: reason || '',
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ request: result.request });
  });

  app.post('/api/leaves/:id/cancel', requireAuth, (req, res) => {
    const result = store.cancelLeave(req.authUser!, req.params.id);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ request: result.request });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req, res) => {
    const state = store.getState();
    const notif = state.notifications.find(
      (n) => n.id === req.params.id && n.userId === req.authUser!.id
    );
    if (!notif) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    notif.read = true;
    store.saveAndEmit('notification');
    res.json({ notification: notif });
  });

  app.post('/api/notifications/read-all', requireAuth, (req, res) => {
    const state = store.getState();
    for (const n of state.notifications) {
      if (n.userId === req.authUser!.id) n.read = true;
    }
    store.saveAndEmit('notification');
    res.json({ ok: true });
  });

  // ── SUPERVISOR DASHBOARD & TEAM MANAGEMENT ───────────────────────────────────
  app.get(
    '/api/supervisor/dashboard',
    requireAuth,
    requireRole('supervisor', 'manager'),
    (req, res) => {
      const user = req.authUser!;
      const state = store.getState();

      const myTeams =
        user.role === 'manager'
          ? state.teams
          : state.teams.filter((t) => t.supervisorId === user.id);

      const myTeamIds = new Set(myTeams.map((t) => t.id));
      const teamMembers = state.users.filter(
        (u) =>
          u.employmentStatus === 'Active' &&
          u.id !== user.id &&
          (user.role === 'manager' ||
            u.supervisorId === user.id ||
            (u.teamId !== null && myTeamIds.has(u.teamId)))
      );

      const memberIds = new Set(teamMembers.map((m) => m.id));
      const liveRows = teamMembers.map((m) => store.buildLiveEmployeeRow(m));

      const overview = {
        totalMembers: liveRows.length,
        currentlyWorking: liveRows.filter((r) => r.currentStatus === 'working').length,
        checkedOut: liveRows.filter((r) => r.currentStatus === 'checked_out').length,
        onLeave: liveRows.filter((r) => r.currentStatus === 'on_leave').length,
        absent: liveRows.filter((r) => r.currentStatus === 'absent').length,
        notCheckedIn: liveRows.filter((r) => r.currentStatus === 'not_checked_in').length,
      };

      const teamDetails = myTeams.map((t) => {
        const leader = state.users.find((u) => u.id === t.supervisorId);
        const dept = state.departments.find((d) => d.id === t.departmentId);
        const members = liveRows.filter((r) => r.user.teamId === t.id);
        return {
          id: t.id,
          name: t.name,
          departmentName: dept?.name ?? 'General',
          leaderName: leader?.name ?? 'Unassigned',
          leaderEmployeeId: leader?.employeeId ?? '',
          totalMembers: members.length,
          workingCount: members.filter((m) => m.currentStatus === 'working').length,
          todayTotalHours: Number(members.reduce((s, m) => s + m.todayHours, 0).toFixed(2)),
          yesterdayTotalHours: Number(members.reduce((s, m) => s + m.yesterdayHours, 0).toFixed(2)),
          members,
        };
      });

      const leaveRequests = state.leaveRequests
        .filter((l) => memberIds.has(l.userId) || l.supervisorId === user.id)
        .sort((a, b) => b.requestDate.localeCompare(a.requestDate));

      const teamAttendanceHistory = state.attendance
        .filter((a) => memberIds.has(a.userId))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 150);

      const teamPerformance = state.performanceReviews.filter((p) => memberIds.has(p.userId));

      res.json({
        overview,
        teams: teamDetails,
        liveEmployees: liveRows,
        leaveRequests,
        attendanceHistory: teamAttendanceHistory,
        performance: teamPerformance,
      });
    }
  );

  app.post(
    '/api/leaves/:id/review',
    requireAuth,
    requireRole('supervisor', 'manager'),
    (req, res) => {
      const { decision, comment } = req.body as {
        decision?: 'Approved' | 'Rejected';
        comment?: string;
      };
      if (decision !== 'Approved' && decision !== 'Rejected') {
        res.status(400).json({ error: 'Decision must be Approved or Rejected.' });
        return;
      }
      const result = store.reviewLeave(req.authUser!, req.params.id, decision, comment);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ request: result.request });
    }
  );

  // Supervisor-Only Upload Leave (strictly accessible to Supervisors only)
  app.post(
    '/api/supervisor/upload-leave',
    requireAuth,
    requireRole('supervisor'),
    (req, res) => {
      const { entries } = req.body as {
        entries?: Array<{
          employeeIdentifier: string;
          leaveType: LeaveType;
          startDate: string;
          endDate: string;
          reason: string;
          autoApprove?: boolean;
        }>;
      };
      if (!Array.isArray(entries) || entries.length === 0) {
        res.status(400).json({ error: 'Provide at least one leave entry to upload.' });
        return;
      }
      const result = store.uploadTeamLeaves(req.authUser!, entries);
      if (result.created.length === 0 && result.errors.length > 0) {
        res.status(400).json({ error: result.errors[0].message, errors: result.errors });
        return;
      }
      res.status(201).json(result);
    }
  );

  // ── MANAGER COMPANY-WIDE DASHBOARD & ADMIN CONTROLS ──────────────────────────
  app.get('/api/manager/dashboard', requireAuth, requireRole('manager'), (req, res) => {
    const state = store.getState();
    const today = toDateStr(new Date());
    const monthPrefix = today.slice(0, 7);

    const activeUsers = state.users.filter((u) => u.employmentStatus === 'Active');
    const allUsersPublic = state.users.map((u) => store.toPublicUser(u));
    const liveEmployees = activeUsers.map((u) => store.buildLiveEmployeeRow(u));

    const overview = {
      totalEmployees: activeUsers.filter((u) => u.role === 'employee').length,
      totalSupervisors: activeUsers.filter((u) => u.role === 'supervisor').length,
      totalManagers: activeUsers.filter((u) => u.role === 'manager').length,
      totalHeadcount: activeUsers.length,
      presentToday: liveEmployees.filter(
        (r) => r.currentStatus === 'working' || r.currentStatus === 'checked_out'
      ).length,
      currentlyWorking: liveEmployees.filter((r) => r.currentStatus === 'working').length,
      checkedOutToday: liveEmployees.filter((r) => r.currentStatus === 'checked_out').length,
      absentToday: liveEmployees.filter((r) => r.currentStatus === 'absent').length,
      onLeaveToday: liveEmployees.filter((r) => r.currentStatus === 'on_leave').length,
      notCheckedIn: liveEmployees.filter((r) => r.currentStatus === 'not_checked_in').length,
      totalActiveTeams: state.teams.length,
      totalDepartments: state.departments.length,
    };

    // Weekly attendance series (last 7 weekdays)
    const dailySeries: Array<{
      date: string;
      label: string;
      present: number;
      absent: number;
      onLeave: number;
      late: number;
      avgHours: number;
    }> = [];

    for (let i = 9; i >= 0; i--) {
      const d = addDays(today, -i);
      const [yy, mm, dd] = d.split('-').map(Number);
      const dow = new Date(yy, mm - 1, dd).getDay();
      if (dow === 0 || dow === 6) continue;
      const recs = state.attendance.filter((a) => a.date === d);
      const present = recs.filter(
        (r) => r.status === 'working' || r.status === 'checked_out'
      ).length;
      const absent = recs.filter((r) => r.status === 'absent').length;
      const onLeave = recs.filter((r) => r.status === 'on_leave').length;
      const late = recs.filter((r) => r.isLate).length;
      const completed = recs.filter((r) => r.totalHours > 0);
      const avgHours = completed.length
        ? Number(
            (completed.reduce((sum, r) => sum + r.totalHours, 0) / completed.length).toFixed(2)
          )
        : 0;
      dailySeries.push({
        date: d,
        label: new Date(yy, mm - 1, dd).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        }),
        present,
        absent,
        onLeave,
        late,
        avgHours,
      });
    }

    const monthlyRecords = state.attendance.filter((a) => a.date.startsWith(monthPrefix));
    const lateCheckIns = monthlyRecords
      .filter((a) => a.isLate)
      .map((a) => {
        const u = state.users.find((x) => x.id === a.userId);
        return { ...a, employeeName: u?.name ?? a.employeeId };
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const earlyCheckOuts = monthlyRecords
      .filter((a) => a.isEarlyOut)
      .map((a) => {
        const u = state.users.find((x) => x.id === a.userId);
        return { ...a, employeeName: u?.name ?? a.employeeId };
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const absenceReports = monthlyRecords
      .filter((a) => a.status === 'absent')
      .map((a) => {
        const u = state.users.find((x) => x.id === a.userId);
        return { ...a, employeeName: u?.name ?? a.employeeId };
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const teamDetails = state.teams.map((t) => {
      const leader = state.users.find((u) => u.id === t.supervisorId);
      const dept = state.departments.find((d) => d.id === t.departmentId);
      const members = liveEmployees.filter((r) => r.user.teamId === t.id);
      const perfScores = state.performanceReviews.filter((p) =>
        members.some((m) => m.user.id === p.userId)
      );
      const avgRating = perfScores.length
        ? Number((perfScores.reduce((s, p) => s + p.rating, 0) / perfScores.length).toFixed(2))
        : 4.5;
      return {
        ...t,
        departmentName: dept?.name ?? 'General',
        leaderName: leader?.name ?? 'Unassigned',
        leaderEmployeeId: leader?.employeeId ?? '',
        totalMembers: members.length,
        workingCount: members.filter((m) => m.currentStatus === 'working').length,
        todayTotalHours: Number(members.reduce((s, m) => s + m.todayHours, 0).toFixed(2)),
        yesterdayTotalHours: Number(members.reduce((s, m) => s + m.yesterdayHours, 0).toFixed(2)),
        avgRating,
        members,
      };
    });

    const leaveStatsByDept = state.departments.map((d) => {
      const reqs = state.leaveRequests.filter((l) => l.departmentId === d.id);
      return {
        departmentId: d.id,
        departmentName: d.name,
        total: reqs.length,
        approved: reqs.filter((r) => r.status === 'Approved').length,
        pending: reqs.filter((r) => r.status === 'Pending').length,
        rejected: reqs.filter((r) => r.status === 'Rejected').length,
        totalDaysApproved: reqs
          .filter((r) => r.status === 'Approved')
          .reduce((s, r) => s + r.days, 0),
      };
    });

    const leaveStatsByTeam = state.teams.map((t) => {
      const reqs = state.leaveRequests.filter((l) => l.teamId === t.id);
      return {
        teamId: t.id,
        teamName: t.name,
        total: reqs.length,
        approved: reqs.filter((r) => r.status === 'Approved').length,
        pending: reqs.filter((r) => r.status === 'Pending').length,
        rejected: reqs.filter((r) => r.status === 'Rejected').length,
      };
    });

    const upcomingLeaves = state.leaveRequests
      .filter((l) => l.status === 'Approved' && l.endDate >= today)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    const departmentPerformance = state.departments.map((d) => {
      const deptUsers = liveEmployees.filter((r) => r.user.departmentId === d.id);
      const deptReviews = state.performanceReviews.filter((p) =>
        deptUsers.some((m) => m.user.id === p.userId)
      );
      const avgRating = deptReviews.length
        ? Number((deptReviews.reduce((s, p) => s + p.rating, 0) / deptReviews.length).toFixed(2))
        : 4.5;
      const presentCount = deptUsers.filter(
        (m) => m.currentStatus === 'working' || m.currentStatus === 'checked_out'
      ).length;
      const attendanceRate = deptUsers.length
        ? Math.round((presentCount / deptUsers.length) * 100)
        : 100;
      const totalTodayHours = Number(
        deptUsers.reduce((s, m) => s + m.todayHours, 0).toFixed(2)
      );
      return {
        departmentId: d.id,
        departmentName: d.name,
        headName: d.headName,
        headcount: deptUsers.length,
        presentCount,
        attendanceRate,
        avgRating,
        totalTodayHours,
      };
    });

    res.json({
      overview,
      liveEmployees,
      employees: allUsersPublic,
      departments: state.departments,
      teams: teamDetails,
      shifts: state.shifts,
      leaveRequests: [...state.leaveRequests].sort((a, b) =>
        b.requestDate.localeCompare(a.requestDate)
      ),
      upcomingLeaves,
      leaveStatsByDept,
      leaveStatsByTeam,
      departmentPerformance,
      analytics: {
        dailySeries,
        lateCheckIns,
        earlyCheckOuts,
        absenceReports,
      },
      holidays: [...state.holidays].sort((a, b) => a.date.localeCompare(b.date)),
      announcements: [...state.announcements].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
      performanceReviews: state.performanceReviews,
      activityLogs: state.activityLogs.slice(0, 80),
    });
  });

  // Add Employee
  app.post('/api/manager/employees', requireAuth, requireRole('manager'), (req, res) => {
    const state = store.getState();
    const body = req.body as {
      name?: string;
      email?: string;
      phone?: string;
      role?: UserRole;
      departmentId?: string;
      teamId?: string | null;
      supervisorId?: string | null;
      designation?: string;
      shiftId?: string;
      dateOfJoining?: string;
      location?: string;
      password?: string;
    };

    if (!body.name?.trim() || !body.email?.trim() || !body.designation?.trim()) {
      res.status(400).json({ error: 'Name, email, and designation are required.' });
      return;
    }

    const emailNormalized = body.email.trim().toLowerCase();
    if (state.users.some((u) => u.email.toLowerCase() === emailNormalized)) {
      res.status(400).json({ error: 'An employee with this email already exists.' });
      return;
    }

    const role: UserRole =
      body.role && ['employee', 'supervisor', 'manager'].includes(body.role)
        ? body.role
        : 'employee';

    const prefix = role === 'manager' ? 'NX-MGR' : role === 'supervisor' ? 'NX-SUP' : 'NX-EMP';
    const nextNum = 100 + state.users.length + 1;
    const employeeId = `${prefix}-${nextNum}`;

    // Auto-derive supervisor from team if teamId chosen and supervisorId omitted
    let supervisorId = body.supervisorId || null;
    if (!supervisorId && body.teamId) {
      const team = state.teams.find((t) => t.id === body.teamId);
      if (team) supervisorId = team.supervisorId;
    }

    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      employeeId,
      name: body.name.trim(),
      email: emailNormalized,
      phone: body.phone?.trim() || '+1 (415) 890-0000',
      passwordHash: hashPassword(body.password?.trim() || 'Nexora@2026'),
      role,
      departmentId: body.departmentId || state.departments[0]?.id || 'dept-eng',
      teamId: body.teamId || null,
      supervisorId,
      designation: body.designation.trim(),
      shiftId: body.shiftId || state.shifts[0]?.id || 'shift-general',
      dateOfJoining: body.dateOfJoining || toDateStr(new Date()),
      employmentStatus: 'Active',
      location: body.location?.trim() || 'San Francisco HQ',
      emergencyContact: 'Pending HR update',
      leaveBalance: normalizeLeaveBalance({
        casual: { total: 12, used: 0 },
        sick: { total: 10, used: 0 },
        paid: { total: 15, used: 0 },
        emergency: { total: 5, used: 0 },
      }),
    };

    state.users.push(newUser);
    store.addNotification(
      newUser.id,
      'Welcome to Nexora Technologies',
      `Your ${role} portal account (${newUser.employeeId}) is now active.`,
      'system'
    );
    store.addActivity(req.authUser!, 'Created Employee Record', `${newUser.name} (${newUser.employeeId})`);
    store.saveAndEmit('directory');

    res.status(201).json({ employee: store.toPublicUser(newUser) });
  });

  // Update Employee
  app.patch('/api/manager/employees/:id', requireAuth, requireRole('manager'), (req, res) => {
    const target = store.findUserById(req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    const body = req.body as Partial<StoredUser>;
    if (body.name !== undefined) target.name = body.name.trim();
    if (body.phone !== undefined) target.phone = body.phone.trim();
    if (body.designation !== undefined) target.designation = body.designation.trim();
    if (body.departmentId !== undefined) target.departmentId = body.departmentId;
    if (body.teamId !== undefined) target.teamId = body.teamId;
    if (body.supervisorId !== undefined) target.supervisorId = body.supervisorId;
    if (body.shiftId !== undefined) target.shiftId = body.shiftId;
    if (body.location !== undefined) target.location = body.location.trim();
    if (body.role !== undefined && ['employee', 'supervisor', 'manager'].includes(body.role)) {
      target.role = body.role;
    }
    if (
      body.employmentStatus !== undefined &&
      (body.employmentStatus === 'Active' || body.employmentStatus === 'Inactive')
    ) {
      target.employmentStatus = body.employmentStatus;
    }

    store.addActivity(
      req.authUser!,
      'Updated Employee Record',
      `${target.name} (${target.employeeId}) · ${target.employmentStatus}`
    );
    store.saveAndEmit('directory');
    res.json({ employee: store.toPublicUser(target) });
  });

  // Departments CRUD
  app.post('/api/manager/departments', requireAuth, requireRole('manager'), (req, res) => {
    const { name, code, headName, description } = req.body as {
      name?: string;
      code?: string;
      headName?: string;
      description?: string;
    };
    if (!name?.trim() || !code?.trim()) {
      res.status(400).json({ error: 'Department name and code are required.' });
      return;
    }
    const state = store.getState();
    const dept = {
      id: `dept-${crypto.randomUUID().slice(0, 6)}`,
      name: name.trim(),
      code: code.trim().toUpperCase(),
      headName: headName?.trim() || 'Executive Leadership',
      description: description?.trim() || '',
      createdAt: new Date().toISOString(),
    };
    state.departments.push(dept);
    store.addActivity(req.authUser!, 'Created Department', `${dept.name} (${dept.code})`);
    store.saveAndEmit('directory');
    res.status(201).json({ department: dept });
  });

  // Teams CRUD & Assignment
  app.post('/api/manager/teams', requireAuth, requireRole('manager'), (req, res) => {
    const { name, departmentId, supervisorId, description } = req.body as {
      name?: string;
      departmentId?: string;
      supervisorId?: string;
      description?: string;
    };
    if (!name?.trim() || !departmentId || !supervisorId) {
      res.status(400).json({ error: 'Team name, department, and supervisor are required.' });
      return;
    }
    const state = store.getState();
    const team = {
      id: `team-${crypto.randomUUID().slice(0, 6)}`,
      name: name.trim(),
      departmentId,
      supervisorId,
      description: description?.trim() || '',
      createdAt: new Date().toISOString(),
    };
    state.teams.push(team);
    const sup = store.findUserById(supervisorId);
    if (sup) {
      sup.teamId = team.id;
    }
    store.addActivity(req.authUser!, 'Created Team', team.name);
    store.saveAndEmit('directory');
    res.status(201).json({ team });
  });

  app.patch('/api/manager/teams/:id', requireAuth, requireRole('manager'), (req, res) => {
    const state = store.getState();
    const team = state.teams.find((t) => t.id === req.params.id);
    if (!team) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }
    const { supervisorId, memberIds, name, departmentId } = req.body as {
      supervisorId?: string;
      memberIds?: string[];
      name?: string;
      departmentId?: string;
    };

    if (name?.trim()) team.name = name.trim();
    if (departmentId) team.departmentId = departmentId;
    if (supervisorId) {
      team.supervisorId = supervisorId;
      const sup = store.findUserById(supervisorId);
      if (sup) sup.teamId = team.id;
      // Update existing team members' supervisorId
      for (const u of state.users) {
        if (u.teamId === team.id && u.id !== supervisorId) {
          u.supervisorId = supervisorId;
        }
      }
    }
    if (Array.isArray(memberIds)) {
      for (const uid of memberIds) {
        const u = store.findUserById(uid);
        if (u) {
          u.teamId = team.id;
          u.departmentId = team.departmentId;
          if (u.id !== team.supervisorId) {
            u.supervisorId = team.supervisorId;
          }
        }
      }
    }

    store.addActivity(req.authUser!, 'Updated Team Assignment', team.name);
    store.saveAndEmit('directory');
    res.json({ team });
  });

  // Shifts Management
  app.post('/api/manager/shifts', requireAuth, requireRole('manager'), (req, res) => {
    const { name, startTime, endTime, graceMinutes } = req.body as {
      name?: string;
      startTime?: string;
      endTime?: string;
      graceMinutes?: number;
    };
    if (!name?.trim() || !startTime || !endTime) {
      res.status(400).json({ error: 'Shift name, start time, and end time are required.' });
      return;
    }
    const state = store.getState();
    const shift = {
      id: `shift-${crypto.randomUUID().slice(0, 6)}`,
      name: name.trim(),
      startTime,
      endTime,
      graceMinutes: Number(graceMinutes ?? 15),
      workDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    };
    state.shifts.push(shift);
    store.addActivity(req.authUser!, 'Created Shift', `${shift.name} (${startTime}–${endTime})`);
    store.saveAndEmit('shift');
    res.status(201).json({ shift });
  });

  // Holidays Management (Supervisor & Manager upload endpoint + Manager legacy endpoints)
  app.post(
    '/api/holidays',
    requireAuth,
    requireRole('supervisor', 'manager'),
    (req, res) => {
      const { name, date, type, description } = req.body as {
        name?: string;
        date?: string;
        type?: 'Public Holiday' | 'Company Holiday' | 'Optional Holiday';
        description?: string;
      };
      const result = store.createHoliday(req.authUser!, {
        name: name || '',
        date: date || '',
        type,
        description,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({ holiday: result.holiday });
    }
  );

  app.post('/api/manager/holidays', requireAuth, requireRole('manager'), (req, res) => {
    const { name, date, type, description } = req.body as {
      name?: string;
      date?: string;
      type?: 'Public Holiday' | 'Company Holiday' | 'Optional Holiday';
      description?: string;
    };
    const result = store.createHoliday(req.authUser!, {
      name: name || '',
      date: date || '',
      type,
      description,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ holiday: result.holiday });
  });

  app.delete('/api/manager/holidays/:id', requireAuth, requireRole('manager'), (req, res) => {
    const state = store.getState();
    const before = state.holidays.length;
    state.holidays = state.holidays.filter((h) => h.id !== req.params.id);
    if (state.holidays.length === before) {
      res.status(404).json({ error: 'Holiday not found.' });
      return;
    }
    store.saveAndEmit('holiday');
    res.json({ ok: true });
  });

  // Announcements Management
  app.post('/api/manager/announcements', requireAuth, requireRole('manager'), (req, res) => {
    const { title, content, category, pinned } = req.body as {
      title?: string;
      content?: string;
      category?: 'Policy' | 'General' | 'HR Update' | 'Event';
      pinned?: boolean;
    };
    if (!title?.trim() || !content?.trim()) {
      res.status(400).json({ error: 'Announcement title and content are required.' });
      return;
    }
    const state = store.getState();
    const announcement = {
      id: `ann-${crypto.randomUUID().slice(0, 6)}`,
      title: title.trim(),
      content: content.trim(),
      category: category || 'General',
      authorName: req.authUser!.name,
      authorRole: req.authUser!.role,
      createdAt: new Date().toISOString(),
      pinned: Boolean(pinned),
    };
    state.announcements.unshift(announcement);

    // Notify active personnel
    for (const u of state.users) {
      if (u.employmentStatus === 'Active' && u.id !== req.authUser!.id) {
        store.addNotification(u.id, `Announcement: ${announcement.title}`, content.trim().slice(0, 120), 'announcement');
      }
    }

    store.addActivity(req.authUser!, 'Published Announcement', announcement.title);
    store.saveAndEmit('announcement');
    res.status(201).json({ announcement });
  });

  // Performance Tracking
  app.post(
    '/api/performance',
    requireAuth,
    requireRole('supervisor', 'manager'),
    (req, res) => {
      const { userId, period, rating, attendanceScore, goalsCompleted, goalsTotal, summary } =
        req.body as {
          userId?: string;
          period?: string;
          rating?: number;
          attendanceScore?: number;
          goalsCompleted?: number;
          goalsTotal?: number;
          summary?: string;
        };

      if (!userId || !period?.trim() || !summary?.trim()) {
        res.status(400).json({ error: 'Employee, review period, and summary are required.' });
        return;
      }
      const target = store.findUserById(userId);
      if (!target) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }
      if (req.authUser!.role === 'supervisor' && target.supervisorId !== req.authUser!.id) {
        res.status(403).json({ error: 'Supervisors can only review members of their own team.' });
        return;
      }

      const state = store.getState();
      const review = {
        id: `perf-${crypto.randomUUID().slice(0, 6)}`,
        userId,
        reviewerId: req.authUser!.id,
        reviewerName: req.authUser!.name,
        period: period.trim(),
        rating: Math.min(5, Math.max(1, Number(rating ?? 4.5))),
        attendanceScore: Math.min(100, Math.max(0, Number(attendanceScore ?? 95))),
        goalsCompleted: Number(goalsCompleted ?? 8),
        goalsTotal: Math.max(1, Number(goalsTotal ?? 10)),
        summary: summary.trim(),
        updatedAt: new Date().toISOString(),
      };
      state.performanceReviews.unshift(review);
      store.addNotification(
        userId,
        'Performance Review Updated',
        `${req.authUser!.name} published your ${review.period} review (${review.rating}/5.0).`,
        'system'
      );
      store.addActivity(req.authUser!, 'Submitted Performance Review', `${target.name} (${review.period})`);
      store.saveAndEmit('performance');
      res.status(201).json({ review });
    }
  );

  // Vite / Static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nexora Technologies EMS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
