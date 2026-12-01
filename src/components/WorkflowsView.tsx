import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  Database,
  GitBranch,
  PauseCircle,
  Play,
  ShieldCheck,
} from 'lucide-react';
import type { WorkflowNodeSpec, WorkflowOverview } from '../shared/types.js';
import { apiFetch, cn } from '../lib/api.js';
import { useToast } from './ToastContext.js';

interface WorkflowsViewProps {
  onAskAssistant: (prompt: string) => void;
}

const QUICK_SCENARIOS = [
  {
    title: 'End-to-End Leave + Policy + HITL Interrupt',
    prompt:
      'Analyze our company leave policy, check my remaining leave balance, and submit a leave request for 12 to 14 December for a family function.',
    description:
      'Executes all 9 workflow nodes: intent parsing, hybrid RAG citation, deterministic rule validation, and persistent approval card.',
  },
  {
    title: 'Blackout Window Detection (Dec 22–31)',
    prompt:
      'Check if I can take annual leave from December 23 to December 26 and explain the company blackout rules.',
    description:
      'Demonstrates deterministic Q4 freeze detection and grounded policy citations from Section 4.',
  },
  {
    title: 'Expense Policy Threshold Inquiry',
    prompt:
      'What are the Acme Corp hotel lodging caps, meal per diem limits, and $500 pre-approval rules?',
    description:
      'Routes through hybrid RAG retrieval across Expense & Travel Reimbursement Policy v3.1.',
  },
];

function KindLabel({ kind }: { kind: WorkflowNodeSpec['kind'] }) {
  const map: Record<WorkflowNodeSpec['kind'], { label: string; cls: string }> = {
    llm: { label: 'LLM Structured', cls: 'text-blue-600 dark:text-blue-400' },
    rag: { label: 'Hybrid RAG', cls: 'text-indigo-600 dark:text-indigo-400' },
    deterministic: { label: 'Deterministic Tool', cls: 'text-emerald-600 dark:text-emerald-400' },
    guardrail: { label: 'Policy Guardrail', cls: 'text-amber-600 dark:text-amber-400' },
    interrupt: { label: 'HITL Checkpoint', cls: 'text-amber-600 dark:text-amber-400' },
    execution: { label: 'Idempotent Write', cls: 'text-emerald-600 dark:text-emerald-400' },
    audit: { label: 'SHA-256 Audit', cls: 'text-[var(--text-secondary)]' },
  };
  const info = map[kind];
  return <span className={cn('font-mono text-[11px] font-medium', info.cls)}>{info.label}</span>;
}

export function WorkflowsView({ onAskAssistant }: WorkflowsViewProps) {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<WorkflowOverview | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('understand_intent');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<WorkflowOverview>('/api/workflows/overview')
      .then((res) => {
        setOverview(res);
        if (res.nodes.length > 0) {
          setSelectedNodeId(res.nodes[0]!.id);
        }
      })
      .catch((err) => {
        pushToast({
          title: 'Failed to load workflow architecture',
          description: err instanceof Error ? err.message : 'Error',
          variant: 'error',
        });
      })
      .finally(() => setLoading(false));
  }, []);

  const selectedNode =
    overview?.nodes.find((n) => n.id === selectedNodeId) ?? overview?.nodes[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Agent Workflows & StateGraph</h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Interactive 9-node orchestration graph, safety invariants, and disk-persisted HITL
            checkpoints
          </p>
        </div>

        <button
          type="button"
          onClick={() => onAskAssistant(QUICK_SCENARIOS[0]!.prompt)}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
        >
          <Play className="h-4 w-4" />
          <span>Run Killer Feature Demo</span>
        </button>
      </div>

      {loading || !overview ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="h-80 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-7" />
          <div className="h-80 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-5" />
        </div>
      ) : (
        <>
          {/* Runtime Telemetry KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs font-medium text-[var(--text-muted)]">Graph Architecture</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {overview.nodes.length} Nodes
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Stateful HITL + SSE Streaming
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs font-medium text-[var(--text-muted)]">Agent Runs Logged</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {overview.stats.totalRuns}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Avg trace latency {overview.stats.avgLatencyMs}ms
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs font-medium text-[var(--text-muted)]">Paused Checkpoints</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {overview.stats.interruptedThreads}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Awaiting human confirmation
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs font-medium text-[var(--text-muted)]">Checkpointer Store</p>
              <p className="mt-2 font-mono text-xs font-semibold text-[var(--text-primary)]">
                {overview.checkpointBackend}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Survives refreshes & restarts
              </p>
            </div>
          </div>

          {/* Interactive 9-Node StateGraph & Node Inspector */}
          <div className="grid gap-4 lg:grid-cols-12">
            <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-[var(--accent-primary)]" />
                  <h2 className="text-sm font-semibold">{overview.graphName}</h2>
                </div>
                <span className="text-xs text-[var(--text-muted)]">Click any node to inspect</span>
              </div>

              <div className="space-y-2">
                {overview.nodes.map((node, index) => {
                  const selected = selectedNode?.id === node.id;
                  return (
                    <div key={node.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedNodeId(node.id)}
                        className={cn(
                          'flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors',
                          selected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-subtle)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--text-muted)]',
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-mono text-xs font-semibold tabular-nums">
                            {node.order}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                              {node.label}
                            </p>
                            <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                              {node.id}
                            </p>
                          </div>
                        </div>
                        <KindLabel kind={node.kind} />
                      </button>
                      {index < overview.nodes.length - 1 && (
                        <div className="ml-6 h-2 w-px bg-[var(--border-hairline)]" />
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Inspector + Active Checkpoints */}
            <div className="space-y-4 lg:col-span-5">
              {selectedNode && (
                <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
                  <div className="flex items-start justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                    <div>
                      <p className="font-mono text-[11px] text-[var(--accent-primary)]">
                        Node 0{selectedNode.order} · {selectedNode.id}
                      </p>
                      <h3 className="mt-0.5 text-base font-semibold">{selectedNode.label}</h3>
                    </div>
                    <Cpu className="h-4 w-4 text-[var(--text-muted)]" />
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {selectedNode.summary}
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                      <p className="mb-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                        Inputs
                      </p>
                      <ul className="space-y-1 font-mono text-[11px] text-[var(--text-secondary)]">
                        {selectedNode.inputs.map((i) => (
                          <li key={i}>{i}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                      <p className="mb-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                        Outputs
                      </p>
                      <ul className="space-y-1 font-mono text-[11px] text-[var(--text-secondary)]">
                        {selectedNode.outputs.map((o) => (
                          <li key={o}>{o}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Safety Invariants</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                      {selectedNode.guardrails.map((g) => (
                        <li key={g} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <span>{g}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              )}

              {/* Checkpoints */}
              <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-[var(--accent-primary)]" />
                    <h3 className="text-sm font-semibold">Persisted Thread Checkpoints</h3>
                  </div>
                </div>
                {overview.checkpoints.length === 0 ? (
                  <p className="py-4 text-xs text-[var(--text-muted)]">
                    No active checkpoints yet. Launch a scenario below to watch node execution live.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-hairline)]">
                    {overview.checkpoints.map((cp) => (
                      <div key={cp.threadId} className="py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-[var(--text-primary)]">
                            {cp.title}
                          </span>
                          <span
                            className={cn(
                              'inline-flex shrink-0 items-center gap-1 font-mono text-[11px]',
                              cp.status === 'interrupted'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400',
                            )}
                          >
                            {cp.status === 'interrupted' && <PauseCircle className="h-3 w-3" />}
                            {cp.status}
                          </span>
                        </div>
                        {cp.pendingSummary && (
                          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                            {cp.pendingSummary}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* Quick Launch Scenarios */}
          <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="mb-4 flex items-center gap-2">
              <Bot className="h-4 w-4 text-[var(--accent-primary)]" />
              <h2 className="text-sm font-semibold">Launch Guided Agent Scenarios</h2>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {QUICK_SCENARIOS.map((sc) => (
                <button
                  key={sc.title}
                  type="button"
                  onClick={() => onAskAssistant(sc.prompt)}
                  className="flex flex-col justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-left transition-colors hover:border-[var(--accent-primary)]"
                >
                  <div>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">{sc.title}</p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {sc.description}
                    </p>
                  </div>
                  <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)]">
                    <span>Open in AI Assistant</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </div>
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
