import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Bot } from 'lucide-react';
import { ROLE_LABELS, type DashboardMetrics, type UserPublic } from '../shared/types.js';
import { apiFetch } from '../lib/api.js';
import type { NavRoute } from './AppShell.js';

interface DashboardViewProps {
  user: UserPublic;
  onNavigate: (route: NavRoute) => void;
}

export function DashboardView({ user, onNavigate }: DashboardViewProps) {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<DashboardMetrics>('/api/dashboard')
      .then((data) => {
        if (active) {
          setMetrics(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
          <div className="h-72 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
        </div>
      </div>
    );
  }

  if (error || !metrics) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-600 dark:text-red-400">
        {error ?? 'Dashboard data unavailable'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Operations Overview — {user.name}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            {ROLE_LABELS[user.role]} · {user.department} · {user.title}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('assistant')}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
        >
          <Bot className="h-4 w-4" />
          <span>Open AI Assistant</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
          >
            <p className="text-xs font-medium text-[var(--text-muted)]">{kpi.label}</p>
            <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-[var(--text-primary)]">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">{kpi.subtext}</p>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold">Leave Utilization by Category (2026)</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Days used, pending approval, and remaining across {user.role === 'employee' ? 'your account' : 'all employees'}
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.leaveByType}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="type" tick={{ fontSize: 12, fill: 'var(--text-muted)' }} />
                <YAxis tick={{ fontSize: 12, fill: 'var(--text-muted)' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="used" name="Used" stackId="a" fill="#2563eb" radius={[0, 0, 0, 0]} />
                <Bar dataKey="pending" name="Pending" stackId="a" fill="#d97706" />
                <Bar
                  dataKey="available"
                  name="Available"
                  stackId="a"
                  fill="#94a3b8"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold">Agent Workflow Runs & Latency</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Daily orchestration volume and average trace duration (ms)
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.agentPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: 'var(--text-muted)' }} />
                <YAxis tick={{ fontSize: 12, fill: 'var(--text-muted)' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="avgLatencyMs"
                  name="Avg Latency (ms)"
                  stroke="#2563eb"
                  fill="#2563eb"
                  fillOpacity={0.14}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Policy Questions */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Top Policy Questions Routed Through RAG</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Most frequent employee policy inquiries grounded against Acme Corp handbooks
            </p>
          </div>
        </div>
        <div className="divide-y divide-[var(--border-hairline)]">
          {metrics.topPolicyQuestions.map((q) => (
            <div key={q.question} className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-[var(--text-secondary)]">{q.question}</span>
              <span className="font-mono text-xs font-medium text-[var(--text-primary)] tabular-nums">
                {q.count} queries
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
