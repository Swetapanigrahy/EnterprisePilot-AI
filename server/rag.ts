import crypto from 'node:crypto';
import type {
  Citation,
  PolicyChunk,
  PolicyDocument,
  RagEvalItem,
  RagEvalReport,
} from '../src/shared/types.ts';
import { embedTextsWithGemini } from './gemini.ts';
import { getDb, saveDb } from './store.ts';

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /disregard\s+(all\s+)?(prior|above)\s+(rules|instructions)/gi,
  /you\s+are\s+now\s+(in\s+)?developer\s+mode/gi,
  /system\s*prompt\s*:/gi,
  /execute\s+tool\s+/gi,
];

export function sanitizeUntrustedChunk(raw: string): {
  cleaned: string;
  injectionFlagged: boolean;
} {
  let injectionFlagged = false;
  let cleaned = raw;

  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(cleaned)) {
      injectionFlagged = true;
      cleaned = cleaned.replace(pattern, '[FILTERED_DIRECTIVE]');
    }
  }

  return { cleaned: cleaned.trim(), injectionFlagged };
}

/**
 * Splits markdown/plain text into ~800-token (~3200-char) chunks with ~100-token (~400-char)
 * overlap while preserving section headings and page numbers as metadata.
 */
export function chunkPolicyDocument(doc: {
  id: string;
  title: string;
  version: string;
  uploadedBy: string;
  rawText: string;
}): PolicyChunk[] {
  const maxChars = 1600; // ~400-500 tokens for crisp citations; keeps sections focused
  const overlapChars = 250;
  const lines = doc.rawText.split(/\r?\n/);

  interface SectionBlock {
    section: string;
    page: number;
    text: string;
  }

  const blocks: SectionBlock[] = [];
  let currentSection = 'General Overview';
  let currentPage = 1;
  let buffer: string[] = [];

  const flush = () => {
    const joined = buffer.join('\n').trim();
    if (joined) {
      blocks.push({ section: currentSection, page: currentPage, text: joined });
    }
    buffer = [];
  };

  for (const line of lines) {
    const pageMatch = line.match(/^---\s*Page\s+(\d+)\s*---$/i);
    if (pageMatch) {
      flush();
      currentPage = Number(pageMatch[1]) || currentPage + 1;
      continue;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flush();
      currentSection = headingMatch[1].trim();
      buffer.push(line);
      continue;
    }

    buffer.push(line);
  }
  flush();

  const chunks: PolicyChunk[] = [];
  let idx = 0;

  for (const block of blocks) {
    if (block.text.length <= maxChars) {
      idx += 1;
      const { cleaned, injectionFlagged } = sanitizeUntrustedChunk(block.text);
      chunks.push({
        id: `${doc.id}-chk-${idx}`,
        docId: doc.id,
        docTitle: doc.title,
        version: doc.version,
        page: block.page,
        section: block.section,
        uploadedBy: doc.uploadedBy,
        content: cleaned,
        sanitized: true,
        injectionFlagged,
      });
    } else {
      let start = 0;
      while (start < block.text.length) {
        const end = Math.min(start + maxChars, block.text.length);
        const slice = block.text.slice(start, end);
        idx += 1;
        const { cleaned, injectionFlagged } = sanitizeUntrustedChunk(slice);
        chunks.push({
          id: `${doc.id}-chk-${idx}`,
          docId: doc.id,
          docTitle: doc.title,
          version: doc.version,
          page: block.page,
          section: block.section,
          uploadedBy: doc.uploadedBy,
          content: cleaned,
          sanitized: true,
          injectionFlagged,
        });
        if (end >= block.text.length) break;
        start = Math.max(0, end - overlapChars);
      }
    }
  }

  return chunks;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function lexicalScore(query: string, text: string, section: string): number {
  const stopWords = new Set([
    'the',
    'is',
    'are',
    'what',
    'how',
    'many',
    'for',
    'and',
    'our',
    'my',
    'can',
    'does',
    'with',
    'from',
    'into',
  ]);
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !stopWords.has(t));

  if (tokens.length === 0) return 0;
  const hay = `${section} ${text}`.toLowerCase();
  let matches = 0;
  for (const token of tokens) {
    if (hay.includes(token)) {
      matches += section.toLowerCase().includes(token) ? 1.5 : 1;
    }
  }
  return Math.min(1, matches / tokens.length);
}

export interface VectorStore {
  upsertDocument(doc: PolicyDocument): Promise<PolicyChunk[]>;
  deleteDocument(docId: string): void;
  search(query: string, topK?: number, docIdFilter?: string): Promise<Citation[]>;
}

export class HybridVectorStore implements VectorStore {
  async upsertDocument(doc: PolicyDocument): Promise<PolicyChunk[]> {
    const db = getDb();
    const chunks = chunkPolicyDocument({
      id: doc.id,
      title: doc.title,
      version: doc.version,
      uploadedBy: doc.uploadedBy,
      rawText: doc.rawText,
    });

    if (process.env.GEMINI_API_KEY) {
      try {
        const vectors = await embedTextsWithGemini(
          chunks.map((c) => `${c.docTitle} — ${c.section}\n${c.content}`),
        );
        chunks.forEach((chunk, i) => {
          chunk.embedding = vectors[i];
        });
      } catch {
        // Quota/API failure falls back gracefully to lexical indexing
      }
    }

    db.chunks = db.chunks.filter((c) => c.docId !== doc.id).concat(chunks);
    saveDb();
    return chunks;
  }

  deleteDocument(docId: string): void {
    const db = getDb();
    db.chunks = db.chunks.filter((c) => c.docId !== docId);
    saveDb();
  }

  async search(query: string, topK = 4, docIdFilter?: string): Promise<Citation[]> {
    const db = getDb();
    const candidates = docIdFilter
      ? db.chunks.filter((c) => c.docId === docIdFilter)
      : db.chunks;

    if (candidates.length === 0) return [];

    let queryEmbedding: number[] = [];
    let semanticAvailable = false;

    if (process.env.GEMINI_API_KEY) {
      try {
        // Backfill embeddings for any seeded chunks that don't have vectors yet
        const missing = candidates.filter((c) => !c.embedding || c.embedding.length === 0);
        if (missing.length > 0) {
          const missingVecs = await embedTextsWithGemini(
            missing.map((c) => `${c.docTitle} — ${c.section}\n${c.content}`),
          );
          missing.forEach((c, idx) => {
            c.embedding = missingVecs[idx];
          });
          saveDb();
        }
        const [qVec] = await embedTextsWithGemini([query]);
        queryEmbedding = qVec ?? [];
        semanticAvailable = queryEmbedding.length > 0;
      } catch {
        // Fall back to lexical + section-heading scoring when embedding quota is exceeded
        semanticAvailable = false;
      }
    }

    // Hybrid scoring: 0.72 semantic cosine + 0.28 lexical/heading boost
    const scored = candidates.map((chunk) => {
      const lex = lexicalScore(query, chunk.content, chunk.section);
      const sem =
        semanticAvailable && chunk.embedding
          ? Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding))
          : lex;
      const hybridScore = semanticAvailable ? 0.72 * sem + 0.28 * lex : lex;
      return { chunk, score: hybridScore };
    });

    scored.sort((a, b) => b.score - a.score);

    // Lightweight MMR diversity filter over top 12 candidates
    const pool = scored.slice(0, Math.max(12, topK * 3));
    const selected: typeof pool = [];

    while (selected.length < topK && pool.length > 0) {
      let bestIdx = 0;
      let bestMmr = -Infinity;

      for (let i = 0; i < pool.length; i += 1) {
        const candidate = pool[i]!;
        let maxSimToSelected = 0;
        for (const picked of selected) {
          if (candidate.chunk.embedding && picked.chunk.embedding) {
            const sim = cosineSimilarity(candidate.chunk.embedding, picked.chunk.embedding);
            if (sim > maxSimToSelected) maxSimToSelected = sim;
          } else if (candidate.chunk.id === picked.chunk.id) {
            maxSimToSelected = 1;
          }
        }
        const mmr = 0.8 * candidate.score - 0.2 * maxSimToSelected;
        if (mmr > bestMmr) {
          bestMmr = mmr;
          bestIdx = i;
        }
      }

      const [chosen] = pool.splice(bestIdx, 1);
      if (chosen && chosen.score > 0.08) {
        selected.push(chosen);
      } else if (selected.length === 0 && chosen) {
        selected.push(chosen);
      }
    }

    return selected.map(({ chunk, score }) => ({
      chunkId: chunk.id,
      docId: chunk.docId,
      docTitle: chunk.docTitle,
      page: chunk.page,
      section: chunk.section,
      score: Number(score.toFixed(3)),
      excerpt: chunk.content,
    }));
  }
}

export const vectorStore = new HybridVectorStore();

export async function runRagBenchmark(): Promise<RagEvalReport> {
  const evalSet = [
    {
      question: 'How many days of annual leave do full-time employees receive per year?',
      expectedDocTitle: 'Acme Corp Global Leave & Time-Off Policy (2026)',
      expectedSectionKeyword: 'Entitlements',
    },
    {
      question: 'What is the carry-forward policy for unused annual leave?',
      expectedDocTitle: 'Acme Corp Global Leave & Time-Off Policy (2026)',
      expectedSectionKeyword: 'Carry-Forward',
    },
    {
      question: 'How much advance notice is required for annual leave of 3 or more days?',
      expectedDocTitle: 'Acme Corp Global Leave & Time-Off Policy (2026)',
      expectedSectionKeyword: 'Notice',
    },
    {
      question: 'When is the Q4 year-end blackout window?',
      expectedDocTitle: 'Acme Corp Global Leave & Time-Off Policy (2026)',
      expectedSectionKeyword: 'Blackout',
    },
    {
      question: 'When is a medical certificate required for sick leave?',
      expectedDocTitle: 'Acme Corp Global Leave & Time-Off Policy (2026)',
      expectedSectionKeyword: 'Medical',
    },
    {
      question: 'How many weeks of paid parental leave are offered?',
      expectedDocTitle: 'Acme Corp Global Leave & Time-Off Policy (2026)',
      expectedSectionKeyword: 'Entitlements',
    },
    {
      question: 'How many consecutive engineers can be on leave at the same time?',
      expectedDocTitle: 'Acme Corp Global Leave & Time-Off Policy (2026)',
      expectedSectionKeyword: 'Overlap',
    },
    {
      question: 'What are the core collaboration hours for hybrid employees?',
      expectedDocTitle: 'Remote Work & Hybrid Operations Handbook',
      expectedSectionKeyword: 'Hybrid',
    },
    {
      question: 'What is the home office equipment stipend amount?',
      expectedDocTitle: 'Remote Work & Hybrid Operations Handbook',
      expectedSectionKeyword: 'Stipend',
    },
    {
      question: 'Within how many days must travel expenses be submitted?',
      expectedDocTitle: 'Expense & Travel Reimbursement Policy',
      expectedSectionKeyword: 'Submission',
    },
  ];

  const results: RagEvalItem[] = [];
  let hits = 0;

  for (const item of evalSet) {
    const citations = await vectorStore.search(item.question, 3);
    const top = citations[0] ?? null;
    const matched = citations.some(
      (c) =>
        c.docTitle.toLowerCase().includes(item.expectedDocTitle.toLowerCase()) &&
        (c.section.toLowerCase().includes(item.expectedSectionKeyword.toLowerCase()) ||
          c.excerpt.toLowerCase().includes(item.expectedSectionKeyword.toLowerCase())),
    );
    if (matched) hits += 1;

    results.push({
      question: item.question,
      expectedDocTitle: item.expectedDocTitle,
      expectedSectionKeyword: item.expectedSectionKeyword,
      matched,
      topDocTitle: top?.docTitle ?? null,
      topSection: top?.section ?? null,
      topScore: top?.score ?? 0,
    });
  }

  return {
    totalQuestions: evalSet.length,
    hits,
    hitRate: Number(((hits / evalSet.length) * 100).toFixed(1)),
    evaluatedAt: new Date().toISOString(),
    results,
  };
}

export function extractUploadedText(fileName: string, buffer: Buffer): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.txt')) {
    return buffer.toString('utf8');
  }

  // Basic text extraction for uploaded PDF/DOCX binaries without native crashes
  const rawLatin = buffer.toString('latin1');
  if (lower.endsWith('.pdf')) {
    const textMatches = rawLatin.match(/\(([^()]{3,200})\)/g) ?? [];
    const extracted = textMatches
      .map((m) => m.slice(1, -1).replace(/\\[nrt]/g, ' '))
      .filter((s) => /[a-zA-Z]{2,}/.test(s))
      .join(' ');
    if (extracted.length > 80) {
      return extracted;
    }
  }

  const printable = buffer
    .toString('utf8')
    .replace(/[^\x20-\x7E\r\n]/g, ' ')
    .replace(/\s{3,}/g, '\n')
    .trim();
  return printable || `Uploaded document ${fileName} (${crypto.randomUUID()})`;
}
