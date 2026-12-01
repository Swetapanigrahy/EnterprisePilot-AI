import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Plus, Receipt, ShieldAlert, X, XCircle } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategory,
  type ExpenseClaim,
  type UserPublic,
} from '../shared/types.js';
import { apiFetch, cn } from '../lib/api.js';
import { useToast } from './ToastContext.js';

interface ExpensesViewProps {
  user: UserPublic;
}

function ExpenseStatusText({ status }: { status: ExpenseClaim['status'] }) {
  const map: Record<ExpenseClaim['status'], { label: string; cls: string }> = {
    pending_manager: { label: 'Pending manager', cls: 'text-amber-600 dark:text-amber-400' },
    approved: { label: 'Approved', cls: 'text-emerald-600 dark:text-emerald-400' },
    rejected: { label: 'Rejected', cls: 'text-red-600 dark:text-red-400' },
  };
  const info = map[status];
  return <span className={cn('text-xs font-medium', info.cls)}>{info.label}</span>;
}

export function ExpensesView({ user }: ExpensesViewProps) {
  const { pushToast } = useToast();
  const [expenses, setExpenses] = useState<ExpenseClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  // Form state
  const [category, setCategory] = useState<ExpenseCategory>('travel');
  const [amountStr, setAmountStr] = useState('240');
  const [expenseDate, setExpenseDate] = useState('2026-11-18');
  const [merchant, setMerchant] = useState('');
  const [description, setDescription] = useState('');

  const canApprove = user.role === 'manager' || user.role === 'hr_admin';

  const loadExpenses = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ expenses: ExpenseClaim[] }>('/api/expenses');
      setExpenses(data.expenses);
    } catch (err) {
      pushToast({
        title: 'Failed to load expense claims',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadExpenses();
  }, [user.id, user.role]);

  const liveWarnings = useMemo(() => {
    const amount = Number(amountStr) || 0;
    const list: string[] = [];
    if (amount > 500) list.push('Exceeds $500 single-expense manager pre-approval rule.');
    if (category === 'lodging' && amount > 275) {
      list.push('Exceeds $275/night standard domestic lodging cap ($350/night Tier-1 hub).');
    }
    if (category === 'meals' && amount > 85) {
      list.push('Exceeds $85/day travel meal allowance.');
    }
    return list;
  }, [amountStr, category]);

  const totals = useMemo(() => {
    const approved = expenses
      .filter((e) => e.status === 'approved')
      .reduce((s, e) => s + e.amountUsd, 0);
    const pending = expenses
      .filter((e) => e.status === 'pending_manager')
      .reduce((s, e) => s + e.amountUsd, 0);
    const flagged = expenses.filter((e) => Boolean(e.policyWarning)).length;
    return { approved, pending, flagged };
  }, [expenses]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amountUsd = Number(amountStr);
    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      pushToast({ title: 'Enter a valid USD amount', variant: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ expense: ExpenseClaim }>('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          category,
          amountUsd,
          expenseDate,
          merchant,
          description,
        }),
      });
      pushToast({
        title: `Expense ${res.expense.id} submitted`,
        description: res.expense.policyWarning
          ? 'Flagged for policy cap review by manager.'
          : 'Routed to manager approval.',
        variant: 'success',
      });
      setModalOpen(false);
      setMerchant('');
      setDescription('');
      await loadExpenses();
    } catch (err) {
      pushToast({
        title: 'Submission failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecide = async (id: string, decision: 'approved' | 'rejected') => {
    setDecidingId(id);
    try {
      await apiFetch(`/api/expenses/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          comment:
            decision === 'approved'
              ? 'Verified itemized receipt against Acme Expense Policy v3.1.'
              : 'Returned for policy clarification.',
        }),
      });
      pushToast({
        title: `Expense ${id} ${decision}`,
        variant: decision === 'approved' ? 'success' : 'info',
      });
      await loadExpenses();
    } catch (err) {
      pushToast({
        title: 'Decision failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setDecidingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Expenses & Reimbursements</h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Policy-checked travel, lodging, meals, and equipment claims against Expense Policy v3.1
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Submit Expense Claim</span>
        </button>
      </div>

      {/* Summary & Policy Caps */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Approved Reimbursements</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            ${totals.approved.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">Cleared for payroll payout</p>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Pending Review</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            ${totals.pending.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">Awaiting manager sign-off</p>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Policy Threshold Flags</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">{totals.flagged}</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Claims &gt;$500 or above per-diem cap
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Policy Guardrails (v3.1)</p>
          <p className="mt-2 font-mono text-xs leading-relaxed text-[var(--text-primary)] tabular-nums">
            $500 pre-approval · $275/nt hotel · $85/day meals · 30d window
          </p>
        </div>
      </div>

      {/* Claims Table */}
      <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        {loading ? (
          <div className="p-6 text-xs text-[var(--text-muted)]">Loading expense claims…</div>
        ) : expenses.length === 0 ? (
          <div className="p-10 text-center">
            <Receipt className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
            <p className="mt-2 text-sm font-medium">No expense claims visible</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-3 font-medium">ID & Date</th>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Merchant & Details</th>
                  <th className="px-4 py-3 font-medium text-right">Amount</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  {canApprove && <th className="px-4 py-3 font-medium text-right">Review</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {expenses.map((claim) => (
                  <tr key={claim.id} className="align-top hover:bg-[var(--bg-subtle)]/40">
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-semibold">{claim.id}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        {claim.expenseDate}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-medium text-[var(--text-primary)]">
                        {claim.userName}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">{claim.department}</p>
                    </td>
                    <td className="px-4 py-3 max-w-md">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        {claim.merchant}{' '}
                        <span className="font-normal text-[var(--text-muted)]">
                          · {EXPENSE_CATEGORY_LABELS[claim.category]}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        {claim.description}
                      </p>
                      {claim.policyWarning && (
                        <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
                          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{claim.policyWarning}</span>
                        </p>
                      )}
                      {claim.managerComment && (
                        <p className="mt-1 text-[11px] italic text-[var(--text-muted)]">
                          {claim.decidedBy}: "{claim.managerComment}"
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                      ${claim.amountUsd.toFixed(2)}
                    </td>
                    <td className="px-4 py-3">
                      <ExpenseStatusText status={claim.status} />
                    </td>
                    {canApprove && (
                      <td className="px-4 py-3 text-right">
                        {claim.status === 'pending_manager' &&
                        (user.role === 'hr_admin' || claim.managerId === user.id) ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={decidingId === claim.id}
                              onClick={() => void handleDecide(claim.id, 'approved')}
                              className="inline-flex h-7 items-center gap-1 rounded-md bg-[var(--accent-primary)] px-2.5 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={decidingId === claim.id}
                              onClick={() => void handleDecide(claim.id, 'rejected')}
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-hairline)] px-2.5 text-[11px] font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
                            >
                              <XCircle className="h-3 w-3" />
                              <span>Reject</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Submit Modal */}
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
              <h3 className="text-base font-semibold">Submit Expense Claim</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {EXPENSE_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Amount (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Merchant</label>
                  <input
                    required
                    minLength={2}
                    value={merchant}
                    onChange={(e) => setMerchant(e.target.value)}
                    placeholder="e.g. Delta Air Lines"
                    className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Transaction Date</label>
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">Business Justification</label>
                <textarea
                  required
                  minLength={3}
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Purpose, attendees, or itemized summary…"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-sm"
                />
              </div>

              {liveWarnings.length > 0 && (
                <div className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                  {liveWarnings.map((w) => (
                    <div key={w} className="flex items-start gap-1.5">
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-[var(--border-hairline)] pt-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-9 rounded-lg border border-[var(--border-hairline)] px-3 text-xs font-medium hover:bg-[var(--bg-subtle)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 rounded-lg bg-[var(--accent-primary)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {submitting ? 'Submitting…' : 'Submit Claim'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
