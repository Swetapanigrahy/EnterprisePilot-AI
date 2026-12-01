import { useEffect, useState } from 'react';
import { Download, Search, ShieldCheck, X } from 'lucide-react';
import type { AuditEntry } from '../shared/types.js';
import { apiFetch, cn, downloadAuthenticatedFile } from '../lib/api.js';
import { useToast } from './ToastContext.js';

export function AuditView() {
  const { pushToast } = useToast();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('all');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<AuditEntry | null>(null);
  const [verifyReport, setVerifyReport] = useState<{
    valid: boolean;
    totalEntries: number;
    brokenAtId: string | null;
    verifiedAt: string;
  } | null>(null);

  const loadEntries = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (category !== 'all') params.set('category', category);
      if (q.trim()) params.set('q', q.trim());
      const data = await apiFetch<{ entries: AuditEntry[] }>(`/api/audit?${params.toString()}`);
      setEntries(data.entries);
    } catch (err) {
      pushToast({
        title: 'Unable to fetch audit log',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEntries();
  }, [category]);

  const handleVerify = async () => {
    const res = await apiFetch<{
      valid: boolean;
      totalEntries: number;
      brokenAtId: string | null;
      verifiedAt: string;
    }>('/api/audit/verify');
    setVerifyReport(res);
    pushToast({
      title: res.valid
        ? `SHA-256 chain verified (${res.totalEntries} entries intact)`
        : `Chain break detected at ${res.brokenAtId}`,
      variant: res.valid ? 'success' : 'error',
    });
  };

  const handleExportCsv = async () => {
    try {
      await downloadAuthenticatedFile('/api/audit/export', 'enterprisepilot-audit.csv');
    } catch (err) {
      pushToast({
        title: 'CSV export failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Tamper-Evident Audit Log</h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Append-only SHA-256 hash chain with automatic secret/PII redaction and token accounting
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleVerify()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Verify Chain Integrity</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {verifyReport && (
        <div
          className={cn(
            'flex items-center justify-between rounded-xl border p-4 text-xs',
            verifyReport.valid
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
          )}
        >
          <span>
            {verifyReport.valid
              ? `Cryptographic integrity verified across all ${verifyReport.totalEntries} ledger entries.`
              : `Tampering detected at entry ${verifyReport.brokenAtId}.`}
          </span>
          <span className="font-mono">
            {new Date(verifyReport.verifiedAt).toLocaleTimeString()}
          </span>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-1 items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3">
          <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void loadEntries()}
            placeholder="Search by action, user, or traceId…"
            className="h-9 flex-1 bg-transparent text-xs outline-none"
          />
          <button
            type="button"
            onClick={() => void loadEntries()}
            className="text-xs font-medium text-[var(--accent-primary)]"
          >
            Filter
          </button>
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs"
        >
          <option value="all">All Categories</option>
          <option value="agent">Agent Runs</option>
          <option value="leave">Leave</option>
          <option value="approval">Approvals</option>
          <option value="document">Documents</option>
          <option value="auth">Auth</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        {loading ? (
          <div className="p-6 text-xs text-[var(--text-muted)]">Loading audit ledger…</div>
        ) : entries.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">
            No audit entries match your filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Entry</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Trace ID</th>
                  <th className="px-4 py-3 font-medium text-right">Latency</th>
                  <th className="px-4 py-3 font-medium">Hash Prefix</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {entries.map((entry) => (
                  <tr
                    key={entry.id}
                    onClick={() => setSelected(entry)}
                    className="cursor-pointer hover:bg-[var(--bg-subtle)]/50"
                  >
                    <td className="px-4 py-3 font-mono font-semibold">{entry.id}</td>
                    <td className="px-4 py-3">
                      {entry.userName}{' '}
                      <span className="text-[var(--text-muted)]">· {entry.role}</span>
                    </td>
                    <td className="px-4 py-3 font-mono">{entry.action}</td>
                    <td className="px-4 py-3 font-mono text-[var(--text-muted)]">
                      {entry.traceId}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {entry.latencyMs}ms
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-muted)]">
                      {entry.hash.slice(0, 14)}…
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail Drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50"
          onClick={() => setSelected(null)}
        >
          <div
            className="flex h-full w-full max-w-lg flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-[var(--border-hairline)] pb-3">
              <div>
                <p className="font-mono text-xs text-[var(--accent-primary)]">{selected.id}</p>
                <h3 className="mt-0.5 font-mono text-sm font-semibold">{selected.action}</h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {selected.userName} · {new Date(selected.timestamp).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-4 overflow-y-auto font-mono text-xs">
              <div>
                <p className="mb-1 text-[11px] font-semibold text-[var(--text-muted)]">
                  SHA-256 Chain
                </p>
                <div className="space-y-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[11px] break-all">
                  <p>
                    <span className="text-[var(--text-muted)]">hash:</span> {selected.hash}
                  </p>
                  <p>
                    <span className="text-[var(--text-muted)]">prev:</span> {selected.prevHash}
                  </p>
                </div>
              </div>

              {selected.tokenUsage && (
                <div>
                  <p className="mb-1 text-[11px] font-semibold text-[var(--text-muted)]">
                    Token & Cost Telemetry
                  </p>
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[11px] tabular-nums">
                    In: {selected.tokenUsage.inputTokens} · Out: {selected.tokenUsage.outputTokens} ·
                    Est. Cost: ${selected.tokenUsage.estimatedCostUsd.toFixed(6)}
                  </div>
                </div>
              )}

              <div>
                <p className="mb-1 text-[11px] font-semibold text-[var(--text-muted)]">
                  Redacted Input
                </p>
                <pre className="overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[11px]">
                  {JSON.stringify(selected.inputRedacted, null, 2)}
                </pre>
              </div>

              <div>
                <p className="mb-1 text-[11px] font-semibold text-[var(--text-muted)]">
                  Redacted Output
                </p>
                <pre className="overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[11px]">
                  {JSON.stringify(selected.outputRedacted, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
