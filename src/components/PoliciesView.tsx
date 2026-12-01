import { useEffect, useState } from 'react';
import { BookOpen, Bot, FileText, Search } from 'lucide-react';
import type { PolicyFullDocument } from '../shared/types.js';
import { apiFetch, cn } from '../lib/api.js';
import { useToast } from './ToastContext.js';

interface PoliciesViewProps {
  onAskAssistant: (prompt: string) => void;
}

function renderPolicyBody(text: string) {
  const lines = text.split('\n');
  return (
    <div className="space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2.5 pl-1">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--accent-primary)]" />
              <span className="flex-1">{renderInlineBold(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}

function renderInlineBold(text: string) {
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
          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-primary)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function PoliciesView({ onAskAssistant }: PoliciesViewProps) {
  const { pushToast } = useToast();
  const [policies, setPolicies] = useState<PolicyFullDocument[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ policies: PolicyFullDocument[] }>('/api/policies')
      .then((res) => {
        setPolicies(res.policies);
        if (res.policies.length > 0) {
          setSelectedId(res.policies[0]!.id);
        }
      })
      .catch((err) => {
        pushToast({
          title: 'Failed to load policy library',
          description: err instanceof Error ? err.message : 'Error',
          variant: 'error',
        });
      })
      .finally(() => setLoading(false));
  }, []);

  const filteredPolicies = policies.filter(
    (p) =>
      p.title.toLowerCase().includes(query.toLowerCase()) ||
      p.rawText.toLowerCase().includes(query.toLowerCase()),
  );

  const activeDoc =
    filteredPolicies.find((p) => p.id === selectedId) ?? filteredPolicies[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Company Policy Library</h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Browse verified Acme Corp employee handbooks indexed in the RAG Knowledge Base
          </p>
        </div>

        {activeDoc && (
          <button
            type="button"
            onClick={() =>
              onAskAssistant(
                `Summarize the key rules and eligibility requirements from "${activeDoc.title}".`,
              )
            }
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
          >
            <Bot className="h-4 w-4" />
            <span>Ask AI About This Policy</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="h-72 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-4" />
          <div className="h-96 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-8" />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Document Selector */}
          <aside className="space-y-3 lg:col-span-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter handbooks or keywords…"
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              />
            </div>

            <div className="space-y-2">
              {filteredPolicies.map((doc) => {
                const selected = activeDoc?.id === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedId(doc.id)}
                    className={cn(
                      'w-full rounded-xl border p-4 text-left transition-colors',
                      selected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-subtle)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)]',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {doc.title}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      v{doc.version} · {doc.sections.length} sections · {doc.chunkCount} chunks
                    </p>
                  </button>
                );
              })}

              {filteredPolicies.length === 0 && (
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-muted)]">
                  No policy documents match "{query}".
                </div>
              )}
            </div>
          </aside>

          {/* Policy Reader */}
          <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-8">
            {!activeDoc ? (
              <div className="py-16 text-center text-sm text-[var(--text-muted)]">
                Select a policy handbook to read its sections.
              </div>
            ) : (
              <div className="space-y-6">
                <div className="border-b border-[var(--border-hairline)] pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-primary)]">
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Verified Company Handbook</span>
                    </div>
                    <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                      {activeDoc.fileName} · Version {activeDoc.version}
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-xl font-semibold tracking-tight">{activeDoc.title}</h2>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Maintained by {activeDoc.uploadedByName} · Indexed {activeDoc.chunkCount} vector
                    passages
                  </p>
                </div>

                {/* Section Quick Jump */}
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
                  <p className="mb-2 text-[11px] font-semibold text-[var(--text-muted)]">
                    Table of Contents
                  </p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {activeDoc.sections.map((sec) => (
                      <a
                        key={sec.id}
                        href={`#policy-sec-${sec.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          document
                            .getElementById(`policy-sec-${sec.id}`)
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="flex items-center justify-between rounded px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <span className="truncate">{sec.heading}</span>
                        <span className="ml-2 shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                          p.{sec.page}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>

                {/* Sections */}
                <div className="space-y-6">
                  {activeDoc.sections.map((sec) => (
                    <article
                      key={sec.id}
                      id={`policy-sec-${sec.id}`}
                      className="space-y-2.5 border-b border-[var(--border-hairline)] pb-5 last:border-b-0 last:pb-0"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-base font-semibold text-[var(--text-primary)]">
                          {sec.heading}
                        </h3>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                          Page {sec.page}
                        </span>
                      </div>
                      {renderPolicyBody(sec.body)}
                    </article>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
