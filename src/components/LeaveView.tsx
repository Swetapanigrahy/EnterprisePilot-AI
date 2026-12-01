import { useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, Check, Plus, ShieldAlert, X } from 'lucide-react';
import {
  LEAVE_TYPE_LABELS,
  LEAVE_TYPES,
  type Holiday,
  type LeaveBalance,
  type LeaveRequest,
  type LeaveType,
  type UserPublic,
  type ValidationRuleCheck,
} from '../shared/types.js';
import { apiFetch, cn } from '../lib/api.js';
import { useToast } from './ToastContext.js';

interface LeaveViewProps {
  user: UserPublic;
}

function StatusText({ status }: { status: LeaveRequest['status'] }) {
  const map: Record<LeaveRequest['status'], { label: string; cls: string }> = {
    pending_manager: { label: 'Pending manager', cls: 'text-amber-600 dark:text-amber-400' },
    approved: { label: 'Approved', cls: 'text-emerald-600 dark:text-emerald-400' },
    rejected: { label: 'Rejected', cls: 'text-red-600 dark:text-red-400' },
    cancelled: { label: 'Cancelled', cls: 'text-[var(--text-muted)]' },
  };
  const info = map[status];
  return <span className={cn('text-xs font-medium', info.cls)}>{info.label}</span>;
}

export function LeaveView({ user }: LeaveViewProps) {
  const { pushToast } = useToast();
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [teamEvents, setTeamEvents] = useState<LeaveRequest[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'requests' | 'calendar' | 'holidays'>('requests');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedReq, setSelectedReq] = useState<LeaveRequest | null>(null);

  // New request form state
  const [leaveType, setLeaveType] = useState<LeaveType>('annual');
  const [startDate, setStartDate] = useState('2026-12-14');
  const [endDate, setEndDate] = useState('2026-12-16');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [previewChecks, setPreviewChecks] = useState<{
    verdict: string;
    businessDays: number;
    checks: ValidationRuleCheck[];
  } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [balRes, reqRes, calRes] = await Promise.all([
        apiFetch<{ balance: LeaveBalance }>('/api/leave/balance'),
        apiFetch<{ requests: LeaveRequest[] }>('/api/leave/requests'),
        apiFetch<{ events: LeaveRequest[]; holidays: Holiday[] }>('/api/leave/team-calendar'),
      ]);
      setBalance(balRes.balance);
      setRequests(reqRes.requests);
      setTeamEvents(calRes.events);
      setHolidays(calRes.holidays);
    } catch (err) {
      pushToast({
        title: 'Failed to load leave records',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [user.id]);

  const runPreviewValidation = async () => {
    try {
      const res = await apiFetch<{
        verdict: string;
        businessDays: number;
        checks: ValidationRuleCheck[];
      }>('/api/leave/validate', {
        method: 'POST',
        body: JSON.stringify({ leaveType, startDate, endDate, reason: reason || 'Leave preview' }),
      });
      setPreviewChecks(res);
    } catch (err) {
      pushToast({
        title: 'Invalid dates',
        description: err instanceof Error ? err.message : 'Check start and end dates',
        variant: 'error',
      });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ request: LeaveRequest }>('/api/leave/requests', {
        method: 'POST',
        body: JSON.stringify({ leaveType, startDate, endDate, reason }),
      });
      pushToast({
        title: `Request ${res.request.id} submitted`,
        description: `${res.request.businessDays} business day(s) routed to manager.`,
        variant: 'success',
      });
      setModalOpen(false);
      setReason('');
      setPreviewChecks(null);
      await loadData();
    } catch (err) {
      pushToast({
        title: 'Submission blocked',
        description: err instanceof Error ? err.message : 'Unable to submit request',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: string) => {
    try {
      await apiFetch(`/api/leave/requests/${id}/cancel`, { method: 'POST' });
      pushToast({ title: `Request ${id} cancelled`, variant: 'info' });
      setSelectedReq(null);
      await loadData();
    } catch (err) {
      pushToast({
        title: 'Cancel failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Leave Management</h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            2026 entitlements, request history, team schedule, and company blackout calendar
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>New Leave Request</span>
        </button>
      </div>

      {/* Balances */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {loading || !balance
          ? [1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-28 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
              />
            ))
          : LEAVE_TYPES.map((t) => {
              const slot = balance.balances[t];
              const pct = slot.allocated > 0 ? Math.round((slot.available / slot.allocated) * 100) : 0;
              return (
                <div
                  key={t}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
                >
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {LEAVE_TYPE_LABELS[t]}
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                    {slot.available}
                    <span className="text-sm font-normal text-[var(--text-muted)]">
                      /{slot.allocated}d
                    </span>
                  </p>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full bg-[var(--accent-primary)]"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                  <p className="mt-2 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                    {slot.used} used · {slot.pending} pending
                  </p>
                </div>
              );
            })}
      </div>

      {/* Segmented Tabs */}
      <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
        {(
          [
            { id: 'requests', label: 'My Requests' },
            { id: 'calendar', label: 'Department Calendar' },
            { id: 'holidays', label: 'Holidays & Blackouts' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              'rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
              tab === item.id
                ? 'bg-[var(--accent-primary)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'requests' && (
        <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {requests.length === 0 ? (
            <div className="p-10 text-center">
              <CalendarDays className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
              <p className="mt-2 text-sm font-medium">No leave requests yet</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Create a request here or ask the AI Assistant to analyze policy and submit one.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-3 font-medium">ID</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Dates</th>
                    <th className="px-4 py-3 font-medium text-right">Days</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {requests.map((r) => (
                    <tr key={r.id} className="hover:bg-[var(--bg-subtle)]/40">
                      <td className="px-4 py-3 font-mono text-xs font-semibold">{r.id}</td>
                      <td className="px-4 py-3 text-xs">{LEAVE_TYPE_LABELS[r.leaveType]}</td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums">
                        {r.startDate} → {r.endDate}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {r.businessDays}d
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={r.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedReq(r)}
                          className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                        >
                          Timeline
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'calendar' && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-sm font-semibold">Team Out-of-Office Schedule ({user.department})</h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Active approved and pending leaves across your department
          </p>
          <div className="mt-4 divide-y divide-[var(--border-hairline)]">
            {teamEvents.map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-medium text-[var(--text-primary)]">
                    {ev.userName}{' '}
                    <span className="text-xs font-normal text-[var(--text-muted)]">
                      · {ev.department} · {LEAVE_TYPE_LABELS[ev.leaveType]}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{ev.reason}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-xs tabular-nums">
                    {ev.startDate} → {ev.endDate} ({ev.businessDays}d)
                  </p>
                  <StatusText status={ev.status} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'holidays' && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-sm font-semibold">2026 Company Holidays & Blackout Dates</h2>
          <div className="mt-4 divide-y divide-[var(--border-hairline)]">
            {holidays.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <span className="font-medium text-[var(--text-primary)]">{h.name}</span>
                  <span className="ml-2 text-xs text-[var(--text-muted)]">· {h.region}</span>
                </div>
                <div className="flex items-center gap-3">
                  {h.isBlackout && (
                    <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                      Blackout Window
                    </span>
                  )}
                  <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                    {h.date}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Timeline Drawer */}
      {selectedReq && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50"
          onClick={() => setSelectedReq(null)}
        >
          <div
            className="flex h-full w-full max-w-md flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-[var(--border-hairline)] pb-4">
              <div>
                <p className="font-mono text-xs text-[var(--accent-primary)]">{selectedReq.id}</p>
                <h3 className="mt-0.5 text-base font-semibold">
                  {LEAVE_TYPE_LABELS[selectedReq.leaveType]}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                  {selectedReq.startDate} to {selectedReq.endDate} ({selectedReq.businessDays}d)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReq(null)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-4 overflow-y-auto">
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">Reason</p>
                <p className="mt-1 text-sm">{selectedReq.reason}</p>
              </div>

              <div className="border-t border-[var(--border-hairline)] pt-4">
                <p className="mb-3 text-xs font-semibold">Status Timeline</p>
                <div className="space-y-3">
                  {selectedReq.timeline.map((step, i) => (
                    <div key={i} className="rounded-lg border border-[var(--border-hairline)] p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">{step.status}</span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {new Date(step.timestamp).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">By {step.actorName}</p>
                      {step.comment && (
                        <p className="mt-1 text-xs italic text-[var(--text-muted)]">
                          "{step.comment}"
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {(selectedReq.status === 'pending_manager' || selectedReq.status === 'approved') && (
              <button
                type="button"
                onClick={() => void handleCancel(selectedReq.id)}
                className="mt-4 h-10 w-full rounded-lg border border-red-500/40 text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
              >
                Cancel Request & Restore Balance
              </button>
            )}
          </div>
        </div>
      )}

      {/* New Request Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <h3 className="text-base font-semibold">Submit Leave Request</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium">Leave Type</label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
                >
                  {LEAVE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {LEAVE_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Start Date</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">End Date</label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">Reason</label>
                <textarea
                  required
                  minLength={3}
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Brief description for your manager…"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-sm"
                />
              </div>

              {previewChecks && (
                <div className="space-y-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs">
                  <p className="font-semibold">
                    Policy Preview: {previewChecks.businessDays} business day(s) ({previewChecks.verdict})
                  </p>
                  {previewChecks.checks.map((c) => (
                    <div key={c.rule} className="flex items-start gap-1.5">
                      {c.passed ? (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      )}
                      <span className="text-[var(--text-secondary)]">{c.detail}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-4">
              <button
                type="button"
                onClick={() => void runPreviewValidation()}
                className="h-9 rounded-lg border border-[var(--border-hairline)] px-3 text-xs font-medium hover:bg-[var(--bg-subtle)]"
              >
                Check Policy Rules
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 rounded-lg bg-[var(--accent-primary)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {submitting ? 'Submitting…' : 'Submit Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
