import { useEffect, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { ROLE_LABELS, type MockDispatchRecord, type UserPublic } from '../shared/types.js';
import { apiFetch } from '../lib/api.js';
import { useToast } from './ToastContext.js';

interface SettingsViewProps {
  user: UserPublic;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function SettingsView({ user, theme, onToggleTheme }: SettingsViewProps) {
  const { pushToast } = useToast();
  const [dispatches, setDispatches] = useState<MockDispatchRecord[]>([]);
  const [resetting, setResetting] = useState(false);

  const loadDispatches = async () => {
    try {
      const res = await apiFetch<{ dispatches: MockDispatchRecord[] }>(
        '/api/notifications/dispatches',
      );
      setDispatches(res.dispatches);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    void loadDispatches();
  }, []);

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      await apiFetch('/api/demo/reset', { method: 'POST' });
      pushToast({
        title: 'Demo dataset reset',
        description: 'Balances, requests, policy docs, and audit chain restored.',
        variant: 'success',
      });
      await loadDispatches();
    } catch (err) {
      pushToast({
        title: 'Reset failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings & Profile</h1>
        <p className="mt-0.5 text-sm text-[var(--text-muted)]">
          Session identity, appearance, notification channels, and demo environment controls
        </p>
      </div>

      {/* Profile */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <h2 className="text-sm font-semibold">Authenticated Session Profile</h2>
        <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-[var(--text-muted)]">Full Name</p>
            <p className="mt-0.5 font-medium">{user.name}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">Work Email</p>
            <p className="mt-0.5 font-mono text-xs">{user.email}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">RBAC Role</p>
            <p className="mt-0.5 font-medium">{ROLE_LABELS[user.role]}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">Department & Title</p>
            <p className="mt-0.5 font-medium">
              {user.department} · {user.title}
            </p>
          </div>
        </div>
      </div>

      {/* Appearance & Demo Reset */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <h2 className="text-sm font-semibold">Workspace Controls</h2>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <p className="text-sm font-medium">Color Theme</p>
            <p className="text-xs text-[var(--text-muted)]">
              Current active mode: {theme === 'dark' ? 'Dark' : 'Light'}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="h-9 rounded-lg border border-[var(--border-hairline)] px-3.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
          >
            Switch to {theme === 'dark' ? 'Light' : 'Dark'} Mode
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">Reset Demo Environment</p>
            <p className="text-xs text-[var(--text-muted)]">
              Restores seeded employees, leave requests (LR-101..LR-105), policy docs, and clears
              saved threads.
            </p>
          </div>
          <button
            type="button"
            disabled={resetting}
            onClick={() => void handleResetDemo()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3.5 text-xs font-medium hover:border-[var(--accent-primary)] disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{resetting ? 'Resetting…' : 'Reset Demo Data'}</span>
          </button>
        </div>
      </div>

      {/* Mocked Email / Slack Log */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">
              Outbound Email / Slack Dispatch Log [MOCKED]
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              External SMTP and Slack webhooks are explicitly mocked in demo mode; in-app
              notifications remain live.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDispatches()}
            aria-label="Refresh dispatch log"
            className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-4 divide-y divide-[var(--border-hairline)]">
          {dispatches.map((d) => (
            <div key={d.id} className="py-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  [MOCKED {d.channel.toUpperCase()}] {d.recipient} — {d.subject}
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {new Date(d.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <p className="mt-0.5 text-[var(--text-secondary)]">{d.preview}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
