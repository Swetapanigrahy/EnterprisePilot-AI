import { useEffect, useState, type FormEvent } from 'react';
import { BarChart3, Eye, FileText, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import type { PolicyChunk, PolicyDocument, RagEvalReport } from '../shared/types.js';
import { apiFetch } from '../lib/api.js';
import { useToast } from './ToastContext.js';

interface DocumentSummary extends Omit<PolicyDocument, 'rawText'> {
  preview: string;
}

export function DocumentsView() {
  const { pushToast } = useToast();
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState('');
  const [version, setVersion] = useState('1.0');
  const [file, setFile] = useState<File | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [inspecting, setInspecting] = useState<{
    document: PolicyDocument;
    chunks: (PolicyChunk & { hasEmbedding: boolean })[];
  } | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evalReport, setEvalReport] = useState<RagEvalReport | null>(null);

  const loadDocs = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ documents: DocumentSummary[] }>('/api/documents');
      setDocs(data.documents);
    } catch (err) {
      pushToast({
        title: 'Failed to load knowledge base',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDocs();
  }, []);

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!file && !pasteText.trim()) {
      pushToast({ title: 'Select a file or paste policy markdown', variant: 'error' });
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('title', title || file?.name || 'Company Policy');
      fd.append('version', version);
      if (file) fd.append('file', file);
      if (pasteText.trim()) fd.append('text', pasteText);

      await apiFetch('/api/documents/upload', { method: 'POST', body: fd });
      pushToast({ title: 'Policy document indexed into vector store', variant: 'success' });
      setTitle('');
      setFile(null);
      setPasteText('');
      await loadDocs();
    } catch (err) {
      pushToast({
        title: 'Ingestion failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleInspect = async (id: string) => {
    const data = await apiFetch<{
      document: PolicyDocument;
      chunks: (PolicyChunk & { hasEmbedding: boolean })[];
    }>(`/api/documents/${id}/chunks`);
    setInspecting(data);
  };

  const handleReindex = async (id: string) => {
    try {
      await apiFetch(`/api/documents/${id}/reindex`, { method: 'POST' });
      pushToast({ title: 'Document re-embedded & re-indexed', variant: 'success' });
      await loadDocs();
    } catch (err) {
      pushToast({
        title: 'Re-index failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/documents/${id}`, { method: 'DELETE' });
    pushToast({ title: 'Document removed from index', variant: 'info' });
    await loadDocs();
  };

  const handleRunEval = async () => {
    setEvaluating(true);
    try {
      const report = await apiFetch<RagEvalReport>('/api/documents/evaluate', { method: 'POST' });
      setEvalReport(report);
      pushToast({
        title: `RAG Benchmark: ${report.hitRate}% hit rate (${report.hits}/${report.totalQuestions})`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Benchmark failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Knowledge Base (RAG)</h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Heading-aware chunking, prompt-injection sanitization, and Gemini vector embeddings
          </p>
        </div>
        <button
          type="button"
          disabled={evaluating}
          onClick={() => void handleRunEval()}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 text-xs font-medium hover:border-[var(--accent-primary)] disabled:opacity-50"
        >
          <BarChart3 className="h-4 w-4 text-[var(--accent-primary)]" />
          <span>{evaluating ? 'Running 10-Q Eval…' : 'Run 10-Q RAG Benchmark'}</span>
        </button>
      </div>

      {/* Upload Form */}
      <form
        onSubmit={handleUpload}
        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
      >
        <h2 className="text-sm font-semibold">Ingest New Policy Document</h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Supports `.md`, `.txt`, and `.pdf` files, or direct Markdown text entry.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Document Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. 2026 Parental & Sabbatical Policy"
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Version</label>
            <input
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 font-mono text-xs"
            />
          </div>
        </div>

        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-center hover:border-[var(--accent-primary)]">
            <Upload className="h-5 w-5 text-[var(--text-muted)]" />
            <span className="mt-1.5 text-xs font-medium">
              {file ? file.name : 'Choose MD, TXT, or PDF file'}
            </span>
            <input
              type="file"
              accept=".md,.txt,.pdf"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <textarea
            rows={3}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="Or paste Markdown policy text directly (## Section Headings preserved as metadata)…"
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
          />
        </div>

        <div className="mt-3 flex justify-end">
          <button
            type="submit"
            disabled={uploading}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{uploading ? 'Chunking & Embedding…' : 'Upload & Index'}</span>
          </button>
        </div>
      </form>

      {/* Benchmark Report */}
      {evalReport && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <div>
              <h3 className="text-sm font-semibold">Retrieval Quality Evaluation (10 Q&A Pairs)</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Hit Rate: <span className="font-mono font-semibold">{evalReport.hitRate}%</span> (
                {evalReport.hits}/{evalReport.totalQuestions} matched expected section & source)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEvalReport(null)}
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 divide-y divide-[var(--border-hairline)] text-xs">
            {evalReport.results.map((r) => (
              <div key={r.question} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-[var(--text-primary)]">{r.question}</span>
                <span
                  className={
                    r.matched
                      ? 'font-mono text-emerald-600 dark:text-emerald-400'
                      : 'font-mono text-red-600 dark:text-red-400'
                  }
                >
                  {r.matched ? `HIT (${r.topScore})` : 'MISS'} · {r.topSection ?? 'None'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Document Table */}
      <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        {loading ? (
          <div className="p-6 text-xs text-[var(--text-muted)]">Loading indexed documents…</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Title & File</th>
                  <th className="px-4 py-3 font-medium">Version</th>
                  <th className="px-4 py-3 font-medium text-right">Chunks</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {docs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-[var(--bg-subtle)]/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                        <div>
                          <p className="text-xs font-semibold text-[var(--text-primary)]">
                            {doc.title}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--text-muted)]">
                            {doc.fileName} · Uploaded by {doc.uploadedByName}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">v{doc.version}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {doc.chunkCount}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      {doc.status}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleInspect(doc.id)}
                          title="Inspect chunks"
                          className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReindex(doc.id)}
                          title="Re-index embeddings"
                          className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(doc.id)}
                          title="Delete document"
                          className="rounded p-1.5 text-red-600 hover:bg-red-500/10 dark:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Chunk Inspector Drawer */}
      {inspecting && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50"
          onClick={() => setInspecting(null)}
        >
          <div
            className="flex h-full w-full max-w-xl flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-[var(--border-hairline)] pb-4">
              <div>
                <h3 className="text-base font-semibold">{inspecting.document.title}</h3>
                <p className="mt-0.5 font-mono text-xs text-[var(--text-muted)]">
                  {inspecting.chunks.length} chunks · Version {inspecting.document.version}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex-1 space-y-3 overflow-y-auto">
              {inspecting.chunks.map((chk) => (
                <div
                  key={chk.id}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
                >
                  <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)]">
                    <span>
                      {chk.section} · p.{chk.page}
                    </span>
                    <span>
                      {chk.hasEmbedding ? 'Vectorized' : 'Lexical ready'}
                      {chk.injectionFlagged ? ' · Sanitized' : ''}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-secondary)]">
                    {chk.content}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
