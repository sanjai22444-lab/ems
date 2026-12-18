import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Building2,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch, loginWithPortal, setStoredToken } from '../lib/api';
import type { UserPublic, UserRole } from '../types/ems';
import { NexoraLogo } from './Brand';

interface LoginPortalProps {
  onSuccess: (user: UserPublic) => void;
}

const PORTAL_INFO: Record<
  UserRole,
  {
    title: string;
    subtitle: string;
    demoEmail: string;
    demoId: string;
    demoName: string;
    Icon: typeof Users;
    capabilities: string[];
  }
> = {
  employee: {
    title: 'Employee Login',
    subtitle: 'Personal attendance, time tracker, check-in/out, and leave management',
    demoEmail: 'hannah.brooks@nexora.tech',
    demoId: 'NX-EMP-201',
    demoName: 'Hannah Brooks (Senior Software Engineer)',
    Icon: UserCheck,
    capabilities: [
      'Check In & Check Out with live working hours timer',
      'Track project tasks in the Time Tracker & view Attendance Records',
      'Apply for Leave, check balances, upcoming & past leaves',
    ],
  },
  supervisor: {
    title: 'Supervisor Login',
    subtitle: 'Team attendance monitoring, leave approvals, and upload leave controls',
    demoEmail: 'marcus.chen@nexora.tech',
    demoId: 'NX-SUP-101',
    demoName: 'Marcus Chen (Core Platform Lead)',
    Icon: Users,
    capabilities: [
      'Monitor real-time team availability, check-in/out & working hours',
      'Approve or reject direct reports’ leave requests with notifications',
      'Upload Leave entries exclusively for assigned team members',
    ],
  },
  manager: {
    title: 'Manager Login',
    subtitle: 'Company-wide analytics, employee directory, departments & reports',
    demoEmail: 'claire.vance@nexora.tech',
    demoId: 'NX-MGR-001',
    demoName: 'Claire Vance (VP of Operations)',
    Icon: Building2,
    capabilities: [
      'Real-time visibility across all departments, teams & leaders',
      'Add, edit, assign, and deactivate company personnel',
      'Export attendance, leave, and working hour reports (Excel/PDF)',
    ],
  },
};

export function LoginPortal({ onSuccess }: LoginPortalProps) {
  const [portalRole, setPortalRole] = useState<UserRole>('employee');
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot' | 'reset'>('login');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [issuedCodeHint, setIssuedCodeHint] = useState<string | null>(null);

  // Employee Signup state
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupDesignation, setSignupDesignation] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupDeptId, setSignupDeptId] = useState('dept-eng');
  const [signupPassword, setSignupPassword] = useState('');
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ departments: Array<{ id: string; name: string }> }>('/api/auth/departments')
      .then((res) => {
        setDepartments(res.departments);
        if (res.departments[0]) setSignupDeptId(res.departments[0].id);
      })
      .catch(() => {});
  }, []);

  const activePortal = PORTAL_INFO[portalRole];
  const PortalIcon = activePortal.Icon;

  const handlePortalSwitch = (role: UserRole) => {
    setPortalRole(role);
    setMode('login');
    setError(null);
    setNotice(null);
    setIssuedCodeHint(null);
  };

  const fillDemoCredentials = () => {
    setIdentifier(activePortal.demoEmail);
    setPassword('Nexora@2026');
    setError(null);
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!identifier.trim() || !password) {
      setError('Please enter your work email or Employee ID and password.');
      return;
    }
    setLoading(true);
    try {
      const res = await loginWithPortal({
        identifier: identifier.trim(),
        password,
        portalRole,
      });
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!signupName.trim() || !signupEmail.trim() || signupPassword.length < 8) {
      setError('Enter your full name, work email, and a password of at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserPublic }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: signupName.trim(),
          email: signupEmail.trim(),
          password: signupPassword,
          phone: signupPhone.trim(),
          departmentId: signupDeptId,
          designation: signupDesignation.trim() || 'Software Engineer',
        }),
      });
      setStoredToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create employee account.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!identifier.trim()) {
      setError('Enter your registered Email or Employee ID.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        message: string;
        verificationCode: string;
      }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), portalRole }),
      });
      setIssuedCodeHint(res.verificationCode);
      setNotice(res.message);
      setMode('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request password reset.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!resetCode.trim() || newPassword.length < 8) {
      setError('Enter the 6-digit verification code and a new password (min 8 characters).');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          identifier: identifier.trim(),
          portalRole,
          code: resetCode.trim(),
          newPassword,
        }),
      });
      setNotice(res.message);
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setIssuedCodeHint(null);
      setMode('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Architectural Brand Column */}
      <div className="lg:w-[46%] bg-[#0F294A] text-white flex flex-col justify-between relative overflow-hidden p-8 lg:p-12">
        <img
          src="/src/assets/images/basileus_hq_lobby_1797568516608.jpg"
          alt="Nexora Technologies Headquarters"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#09192F] via-[#0F294A]/85 to-[#0F294A]/75" />

        <div className="relative z-10 flex items-center justify-between">
          <NexoraLogo light />
          <span className="text-xs text-slate-300 font-medium">Enterprise Workforce Suite</span>
        </div>

        <div className="relative z-10 my-10 lg:my-0 space-y-6 max-w-lg">
          <div className="space-y-3">
            <p className="text-xs font-medium tracking-wide text-blue-300">
              Role-Based Access Control · Live Workforce Telemetry
            </p>
            <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              Unified attendance, time tracking, and leave governance.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Sign in through your designated portal. Each role operates with strictly scoped
              permissions synchronized in real time across Nexora Technologies.
            </p>
          </div>

          <div className="border-t border-white/15 pt-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <PortalIcon className="w-4 h-4 text-blue-300 shrink-0" />
              <span>{activePortal.title} Scope</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-200">
              {activePortal.capabilities.map((cap) => (
                <li key={cap} className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-300 shrink-0 mt-0.5" />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 border-t border-white/10 pt-4">
          <span>© 2026 Nexora Technologies Inc.</span>
          <span>San Francisco · Austin · New York</span>
        </div>
      </div>

      {/* Right Authentication Form Column */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md space-y-6">
          {/* 3 Separate Role Portal Tabs */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600">
              Select Login Portal
            </label>
            <div
              className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/70 rounded-xl"
              role="tablist"
              aria-label="Role login portals"
            >
              {(['employee', 'supervisor', 'manager'] as UserRole[]).map((role) => {
                const active = portalRole === role;
                const label = role.charAt(0).toUpperCase() + role.slice(1);
                return (
                  <button
                    key={role}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handlePortalSwitch(role)}
                    className={`py-2.5 px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#0F294A] text-white shadow-sm'
                        : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-6">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {mode === 'login'
                    ? activePortal.title
                    : mode === 'signup'
                    ? 'Nexora Employee Sign Up'
                    : mode === 'forgot'
                    ? 'Reset Password'
                    : 'Enter Verification Code'}
                </h2>
                <span className="text-xs font-mono text-slate-500">
                  {portalRole.toUpperCase()} PORTAL
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {mode === 'signup'
                  ? 'Register a new Nexora Technologies Employee account'
                  : activePortal.subtitle}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900"
              >
                <p className="font-medium">{notice}</p>
                {issuedCodeHint && (
                  <p className="mt-1 font-mono text-xs">
                    Verification Code: <strong>{issuedCodeHint}</strong>
                  </p>
                )}
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-identifier"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Work Email or Employee ID
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-identifier"
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={activePortal.demoEmail}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
                      autoComplete="username"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError(null);
                        setNotice(null);
                      }}
                      className="text-xs font-medium text-[#1E3A8A] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
                      autoComplete="current-password"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#0F294A] hover:bg-[#163864] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Authenticating...' : `Sign In to ${activePortal.title}`}
                </button>

                {portalRole === 'employee' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError(null);
                      setNotice(null);
                    }}
                    className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>New to Nexora Technologies? Create Employee Account</span>
                  </button>
                )}
              </form>
            )}

            {mode === 'signup' && (
              <form onSubmit={handleSignup} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Full Name</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      required
                      type="text"
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      placeholder="Jordan Blake"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Work Email</label>
                  <input
                    required
                    type="email"
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    placeholder="jordan.blake@nexora.tech"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">Department</label>
                    <select
                      value={signupDeptId}
                      onChange={(e) => setSignupDeptId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">Designation</label>
                    <input
                      type="text"
                      value={signupDesignation}
                      onChange={(e) => setSignupDesignation(e.target.value)}
                      placeholder="Software Engineer"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">Phone</label>
                    <input
                      type="text"
                      value={signupPhone}
                      onChange={(e) => setSignupPhone(e.target.value)}
                      placeholder="+1 (415) 890-4900"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">
                      Password (8+ chars)
                    </label>
                    <input
                      required
                      type="password"
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Create password"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#0F294A] hover:bg-[#163864] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  {loading ? 'Creating Account...' : 'Create Nexora Employee Account'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Employee Login</span>
                </button>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="forgot-identifier"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Registered Email or Employee ID ({portalRole})
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="forgot-identifier"
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={activePortal.demoEmail}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#0F294A] hover:bg-[#163864] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Generating Code...' : 'Send Reset Verification Code'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setNotice(null);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to {activePortal.title}</span>
                </button>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleResetSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-code"
                    className="block text-xs font-medium text-slate-700"
                  >
                    6-Digit Verification Code
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="reset-code"
                      type="text"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="6-digit code"
                      className="w-full pl-9 pr-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="new-password"
                    className="block text-xs font-medium text-slate-700"
                  >
                    New Password (min 8 characters)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="new-password"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#0F294A] hover:bg-[#163864] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Updating Password...' : 'Confirm Password Reset'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Return to Sign In</span>
                </button>
              </form>
            )}

            {/* Quick Demo Account Helper */}
            {mode === 'login' && (
              <div className="border-t border-slate-200 pt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-600">
                    <p className="font-semibold text-slate-800">{activePortal.demoName}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {activePortal.demoEmail} · {activePortal.demoId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={fillDemoCredentials}
                    className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Fill Credentials
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  Demo password: <span className="font-mono text-slate-600">Nexora@2026</span> ·
                  Role isolation is enforced on sign-in.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
