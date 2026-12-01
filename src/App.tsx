import { lazy, Suspense, useEffect, useState } from 'react';
import type { UserPublic } from './shared/types.js';
import { apiFetch, onUnauthorized, setAuthToken } from './lib/api.js';
import { ToastProvider } from './components/ToastContext.js';
import { LoginView } from './components/LoginView.js';
import { AppShell, NAV_ITEMS, type NavRoute } from './components/AppShell.js';
import { AssistantView } from './components/AssistantView.js';
import { LeaveView } from './components/LeaveView.js';
import { ApprovalsView } from './components/ApprovalsView.js';
import { SettingsView } from './components/SettingsView.js';

const DashboardView = lazy(() =>
  import('./components/DashboardView.js').then((m) => ({ default: m.DashboardView })),
);
const DocumentsView = lazy(() =>
  import('./components/DocumentsView.js').then((m) => ({ default: m.DocumentsView })),
);
const AuditView = lazy(() =>
  import('./components/AuditView.js').then((m) => ({ default: m.AuditView })),
);
const PoliciesView = lazy(() =>
  import('./components/PoliciesView.js').then((m) => ({ default: m.PoliciesView })),
);
const ExpensesView = lazy(() =>
  import('./components/ExpensesView.js').then((m) => ({ default: m.ExpensesView })),
);
const DirectoryView = lazy(() =>
  import('./components/DirectoryView.js').then((m) => ({ default: m.DirectoryView })),
);
const WorkflowsView = lazy(() =>
  import('./components/WorkflowsView.js').then((m) => ({ default: m.WorkflowsView })),
);

function getRouteFromLocation(): NavRoute {
  const hash = window.location.hash.replace(/^#\/?/, '') as NavRoute;
  const valid = NAV_ITEMS.some((n) => n.id === hash);
  return valid ? hash : 'dashboard';
}

function ViewFallback() {
  return (
    <div className="space-y-4">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
      <div className="h-64 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeRoute, setActiveRoute] = useState<NavRoute>(getRouteFromLocation);
  const [pendingPrompt, setPendingPrompt] = useState<{ text: string; key: number } | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const stored = localStorage.getItem('ep-theme');
    return stored === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('ep-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onHashChange = () => setActiveRoute(getRouteFromLocation());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const unsubscribe = onUnauthorized(() => setUser(null));
    apiFetch<{ user: UserPublic }>('/api/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => {
        setAuthToken(null);
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
    return unsubscribe;
  }, []);

  const navigate = (route: NavRoute) => {
    window.location.hash = `#/${route}`;
    setActiveRoute(route);
  };

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
      setUser(null);
    }
  };

  // Enforce RBAC if user switches roles or lands on a restricted hash
  const currentNav = NAV_ITEMS.find((n) => n.id === activeRoute);
  const effectiveRoute: NavRoute =
    user && currentNav?.roles && !currentNav.roles.includes(user.role)
      ? 'dashboard'
      : activeRoute;

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--accent-primary)] border-t-transparent" />
      </div>
    );
  }

  const askAssistantWithPrompt = (text: string) => {
    setPendingPrompt({ text, key: Date.now() });
    navigate('assistant');
  };

  return (
    <ToastProvider>
      {!user ? (
        <LoginView
          onSuccess={(u) => {
            setUser(u);
            navigate('dashboard');
          }}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      ) : (
        <AppShell
          user={user}
          activeRoute={effectiveRoute}
          onNavigate={navigate}
          onSwitchUser={(u) => setUser(u)}
          onLogout={() => void handleLogout()}
          theme={theme}
          onToggleTheme={toggleTheme}
        >
          <Suspense fallback={<ViewFallback />}>
            {effectiveRoute === 'dashboard' && (
              <DashboardView user={user} onNavigate={navigate} />
            )}
            {effectiveRoute === 'assistant' && (
              <AssistantView
                user={user}
                initialPrompt={pendingPrompt}
                onConsumeInitialPrompt={() => setPendingPrompt(null)}
              />
            )}
            {effectiveRoute === 'workflows' && (
              <WorkflowsView onAskAssistant={askAssistantWithPrompt} />
            )}
            {effectiveRoute === 'leave' && <LeaveView user={user} />}
            {effectiveRoute === 'expenses' && <ExpensesView user={user} />}
            {effectiveRoute === 'policies' && (
              <PoliciesView onAskAssistant={askAssistantWithPrompt} />
            )}
            {effectiveRoute === 'directory' && <DirectoryView currentUser={user} />}
            {effectiveRoute === 'approvals' && <ApprovalsView user={user} />}
            {effectiveRoute === 'documents' && <DocumentsView />}
            {effectiveRoute === 'audit' && <AuditView />}
            {effectiveRoute === 'settings' && (
              <SettingsView user={user} theme={theme} onToggleTheme={toggleTheme} />
            )}
          </Suspense>
        </AppShell>
      )}
    </ToastProvider>
  );
}
