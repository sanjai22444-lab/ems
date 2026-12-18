import { useState, type ReactNode } from 'react';
import {
  Bell,
  Briefcase,
  CheckCheck,
  Clock,
  FileSpreadsheet,
  FolderOpen,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  Plane,
  Timer,
  TrendingUp,
  UserCircle,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { AppNotification, UserPublic } from '../types/ems';
import { NexoraLogo, UserAvatar } from './Brand';

export type TopSectionId = 'my-space' | 'team' | 'organization';
export type SecondaryNavId = 'overview' | 'dashboard' | 'calendar' | 'delegation';
export type SidebarItemId =
  | 'home'
  | 'leave-tracker'
  | 'time-tracker'
  | 'attendance'
  | 'performance'
  | 'files'
  | 'travel'
  | 'more'
  | 'reports';

export type MainTabId =
  | 'activities'
  | 'feeds'
  | 'profile'
  | 'approvals'
  | 'leave'
  | 'attendance'
  | 'time-logs'
  | 'timesheets'
  | 'jobs'
  | 'files'
  | 'cases'
  | 'goals'
  | 'feedback';

export interface SidebarNavConfig {
  id: SidebarItemId;
  label: string;
  Icon: LucideIcon;
  badgeCount?: number;
}

export const MAIN_DASHBOARD_TABS: Array<{ id: MainTabId; label: string }> = [
  { id: 'activities', label: 'Activities' },
  { id: 'feeds', label: 'Feeds' },
  { id: 'profile', label: 'Profile' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'leave', label: 'Leave' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'time-logs', label: 'Time Logs' },
  { id: 'timesheets', label: 'Timesheets' },
  { id: 'jobs', label: 'Jobs' },
  { id: 'files', label: 'Files' },
  { id: 'cases', label: 'Cases' },
  { id: 'goals', label: 'Goals' },
  { id: 'feedback', label: 'Feedback' },
];

export const SECONDARY_NAV_ITEMS: Array<{ id: SecondaryNavId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'delegation', label: 'Delegation' },
];

interface AppShellProps {
  user: UserPublic;
  topSection: TopSectionId;
  onSelectTopSection: (id: TopSectionId) => void;
  secondaryNav: SecondaryNavId;
  onSelectSecondaryNav: (id: SecondaryNavId) => void;
  sidebarItem: SidebarItemId;
  onSelectSidebarItem: (id: SidebarItemId) => void;
  mainTab: MainTabId;
  onSelectMainTab: (id: MainTabId) => void;
  pendingApprovalCount?: number;
  notifications: AppNotification[];
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onLogout: () => void;
  children: ReactNode;
}

export function AppShell({
  user,
  topSection,
  onSelectTopSection,
  secondaryNav,
  onSelectSecondaryNav,
  sidebarItem,
  onSelectSidebarItem,
  mainTab,
  onSelectMainTab,
  pendingApprovalCount = 0,
  notifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onLogout,
  children,
}: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const sidebarItems: SidebarNavConfig[] = [
    { id: 'home', label: 'Home', Icon: Home },
    {
      id: 'leave-tracker',
      label: 'Leave Tracker',
      Icon: Plane,
      badgeCount: pendingApprovalCount > 0 ? pendingApprovalCount : undefined,
    },
    { id: 'time-tracker', label: 'Time Tracker', Icon: Timer },
    { id: 'attendance', label: 'Attendance', Icon: Clock },
    { id: 'performance', label: 'Performance', Icon: TrendingUp },
    { id: 'files', label: 'Files', Icon: FolderOpen },
    { id: 'travel', label: 'Travel', Icon: Briefcase },
    { id: 'more', label: 'More', Icon: LayoutGrid },
    { id: 'reports', label: 'Reports', Icon: FileSpreadsheet },
  ];

  const topNavItems: Array<{ id: TopSectionId; label: string }> = [
    { id: 'my-space', label: 'My Space' },
    { id: 'team', label: 'Team' },
    { id: 'organization', label: 'Organization' },
  ];

  return (
    <div className="min-h-screen bg-[#F3F5F8] flex flex-col">
      {/* 1. Top Navy Navigation Bar */}
      <header className="h-14 bg-[#0B1E36] text-white px-4 lg:px-5 flex items-center justify-between gap-4 sticky top-0 z-40 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-6 min-w-0">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((prev) => !prev)}
              className="lg:hidden p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Toggle sidebar navigation"
            >
              {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectTopSection('my-space');
                onSelectSidebarItem('home');
              }}
              className="cursor-pointer shrink-0"
            >
              <NexoraLogo light />
            </button>
          </div>

          <nav className="hidden md:flex items-center gap-1" aria-label="Workspace scope">
            {topNavItems.map((item) => {
              const active = topSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTopSection(item.id)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#1D4ED8] text-white'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden xl:inline text-xs font-medium text-slate-300 whitespace-nowrap pr-2 border-r border-white/15">
            Nexora Technologies
          </span>

          {/* Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              className="relative p-2 rounded-md text-slate-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Open notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#2563EB] text-white text-[10px] font-mono font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white text-slate-900 border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="font-display text-sm font-semibold text-slate-900">
                      Notifications ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllNotificationsRead}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Mark all read</span>
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No notifications yet.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.read) onMarkNotificationRead(n.id);
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                            n.read ? 'bg-white' : 'bg-blue-50/40'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                            {!n.read && (
                              <span className="text-[10px] font-semibold text-[#2563EB] shrink-0">
                                New
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                            {n.message}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400 mt-1">
                            {new Date(n.createdAt).toLocaleString()}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* User Profile Icon */}
          <button
            type="button"
            onClick={() => onSelectMainTab('profile')}
            className="flex items-center gap-2 px-2 py-1 rounded-md hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            title={`${user.name} · Profile`}
          >
            <UserAvatar name={user.name} avatarUrl={user.avatarUrl} size="sm" />
            <span className="hidden sm:inline text-xs font-medium text-slate-100 max-w-[130px] truncate">
              {user.name}
            </span>
            <UserCircle className="w-4 h-4 text-slate-300 sm:hidden" />
          </button>

          {/* Logout Button */}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Mobile Sidebar Backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* 3. Fixed Left Vertical Sidebar */}
        <aside
          className={`fixed top-14 bottom-0 left-0 z-30 w-56 bg-[#0F294A] text-slate-200 flex flex-col transition-transform duration-200 lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:translate-x-0 shrink-0 border-r border-white/10 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {/* Mobile top-scope switcher */}
          <div className="md:hidden px-3 py-2.5 border-b border-white/10 flex items-center gap-1">
            {topNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTopSection(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex-1 py-1.5 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap ${
                  topSection === item.id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <nav
            className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1"
            aria-label="Primary sidebar navigation"
          >
            {sidebarItems.map((item) => {
              const Icon = item.Icon;
              const isSelected = sidebarItem === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectSidebarItem(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#2563EB] text-white shadow-xs'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badgeCount !== undefined && item.badgeCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[11px] font-mono tabular-nums rounded bg-white/20 text-white shrink-0">
                      {item.badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="px-3.5 py-3 border-t border-white/10 text-[11px] text-slate-300 space-y-0.5">
            <p className="font-mono text-blue-200 truncate">{user.employeeId}</p>
            <p className="text-slate-400 truncate capitalize">
              {user.role} · {user.departmentName}
            </p>
          </div>
        </aside>

        {/* Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* 2. Secondary Horizontal Navigation Bar */}
          <div className="bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 overflow-x-auto">
            <nav className="flex items-center gap-6" aria-label="Secondary navigation">
              {SECONDARY_NAV_ITEMS.map((item) => {
                const active = secondaryNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectSecondaryNav(item.id)}
                    className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'border-[#2563EB] text-[#1D4ED8] font-semibold'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap shrink-0">
              {user.departmentName} · {user.shiftName}
            </span>
          </div>

          {/* 4. Main Dashboard Navigation (13-tab horizontal menu) */}
          <div className="bg-white border-b border-slate-200 px-4 sm:px-6 overflow-x-auto">
            <nav className="flex items-center gap-1" aria-label="Main dashboard navigation">
              {MAIN_DASHBOARD_TABS.map((tab) => {
                const active = mainTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelectMainTab(tab.id)}
                    className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'border-[#2563EB] text-[#1D4ED8] bg-blue-50/40 font-semibold'
                        : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* 5. Main Page Content */}
          <main className="flex-1 p-4 sm:p-5 lg:p-6 max-w-[1440px] w-full mx-auto">
            {children}
          </main>

          <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 py-3 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>© {new Date().getFullYear()} Nexora Technologies · Employee Management System</span>
            <span>San Francisco · Austin · New York</span>
          </footer>
        </div>
      </div>
    </div>
  );
}
