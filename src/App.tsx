import { useCallback, useEffect, useState } from 'react';
import {
  AppShell,
  type MainTabId,
  type SecondaryNavId,
  type SidebarItemId,
  type TopSectionId,
} from './components/AppShell';
import { LoginPortal } from './components/LoginPortal';
import { EmployeeViews, type EmployeeDashboardData } from './components/views/EmployeeViews';
import { ManagerViews, type ManagerDashboardData } from './components/views/ManagerViews';
import { SupervisorViews, type SupervisorDashboardData } from './components/views/SupervisorViews';
import {
  apiFetch,
  getStoredToken,
  setStoredToken,
  subscribeLiveEvents,
} from './lib/api';
import type { UserPublic } from './types/ems';

export default function App() {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [booting, setBooting] = useState(true);

  const [topSection, setTopSection] = useState<TopSectionId>('my-space');
  const [secondaryNav, setSecondaryNav] = useState<SecondaryNavId>('overview');
  const [sidebarItem, setSidebarItem] = useState<SidebarItemId>('home');
  const [mainTab, setMainTab] = useState<MainTabId>('activities');
  const [activeView, setActiveView] = useState<string>('overview');

  const [meData, setMeData] = useState<EmployeeDashboardData | null>(null);
  const [supData, setSupData] = useState<SupervisorDashboardData | null>(null);
  const [mgrData, setMgrData] = useState<ManagerDashboardData | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const resetNavToHome = useCallback(() => {
    setTopSection('my-space');
    setSecondaryNav('overview');
    setSidebarItem('home');
    setMainTab('activities');
    setActiveView('overview');
  }, []);

  const loadRoleDashboards = useCallback(async (currentUser: UserPublic) => {
    setDataError(null);
    try {
      const mePromise = apiFetch<EmployeeDashboardData>('/api/me/dashboard');
      if (currentUser.role === 'manager') {
        const [me, mgr] = await Promise.all([
          mePromise,
          apiFetch<ManagerDashboardData>('/api/manager/dashboard'),
        ]);
        setMeData(me);
        setMgrData(mgr);
        setSupData(null);
      } else if (currentUser.role === 'supervisor') {
        const [me, sup] = await Promise.all([
          mePromise,
          apiFetch<SupervisorDashboardData>('/api/supervisor/dashboard'),
        ]);
        setMeData(me);
        setSupData(sup);
        setMgrData(null);
      } else {
        const me = await mePromise;
        setMeData(me);
        setSupData(null);
        setMgrData(null);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    }
  }, []);

  // Boot session check
  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setBooting(false);
      return;
    }
    apiFetch<{ user: UserPublic }>('/api/auth/me')
      .then(async (res) => {
        setUser(res.user);
        setDataLoading(true);
        await loadRoleDashboards(res.user);
      })
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => {
        setDataLoading(false);
        setBooting(false);
      });
  }, [loadRoleDashboards]);

  // Real-time SSE live updates
  useEffect(() => {
    const token = getStoredToken();
    if (!user || !token) return;
    const unsubscribe = subscribeLiveEvents(token, () => {
      loadRoleDashboards(user);
    });
    return unsubscribe;
  }, [user, loadRoleDashboards]);

  const handleLoginSuccess = async (loggedInUser: UserPublic) => {
    setUser(loggedInUser);
    resetNavToHome();
    setDataLoading(true);
    await loadRoleDashboards(loggedInUser);
    setDataLoading(false);
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setMeData(null);
    setSupData(null);
    setMgrData(null);
    resetNavToHome();
  };

  const handleRefresh = useCallback(async () => {
    if (!user) return;
    await loadRoleDashboards(user);
  }, [user, loadRoleDashboards]);

  const handleMarkNotificationRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await handleRefresh();
  };

  const handleMarkAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await handleRefresh();
  };

  // Top Bar: My Space | Team | Organization
  const handleSelectTopSection = (id: TopSectionId) => {
    setTopSection(id);
    if (id === 'my-space') {
      resetNavToHome();
      return;
    }
    if (id === 'team') {
      if (user?.role === 'supervisor') {
        setSidebarItem('attendance');
        setSecondaryNav('dashboard');
        setMainTab('attendance');
        setActiveView('team-monitor');
      } else if (user?.role === 'manager') {
        setSidebarItem('performance');
        setSecondaryNav('dashboard');
        setMainTab('jobs');
        setActiveView('org');
      } else {
        setSidebarItem('attendance');
        setSecondaryNav('dashboard');
        setMainTab('attendance');
        setActiveView('dashboard');
      }
      return;
    }
    // organization
    if (user?.role === 'manager') {
      setSidebarItem('home');
      setSecondaryNav('dashboard');
      setMainTab('jobs');
      setActiveView('executive');
    } else {
      setSidebarItem('more');
      setSecondaryNav('overview');
      setMainTab('jobs');
      setActiveView('jobs');
    }
  };

  // Secondary Nav: Overview | Dashboard | Calendar | Delegation
  const handleSelectSecondaryNav = (id: SecondaryNavId) => {
    setSecondaryNav(id);
    if (id === 'overview') {
      setSidebarItem('home');
      setMainTab('activities');
      setActiveView('overview');
      return;
    }
    if (id === 'dashboard') {
      setMainTab('attendance');
      if (user?.role === 'supervisor') {
        setSidebarItem('attendance');
        setActiveView('team-monitor');
      } else if (user?.role === 'manager') {
        setSidebarItem('attendance');
        setActiveView('executive');
      } else {
        setSidebarItem('attendance');
        setActiveView('dashboard');
      }
      return;
    }
    if (id === 'calendar') {
      setActiveView('calendar');
      return;
    }
    if (id === 'delegation') {
      setMainTab('approvals');
      setActiveView('delegation');
    }
  };

  // Fixed Left Sidebar: Home, Leave Tracker, Time Tracker, Attendance, Performance, Files, Travel, More, Reports
  const handleSelectSidebarItem = (id: SidebarItemId) => {
    setSidebarItem(id);
    if (id === 'home') {
      setTopSection('my-space');
      setSecondaryNav('overview');
      setMainTab('activities');
      setActiveView('overview');
      return;
    }
    if (id === 'leave-tracker') {
      setMainTab('leave');
      setActiveView(
        user?.role === 'supervisor'
          ? 'my-leave'
          : user?.role === 'manager'
          ? 'leaves'
          : 'leave'
      );
      return;
    }
    if (id === 'time-tracker') {
      setMainTab('time-logs');
      setActiveView('time-tracker');
      return;
    }
    if (id === 'attendance') {
      setMainTab('attendance');
      setActiveView(
        user?.role === 'supervisor'
          ? 'team-monitor'
          : user?.role === 'manager'
          ? 'analytics'
          : 'dashboard'
      );
      return;
    }
    if (id === 'performance') {
      setMainTab('goals');
      setActiveView('performance');
      return;
    }
    if (id === 'files') {
      setMainTab('files');
      setActiveView('files');
      return;
    }
    if (id === 'travel') {
      setActiveView('travel');
      return;
    }
    if (id === 'more') {
      setActiveView(user?.role === 'manager' ? 'operations' : 'more');
      return;
    }
    if (id === 'reports') {
      setActiveView('reports');
    }
  };

  // 13-Tab Main Dashboard Navigation
  const handleSelectMainTab = (id: MainTabId) => {
    setMainTab(id);
    if (id === 'activities') {
      setSidebarItem('home');
      setSecondaryNav('overview');
      setActiveView('overview');
      return;
    }
    if (id === 'feeds') {
      setActiveView('feeds');
      return;
    }
    if (id === 'profile') {
      setActiveView('profile');
      return;
    }
    if (id === 'approvals') {
      setSidebarItem('leave-tracker');
      setActiveView(
        user?.role === 'supervisor'
          ? 'leave-approvals'
          : user?.role === 'manager'
          ? 'leaves'
          : 'approvals'
      );
      return;
    }
    if (id === 'leave') {
      setSidebarItem('leave-tracker');
      setActiveView(
        user?.role === 'supervisor'
          ? 'my-leave'
          : user?.role === 'manager'
          ? 'leaves'
          : 'leave'
      );
      return;
    }
    if (id === 'attendance') {
      setSidebarItem('attendance');
      setActiveView(
        user?.role === 'supervisor'
          ? 'team-monitor'
          : user?.role === 'manager'
          ? 'analytics'
          : 'dashboard'
      );
      return;
    }
    if (id === 'time-logs') {
      setSidebarItem('time-tracker');
      setActiveView('time-tracker');
      return;
    }
    if (id === 'timesheets') {
      setSidebarItem('time-tracker');
      setActiveView('timesheets');
      return;
    }
    if (id === 'jobs') {
      setActiveView(user?.role === 'manager' ? 'directory' : 'jobs');
      return;
    }
    if (id === 'files') {
      setSidebarItem('files');
      setActiveView('files');
      return;
    }
    if (id === 'cases') {
      setActiveView('cases');
      return;
    }
    if (id === 'goals') {
      setSidebarItem('performance');
      setActiveView(user?.role === 'supervisor' ? 'performance' : 'goals');
      return;
    }
    if (id === 'feedback') {
      setSidebarItem('performance');
      setActiveView('feedback');
    }
  };

  // Internal deep links from views (e.g. "View Profile", "My Records", "Executive Dashboard")
  const handleInternalNavigate = (view: string) => {
    setActiveView(view);
    if (view === 'profile') setMainTab('profile');
    else if (view === 'calendar') setSecondaryNav('calendar');
    else if (view === 'my-records' || view === 'attendance' || view === 'dashboard' || view === 'team-monitor' || view === 'analytics' || view === 'executive') {
      setMainTab('attendance');
      setSidebarItem('attendance');
      if (view === 'executive' || view === 'team-monitor' || view === 'dashboard' || view === 'my-records') {
        setSecondaryNav('dashboard');
      }
    } else if (view === 'leave' || view === 'my-leave' || view === 'leaves') {
      setMainTab('leave');
      setSidebarItem('leave-tracker');
    } else if (view === 'leave-approvals') {
      setMainTab('approvals');
      setSidebarItem('leave-tracker');
    } else if (view === 'time-tracker' || view === 'my-time-tracker') {
      setMainTab('time-logs');
      setSidebarItem('time-tracker');
    } else if (view === 'notices' || view === 'my-notices' || view === 'feeds') {
      setMainTab('feeds');
    }
  };

  const pendingApprovalCount =
    user?.role === 'manager'
      ? mgrData?.leaveRequests.filter((l) => l.status === 'Pending').length ?? 0
      : user?.role === 'supervisor'
      ? supData?.leaveRequests.filter((l) => l.status === 'Pending').length ?? 0
      : 0;

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F3F5F8] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#0F294A] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-500">
            Initializing Nexora Technologies EMS...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPortal onSuccess={handleLoginSuccess} />;
  }

  return (
    <AppShell
      user={user}
      topSection={topSection}
      onSelectTopSection={handleSelectTopSection}
      secondaryNav={secondaryNav}
      onSelectSecondaryNav={handleSelectSecondaryNav}
      sidebarItem={sidebarItem}
      onSelectSidebarItem={handleSelectSidebarItem}
      mainTab={mainTab}
      onSelectMainTab={handleSelectMainTab}
      pendingApprovalCount={pendingApprovalCount}
      notifications={meData?.notifications ?? []}
      onMarkNotificationRead={handleMarkNotificationRead}
      onMarkAllNotificationsRead={handleMarkAllRead}
      onLogout={handleLogout}
    >
      {dataError && (
        <div className="mb-4 p-4 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-center justify-between">
          <span>{dataError}</span>
          <button
            type="button"
            onClick={handleRefresh}
            className="underline font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {dataLoading && !meData ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 h-96 rounded-xl bg-white border border-slate-200 animate-pulse" />
          <div className="lg:col-span-8 space-y-4">
            <div className="h-32 rounded-xl bg-white border border-slate-200 animate-pulse" />
            <div className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse" />
            <div className="h-40 rounded-xl bg-white border border-slate-200 animate-pulse" />
          </div>
        </div>
      ) : user.role === 'manager' && mgrData && meData ? (
        <ManagerViews
          activeTab={activeView}
          user={user}
          data={mgrData}
          meData={meData}
          onRefresh={handleRefresh}
          onUserUpdated={setUser}
          onSelectTab={handleInternalNavigate}
        />
      ) : user.role === 'supervisor' && supData && meData ? (
        <SupervisorViews
          activeTab={activeView}
          user={user}
          supData={supData}
          meData={meData}
          onRefresh={handleRefresh}
          onUserUpdated={setUser}
          onSelectTab={handleInternalNavigate}
        />
      ) : meData ? (
        <EmployeeViews
          activeTab={activeView}
          data={meData}
          onRefresh={handleRefresh}
          onUserUpdated={setUser}
          onSelectTab={handleInternalNavigate}
        />
      ) : null}
    </AppShell>
  );
}
