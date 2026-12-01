import { useEffect, useState } from 'react';
import { Check, CheckSquare, X } from 'lucide-react';
import { LEAVE_TYPE_LABELS, type LeaveRequest, type UserPublic } from '../shared/types.js';
import { apiFetch, cn } from '../lib/api.js';
import { useToast } from './ToastContext.js';

export function ApprovalsView({ user }: { user: UserPublic }) {
  const { pushToast } = useToast();
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'pending_manager' | 'all'>('pending_manager');
  const [comments, setComments] = useState<Record<string, string>>({});
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const loadApprovals = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ requests: LeaveRequest[] }>('/api/approvals');
      setRequests(data.requests);
    } catch (err) {
      pushToast({
        title: 'Failed to load approvals',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadApprovals();
  }, [user.id]);

  const handleDecision = async (id: string, decision: 'approved' | 'rejected') => {
    setDecidingId(id);
    try {
      await apiFetch(`/api/approvals/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, comment: comments[id] ?? '' }),
      });
      pushToast({
        title: `Request ${id} ${decision}`,
        variant: decision === 'approved' ? 'success' : 'info',
      });
      await loadApprovals();
    } catch (err) {
      pushToast({
        title: 'Action failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setDecidingId(null);
    }
  };

  const visible =
    filter === 'pending_manager'
      ? requests.filter((r) => r.status === 'pending_manager')
      : requests;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Approvals Inbox</h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            {user.role === 'hr_admin'
              ? 'Organization-wide leave review queue'
              : `Direct reports queue for ${user.name}`}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
          <button
            type="button"
            onClick={() => setFilter('pending_manager')}
            className={cn(
              'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
              filter === 'pending_manager'
                ? 'bg-[var(--accent-primary)] text-white'
                : 'text-[var(--text-secondary)]',
            )}
          >
            Pending ({requests.filter((r) => r.status === 'pending_manager').length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={cn(
              'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
              filter === 'all'
                ? 'bg-[var(--accent-primary)] text-white'
                : 'text-[var(--text-secondary)]',
            )}
          >
            All History ({requests.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-12 text-center">
          <CheckSquare className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <p className="mt-2 text-sm font-medium">Inbox clear</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            No leave requests match this filter.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((req) => (
            <div
              key={req.id}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
            >
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                      {req.id}
                    </span>
                    <span>·</span>
                    <span>{req.department}</span>
                    <span>·</span>
                    <span>{LEAVE_TYPE_LABELS[req.leaveType]}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      {req.startDate} → {req.endDate} ({req.businessDays}d)
                    </span>
                  </div>
                  <h3 className="text-base font-semibold">{req.userName}</h3>
                  <p className="text-sm text-[var(--text-secondary)]">{req.reason}</p>
                </div>

                {req.status === 'pending_manager' ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      value={comments[req.id] ?? ''}
                      onChange={(e) => setComments((c) => ({ ...c, [req.id]: e.target.value }))}
                      placeholder="Optional decision comment…"
                      className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs sm:w-56"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={decidingId === req.id}
                        onClick={() => void handleDecision(req.id, 'approved')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        disabled={decidingId === req.id}
                        onClick={() => void handleDecision(req.id, 'rejected')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-right">
                    <span
                      className={cn(
                        'text-xs font-semibold capitalize',
                        req.status === 'approved'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[var(--text-muted)]',
                      )}
                    >
                      {req.status.replace('_', ' ')}
                    </span>
                    {req.managerComment && (
                      <p className="mt-1 text-xs text-[var(--text-muted)]">{req.managerComment}</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
