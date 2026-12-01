import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit3,
  FileSearch,
  GitCommitHorizontal,
  Loader2,
  MessageSquarePlus,
  PauseCircle,
  Send,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AgentStep,
  AgentThread,
  ApprovalInterruptPayload,
  ChatMessage,
  Citation,
  LeaveType,
  UserPublic,
} from '../shared/types.js';
import { apiFetch, cn, streamSsePost } from '../lib/api.js';
import { useToast } from './ToastContext.js';

interface AssistantViewProps {
  user: UserPublic;
  initialPrompt?: { text: string; key: number } | null;
  onConsumeInitialPrompt?: () => void;
}

const EMPLOYEE_PROMPTS = [
  'Analyze our company leave policy, check my remaining leave balance, and submit a leave request for 12 to 14 December for a family function.',
  'What is the carry-forward policy?',
  'How many sick leaves do I have left?',
  'Show my pending requests',
  'Cancel my request LR-102',
];

const MANAGER_PROMPTS = [
  'Summarize pending approvals for my team',
  'Analyze our company leave policy, check my remaining leave balance, and submit a leave request for 15 to 17 December for family travel.',
  'When is the Q4 year-end blackout window?',
  'Show my pending requests',
];

function renderSimpleMarkdown(text: string) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1.5" />;
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={i} className="pt-1 text-sm font-semibold text-[var(--text-primary)]">
              {renderInline(trimmed.slice(4))}
            </h4>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h3 key={i} className="pt-1 text-base font-semibold text-[var(--text-primary)]">
              {renderInline(trimmed.slice(3))}
            </h3>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--text-muted)]" />
              <span className="flex-1">{renderInline(trimmed.slice(2))}</span>
            </div>
          );
        }
        if (trimmed.startsWith('|')) {
          return (
            <div key={i} className="overflow-x-auto font-mono text-xs text-[var(--text-secondary)]">
              {trimmed}
            </div>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

function renderInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[var(--text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-primary)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function AgentTraceTimeline({ steps }: { steps: AgentStep[] }) {
  const [expandedStep, setExpandedStep] = useState<string | null>(null);

  if (steps.length === 0) return null;

  return (
    <div className="mt-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">
          Execution Trace ({steps.length} nodes)
        </span>
        <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
          Total {steps.reduce((s, st) => s + st.durationMs, 0)}ms
        </span>
      </div>
      <div className="space-y-1.5">
        {steps.map((step) => {
          const isOpen = expandedStep === step.id;
          return (
            <div
              key={step.id}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
            >
              <button
                type="button"
                onClick={() => setExpandedStep(isOpen ? null : step.id)}
                className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-xs hover:bg-[var(--bg-subtle)]/50"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {step.status === 'running' ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-primary)]" />
                  ) : step.status === 'interrupted' ? (
                    <PauseCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  ) : step.status === 'error' ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {step.label}
                  </span>
                  <span className="hidden font-mono text-[10px] text-[var(--text-muted)] sm:inline">
                    {step.node}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                    {step.durationMs}ms
                  </span>
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="space-y-2 border-t border-[var(--border-hairline)] p-2.5 font-mono text-[11px]">
                  {step.inputSummary && (
                    <div>
                      <p className="mb-1 text-[10px] font-semibold text-[var(--text-muted)]">
                        Input
                      </p>
                      <pre className="overflow-x-auto rounded bg-[var(--bg-canvas)] p-2 text-[var(--text-secondary)]">
                        {JSON.stringify(step.inputSummary, null, 2)}
                      </pre>
                    </div>
                  )}
                  {step.outputSummary && (
                    <div>
                      <p className="mb-1 text-[10px] font-semibold text-[var(--text-muted)]">
                        Output
                      </p>
                      <pre className="overflow-x-auto rounded bg-[var(--bg-canvas)] p-2 text-[var(--text-secondary)]">
                        {JSON.stringify(step.outputSummary, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ApprovalCard({
  payload,
  pending,
  onApprove,
  onReject,
}: {
  payload: ApprovalInterruptPayload;
  pending: boolean;
  onApprove: (edits?: {
    leaveType?: LeaveType;
    startDate?: string;
    endDate?: string;
    reason?: string;
  }) => void;
  onReject: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [leaveType, setLeaveType] = useState<LeaveType>(payload.leaveType ?? 'annual');
  const [startDate, setStartDate] = useState(payload.startDate ?? '2026-12-12');
  const [endDate, setEndDate] = useState(payload.endDate ?? '2026-12-14');
  const [reason, setReason] = useState(payload.reason ?? '');

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="mt-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
        <div>
          <p className="text-xs font-medium text-[var(--accent-primary)]">
            Human-in-the-Loop Checkpoint
          </p>
          <h4 className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
            {payload.summary}
          </h4>
        </div>
        {payload.resolved ? (
          <span
            className={cn(
              'text-xs font-semibold',
              payload.resolution === 'rejected'
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-600 dark:text-emerald-400',
            )}
          >
            {payload.resolution === 'rejected'
              ? 'Rejected by user'
              : payload.resolution === 'edited'
                ? 'Edited & submitted'
                : 'Approved & submitted'}
          </span>
        ) : (
          <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
            Awaiting confirmation
          </span>
        )}
      </div>

      {payload.actionType === 'submit_leave' && (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
            <p className="text-[11px] text-[var(--text-muted)]">Working Days</p>
            <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
              {payload.businessDays}d{' '}
              <span className="text-xs font-normal text-[var(--text-muted)]">
                ({payload.calendarDays} cal)
              </span>
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
            <p className="text-[11px] text-[var(--text-muted)]">Balance Before / After</p>
            <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
              {payload.balanceBefore}d → {payload.balanceAfter}d
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
            <p className="text-[11px] text-[var(--text-muted)]">Conflicts Detected</p>
            <p className="mt-0.5 text-xs font-medium text-[var(--text-primary)]">
              {payload.conflicts && payload.conflicts.length > 0
                ? payload.conflicts[0]
                : 'None in Engineering'}
            </p>
          </div>
        </div>
      )}

      {payload.validationChecks && payload.validationChecks.length > 0 && (
        <div className="mt-3 space-y-1.5 border-t border-[var(--border-hairline)] pt-3">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Deterministic Policy Checks
          </p>
          {payload.validationChecks.map((chk) => (
            <div key={chk.rule} className="flex items-start gap-2 text-xs">
              {chk.passed ? (
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <span className="text-[var(--text-secondary)]">
                <strong className="font-medium text-[var(--text-primary)]">{chk.rule}:</strong>{' '}
                {chk.detail}
              </span>
            </div>
          ))}
        </div>
      )}

      {editing && !payload.resolved && payload.actionType === 'submit_leave' && (
        <div className="mt-3 grid gap-2.5 border-t border-[var(--border-hairline)] pt-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
              Leave Type
            </label>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as LeaveType)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
            >
              <option value="annual">Annual Leave</option>
              <option value="casual">Casual Leave</option>
              <option value="sick">Sick Leave</option>
              <option value="unpaid">Unpaid Leave</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
              Reason
            </label>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
              Start Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
              End Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 font-mono text-xs"
            />
          </div>
        </div>
      )}

      {!payload.resolved && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              onApprove(editing ? { leaveType, startDate, endDate, reason } : undefined)
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{pending ? 'Resuming…' : editing ? 'Save & Submit' : 'Approve & Submit'}</span>
          </button>

          {payload.actionType === 'submit_leave' && (
            <button
              type="button"
              disabled={pending}
              onClick={() => setEditing((e) => !e)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>{editing ? 'Cancel Edit' : 'Edit'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={pending}
            onClick={onReject}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
          >
            <XCircle className="h-3.5 w-3.5" />
            <span>Reject</span>
          </button>
        </div>
      )}
    </motion.div>
  );
}

export function AssistantView({
  user,
  initialPrompt,
  onConsumeInitialPrompt,
}: AssistantViewProps) {
  const { pushToast } = useToast();
  const [threads, setThreads] = useState<AgentThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [showTrace, setShowTrace] = useState(true);
  const [liveSteps, setLiveSteps] = useState<AgentStep[]>([]);
  const [liveStreamText, setLiveStreamText] = useState('');
  const [pendingUserText, setPendingUserText] = useState<string | null>(null);
  const [lastError, setLastError] = useState<{ prompt: string; message: string } | null>(null);
  const [activeCitation, setActiveCitation] = useState<Citation | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const prompts = useMemo(
    () => (user.role === 'employee' ? EMPLOYEE_PROMPTS : MANAGER_PROMPTS),
    [user.role],
  );

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId],
  );

  const loadThreads = async (selectFirst = false) => {
    try {
      const data = await apiFetch<{ threads: AgentThread[] }>('/api/assistant/threads');
      setThreads(data.threads);
      if (selectFirst && data.threads.length > 0) {
        const interrupted = data.threads.find((t) => t.status === 'interrupted');
        setActiveThreadId((interrupted ?? data.threads[0])!.id);
      }
    } catch {
      // Ignore
    } finally {
      setLoadingThreads(false);
    }
  };

  useEffect(() => {
    void loadThreads(true);
  }, [user.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length, liveStreamText, liveSteps.length]);

  const consumedKeyRef = useRef<number | null>(null);
  useEffect(() => {
    if (initialPrompt && initialPrompt.key !== consumedKeyRef.current && !streaming) {
      consumedKeyRef.current = initialPrompt.key;
      setActiveThreadId(null);
      void sendMessage(initialPrompt.text);
      onConsumeInitialPrompt?.();
    }
  }, [initialPrompt, streaming]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || streaming) return;

    setInput('');
    setStreaming(true);
    setLastError(null);
    setPendingUserText(trimmed);
    setLiveSteps([]);
    setLiveStreamText('');

    try {
      await streamSsePost(
        '/api/assistant/chat',
        { threadId: activeThreadId ?? undefined, message: trimmed },
        {
          onEvent: (event, data) => {
            if (event === 'thread') {
              const payload = data as { threadId: string };
              setActiveThreadId(payload.threadId);
            } else if (event === 'step') {
              const step = data as AgentStep;
              setLiveSteps((prev) => {
                const idx = prev.findIndex((s) => s.id === step.id);
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = step;
                  return next;
                }
                return [...prev, step];
              });
            } else if (event === 'token') {
              const payload = data as { text: string };
              setLiveStreamText((prev) => prev + payload.text);
            } else if (event === 'done') {
              const payload = data as { thread: AgentThread };
              setThreads((prev) => {
                const exists = prev.some((t) => t.id === payload.thread.id);
                return exists
                  ? prev.map((t) => (t.id === payload.thread.id ? payload.thread : t))
                  : [payload.thread, ...prev];
              });
              setActiveThreadId(payload.thread.id);
            } else if (event === 'error') {
              const payload = data as { message: string };
              setActiveThreadId((curr) =>
                curr && threads.some((t) => t.id === curr) ? curr : null,
              );
              setLastError({ prompt: trimmed, message: payload.message });
              pushToast({ title: 'Agent Error', description: payload.message, variant: 'error' });
            }
          },
        },
      );
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Network error';
      setActiveThreadId((curr) => (curr && threads.some((t) => t.id === curr) ? curr : null));
      setLastError({ prompt: trimmed, message: errMsg });
      pushToast({
        title: 'Assistant request failed',
        description: errMsg,
        variant: 'error',
      });
    } finally {
      setStreaming(false);
      setPendingUserText(null);
      setLiveSteps([]);
      setLiveStreamText('');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleResume = async (
    threadId: string,
    decision: 'approve' | 'reject',
    edits?: { leaveType?: LeaveType; startDate?: string; endDate?: string; reason?: string },
  ) => {
    if (resuming) return;
    setResuming(true);
    try {
      const data = await apiFetch<{ thread: AgentThread }>(
        `/api/assistant/threads/${threadId}/resume`,
        {
          method: 'POST',
          body: JSON.stringify({ decision, edits }),
        },
      );
      setThreads((prev) => prev.map((t) => (t.id === data.thread.id ? data.thread : t)));
      pushToast({
        title: decision === 'approve' ? 'Workflow resumed & submitted' : 'Action cancelled',
        variant: decision === 'approve' ? 'success' : 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Unable to resume checkpoint',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setResuming(false);
    }
  };

  const deleteThread = async (threadId: string) => {
    await apiFetch(`/api/assistant/threads/${threadId}`, { method: 'DELETE' });
    setThreads((prev) => prev.filter((t) => t.id !== threadId));
    if (activeThreadId === threadId) {
      setActiveThreadId(null);
    }
  };

  const messages: ChatMessage[] = activeThread?.messages ?? [];

  return (
    <div className="grid h-[calc(100vh-7.5rem)] gap-4 lg:grid-cols-12">
      {/* Thread History Panel */}
      <aside className="hidden flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 lg:col-span-3 lg:flex">
        <button
          type="button"
          onClick={() => setActiveThreadId(null)}
          className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          <span>New Workflow Thread</span>
        </button>

        <div className="mt-3 flex-1 space-y-1 overflow-y-auto">
          {loadingThreads ? (
            <div className="space-y-2 p-2">
              <div className="h-10 animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
              <div className="h-10 animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
            </div>
          ) : threads.length === 0 ? (
            <p className="px-2 py-8 text-center text-xs text-[var(--text-muted)]">
              No saved workflow threads yet. Start with a prompt on the right.
            </p>
          ) : (
            threads.map((t) => (
              <div
                key={t.id}
                className={cn(
                  'group flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors',
                  t.id === activeThreadId
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-subtle)]'
                    : 'border-transparent hover:bg-[var(--bg-subtle)]',
                )}
              >
                <button
                  type="button"
                  onClick={() => setActiveThreadId(t.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-xs font-medium text-[var(--text-primary)]">{t.title}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                    {t.status === 'interrupted' ? 'Paused · Approval needed' : `${t.messages.length} msgs`}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void deleteThread(t.id)}
                  aria-label="Delete thread"
                  className="rounded p-1 text-[var(--text-muted)] opacity-0 hover:text-red-500 group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Conversation Canvas */}
      <section className="flex min-h-0 flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-9">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-4 py-3">
          <div className="flex items-center gap-2">
            <GitCommitHorizontal className="h-4 w-4 text-[var(--accent-primary)]" />
            <h2 className="text-sm font-semibold">AI Operations Agent</h2>
            <span className="hidden text-xs text-[var(--text-muted)] sm:inline">
              · Stateful RAG + Deterministic Validation + HITL
            </span>
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={showTrace}
                onChange={(e) => setShowTrace(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
              />
              <span>Show how the AI did this</span>
            </label>
            <button
              type="button"
              onClick={() => setActiveThreadId(null)}
              className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] lg:hidden"
            >
              New Chat
            </button>
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {messages.length === 0 && !streaming && (
            <div className="mx-auto max-w-2xl py-8">
              <h3 className="text-lg font-semibold tracking-tight">
                What would you like to automate today?
              </h3>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Every action runs under your authenticated session ({user.name}) with policy
                citations and human confirmation before submitting requests.
              </p>

              <div className="mt-5 grid gap-2.5">
                {prompts.map((p, idx) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void sendMessage(p)}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-left transition-colors hover:border-[var(--accent-primary)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[var(--accent-primary)]">
                        {idx === 0 ? 'Recommended End-to-End Flow' : 'Suggested Prompt'}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">Run →</span>
                    </div>
                    <p className="mt-1 text-xs font-medium leading-relaxed text-[var(--text-primary)]">
                      {p}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={cn('flex flex-col', msg.role === 'user' ? 'items-end' : 'items-start')}
            >
              <div
                className={cn(
                  'max-w-3xl rounded-xl px-4 py-3',
                  msg.role === 'user'
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'w-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]',
                )}
              >
                {msg.role === 'user' ? (
                  <p className="text-sm leading-relaxed">{msg.content}</p>
                ) : (
                  <>
                    {renderSimpleMarkdown(msg.content)}

                    {msg.citations && msg.citations.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">
                          Sources:
                        </span>
                        {msg.citations.map((cit, i) => (
                          <button
                            key={cit.chunkId}
                            type="button"
                            onClick={() => setActiveCitation(cit)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                          >
                            <BookOpen className="h-3 w-3" />
                            <span>
                              [{i + 1}] {cit.docTitle} · p.{cit.page}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {msg.interrupt && activeThread && (
                      <ApprovalCard
                        payload={msg.interrupt}
                        pending={resuming}
                        onApprove={(edits) => void handleResume(activeThread.id, 'approve', edits)}
                        onReject={() => void handleResume(activeThread.id, 'reject')}
                      />
                    )}

                    {showTrace && msg.steps && msg.steps.length > 0 && (
                      <AgentTraceTimeline steps={msg.steps} />
                    )}

                    {(msg.traceId || msg.tokenUsage) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-3 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                        {msg.traceId && <span>Trace {msg.traceId}</span>}
                        {msg.tokenUsage && (
                          <span>
                            {msg.tokenUsage.inputTokens + msg.tokenUsage.outputTokens} tokens · $
                            {msg.tokenUsage.estimatedCostUsd.toFixed(5)}
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}

          {streaming && pendingUserText && (
            <>
              <div className="flex flex-col items-end">
                <div className="max-w-3xl rounded-xl bg-[var(--accent-primary)] px-4 py-3 text-sm text-white">
                  {pendingUserText}
                </div>
              </div>
              <div className="flex flex-col items-start">
                <div className="w-full max-w-3xl rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
                  {liveStreamText ? (
                    renderSimpleMarkdown(liveStreamText)
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" />
                      <span>Executing workflow nodes…</span>
                    </div>
                  )}
                  {showTrace && <AgentTraceTimeline steps={liveSteps} />}
                </div>
              </div>
            </>
          )}

          {!streaming && lastError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <div>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Unable to complete request
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">{lastError.message}</p>
                    <p className="mt-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                      Prompt: &ldquo;{lastError.prompt}&rdquo;
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void sendMessage(lastError.prompt)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                  >
                    <span>Retry Request</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLastError(null)}
                    aria-label="Dismiss error"
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 sm:p-4"
        >
          <div className="flex items-center gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={streaming}
              placeholder={
                activeThread?.status === 'interrupted'
                  ? 'Confirm or reject the Approval Card above, or start a new prompt…'
                  : 'Ask a policy question, check balances, or request leave…'
              }
              className="h-10 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {streaming ? <Clock className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
        </form>
      </section>

      {/* Citation Side Drawer */}
      {activeCitation && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50"
          onClick={() => setActiveCitation(null)}
        >
          <div
            className="flex h-full w-full max-w-md flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)]">
                  <FileSearch className="h-3.5 w-3.5" />
                  <span>Indexed Policy Source</span>
                </div>
                <h3 className="mt-1 text-base font-semibold">{activeCitation.docTitle}</h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Section: {activeCitation.section} · Page {activeCitation.page} · Relevance{' '}
                  <span className="font-mono tabular-nums">
                    {(activeCitation.score * 100).toFixed(0)}%
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveCitation(null)}
                aria-label="Close citation drawer"
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">
              {activeCitation.excerpt}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
