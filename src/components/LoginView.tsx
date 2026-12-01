import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, BookOpen, GitBranch, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { UserPublic } from '../shared/types.js';
import { apiFetch, setAuthToken } from '../lib/api.js';

interface LoginViewProps {
  onSuccess: (user: UserPublic) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const DEMO_ROLES = [
  {
    label: 'Login as Employee',
    name: 'Alex Rivera',
    meta: 'Senior Software Engineer · Engineering',
    email: 'employee@enterprisepilot.ai',
  },
  {
    label: 'Login as Manager',
    name: 'Marcus Vance',
    meta: 'Engineering Manager · 5 direct reports',
    email: 'manager@enterprisepilot.ai',
  },
  {
    label: 'Login as HR Admin',
    name: 'Priya Sharma',
    meta: 'VP of People Operations · Full KB & Audit',
    email: 'hr@enterprisepilot.ai',
  },
] as const;

export function LoginView({ onSuccess, theme, onToggleTheme }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function performLogin(loginEmail: string, loginPassword: string) {
    setError(null);
    setPending(true);
    try {
      const data = await apiFetch<{ user: UserPublic; token?: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      if (data.token) {
        setAuthToken(data.token);
      }
      onSuccess(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setPending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void performLogin(email, password);
  }

  async function handleDemoLogin(demoEmail: string) {
    setError(null);
    setPending(true);
    setEmail(demoEmail);
    try {
      const data = await apiFetch<{ user: UserPublic; token?: string }>('/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ email: demoEmail }),
      });
      if (data.token) {
        setAuthToken(data.token);
      }
      onSuccess(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch demo session');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="relative min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="bg-architectural-grid pointer-events-none fixed inset-0 opacity-45" />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-5">
        <span className="whitespace-nowrap text-lg font-bold tracking-tight">
          EnterprisePilot AI
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="relative z-10 mx-auto grid max-w-6xl gap-12 px-6 py-10 lg:grid-cols-12 lg:items-center lg:py-16">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-8 lg:col-span-7"
        >
          <div className="space-y-4">
            <p className="text-xs font-medium tracking-wide text-[var(--accent-primary)]">
              Agentic Enterprise Operations Platform
            </p>
            <h1 className="max-w-2xl text-4xl font-bold tracking-tight text-balance sm:text-5xl">
              Autonomous HR workflows with deterministic policy checks and human sign-off.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-[var(--text-secondary)]">
              Ask in plain English to analyze company leave policy, verify balances and team
              overlap, inspect live agent reasoning steps, and submit requests gated by resumable
              human-in-the-loop checkpoints.
            </p>
          </div>

          <div className="grid gap-4 border-t border-[var(--border-hairline)] pt-6 sm:grid-cols-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <BookOpen className="h-4 w-4 text-[var(--accent-primary)]" />
                <span>Cited Policy RAG</span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                Heading-aware chunking with hybrid vector search and inline document citations.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <GitBranch className="h-4 w-4 text-[var(--accent-primary)]" />
                <span>Checkpointed HITL</span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                Stateful interrupts persist across page reloads before any balance mutation runs.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4 text-[var(--accent-primary)]" />
                <span>Hash-Chained Audit</span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                SHA-256 tamper-evident ledger with PII redaction, token cost, and CSV export.
              </p>
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
          className="lg:col-span-5"
        >
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-sm sm:p-8">
            <div className="space-y-1">
              <h2 className="text-xl font-semibold tracking-tight">Sign in to workspace</h2>
              <p className="text-sm text-[var(--text-muted)]">
                Use your credentials or launch an instant role-based demo session.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]" htmlFor="login-email">
                  Work email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@enterprisepilot.ai"
                  className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]" htmlFor="login-password">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={pending}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] disabled:opacity-50"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{pending ? 'Signing in…' : 'Sign in'}</span>
              </button>
            </form>

            <div className="mt-6 border-t border-[var(--border-hairline)] pt-5">
              <p className="mb-3 text-xs font-medium text-[var(--text-secondary)]">
                One-click role demos
              </p>
              <div className="space-y-2">
                {DEMO_ROLES.map((demo) => (
                  <button
                    key={demo.email}
                    type="button"
                    disabled={pending}
                    onClick={() => handleDemoLogin(demo.email)}
                    className="flex w-full items-center justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] disabled:opacity-50"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">{demo.label}</p>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        {demo.name} · {demo.meta}
                      </p>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
