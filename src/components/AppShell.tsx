import { useEffect, useState, type ReactNode } from 'react';
import {
  Bell,
  BookOpen,
  Bot,
  CalendarDays,
  CheckCheck,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileText,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { ROLE_LABELS, type AppNotification, type UserPublic, type UserRole } from '../shared/types.js';
import { apiFetch, cn, setAuthToken } from '../lib/api.js';
import { useToast } from './ToastContext.js';

export type NavRoute =
  | 'dashboard'
  | 'assistant'
  | 'workflows'
  | 'leave'
  | 'expenses'
  | 'policies'
  | 'directory'
  | 'approvals'
  | 'documents'
  | 'audit'
  | 'settings';

interface NavItem {
  id: NavRoute;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: UserRole[];
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'assistant', label: 'AI Assistant', icon: Bot },
  { id: 'workflows', label: 'Agent Workflows', icon: GitBranch },
  { id: 'leave', label: 'Leave', icon: CalendarDays },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'policies', label: 'Policy Library', icon: BookOpen },
  { id: 'directory', label: 'Team Directory', icon: Users },
  { id: 'approvals', label: 'Approvals', icon: CheckSquare, roles: ['manager', 'hr_admin'] },
  { id: 'documents', label: 'Knowledge Base', icon: FileText, roles: ['hr_admin'] },
  { id: 'audit', label: 'Audit Log', icon: ShieldCheck, roles: ['manager', 'hr_admin'] },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const DEMO_SWITCH_ROLES: { role: UserRole; label: string; email: string }[] = [
  { role: 'employee', label: 'Employee', email: 'employee@enterprisepilot.ai' },
  { role: 'manager', label: 'Manager', email: 'manager@enterprisepilot.ai' },
  { role: 'hr_admin', label: 'HR Admin', email: 'hr@enterprisepilot.ai' },
];

interface AppShellProps {
  user: UserPublic;
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onSwitchUser: (user: UserPublic) => void;
  onLogout: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  children: ReactNode;
}

export function AppShell({
  user,
  activeRoute,
  onNavigate,
  onSwitchUser,
  onLogout,
  theme,
  onToggleTheme,
  children,
}: AppShellProps) {
  const { pushToast } = useToast();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [switchingRole, setSwitchingRole] = useState<UserRole | null>(null);

  const visibleNav = NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(user.role));
  const currentNav = visibleNav.find((n) => n.id === activeRoute) ?? visibleNav[0];

  const loadNotifications = async () => {
    try {
      const data = await apiFetch<{ notifications: AppNotification[]; unreadCount: number }>(
        '/api/notifications',
      );
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // Ignore silent polling errors
    }
  };

  useEffect(() => {
    void loadNotifications();
    const timer = setInterval(() => void loadNotifications(), 15000);
    return () => clearInterval(timer);
  }, [user.id, activeRoute]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const markRead = async (id: string, linkTo?: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    await loadNotifications();
    setNotifOpen(false);
    if (linkTo && visibleNav.some((n) => n.id === linkTo)) {
      onNavigate(linkTo as NavRoute);
    }
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await loadNotifications();
  };

  const filteredRoutes = visibleNav.filter((n) =>
    n.label.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const handleSwitchDemoRole = async (email: string, role: UserRole) => {
    if (role === user.role || switchingRole) return;
    setSwitchingRole(role);
    try {
      const res = await apiFetch<{ user: UserPublic; token?: string }>('/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (res.token) setAuthToken(res.token);
      onSwitchUser(res.user);
      pushToast({
        title: `Switched to ${ROLE_LABELS[res.user.role]}`,
        description: `Signed in as ${res.user.name}`,
        variant: 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Role switch failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setSwitchingRole(null);
    }
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-transform duration-200 lg:static',
          collapsed ? 'w-[68px]' : 'w-[248px]',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-[var(--border-hairline)] px-4">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex min-w-0 items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--accent-primary)] text-xs font-bold text-white">
              EP
            </div>
            {!collapsed && (
              <span className="truncate font-semibold tracking-tight text-sm">
                EnterprisePilot AI
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] lg:inline-flex"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Primary navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setMobileOpen(false);
                }}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]',
                  active
                    ? 'bg-[var(--accent-subtle)] text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                  collapsed && 'justify-center px-0',
                )}
                title={collapsed ? item.label : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[var(--border-hairline)] p-3">
          {!collapsed && (
            <>
              <div className="mb-2.5 space-y-0.5 px-2">
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">{user.name}</p>
                <p className="truncate text-[11px] text-[var(--text-muted)]">
                  {ROLE_LABELS[user.role]} · {user.department}
                </p>
              </div>
              <div className="mb-2.5 px-1">
                <p className="mb-1 px-1 text-[10px] font-medium text-[var(--text-muted)]">
                  Quick Role Switch
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {DEMO_SWITCH_ROLES.map((item) => {
                    const isActive = user.role === item.role;
                    return (
                      <button
                        key={item.role}
                        type="button"
                        disabled={switchingRole !== null}
                        onClick={() => void handleSwitchDemoRole(item.email, item.role)}
                        className={cn(
                          'rounded-md border px-1.5 py-1 text-[10px] font-medium transition-colors',
                          isActive
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-subtle)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                        )}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={onLogout}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
              collapsed && 'justify-center px-0',
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/90 px-4 backdrop-blur-md lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm whitespace-nowrap">
              <span className="text-[var(--text-muted)]">Workspace</span>
              <span className="text-[var(--text-muted)]">/</span>
              <span className="font-semibold text-[var(--text-primary)]">{currentNav?.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hidden items-center gap-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--accent-primary)] md:inline-flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Jump to view</span>
              <kbd className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[10px]">
                ⌘K
              </kbd>
            </button>

            {/* Notifications popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 font-mono text-[10px] font-semibold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                    <span className="text-xs font-semibold">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllRead()}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
                      >
                        <CheckCheck className="h-3 w-3" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 space-y-1.5 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                        You are all caught up.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => void markRead(n.id, n.linkTo)}
                          className={cn(
                            'block w-full rounded-lg border p-2.5 text-left transition-colors',
                            n.read
                              ? 'border-transparent bg-transparent hover:bg-[var(--bg-subtle)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--accent-primary)]',
                          )}
                        >
                          <p className="text-xs font-semibold text-[var(--text-primary)]">{n.title}</p>
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{n.body}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 p-4 lg:p-6">{children}</main>
      </div>

      {/* Quick Command Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-24"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] pb-2.5">
              <Search className="h-4 w-4 text-[var(--text-muted)]" />
              <input
                autoFocus
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Jump to workspace section…"
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Close quick jump"
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 space-y-1">
              {filteredRoutes.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setSearchOpen(false);
                      setSearchTerm('');
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
