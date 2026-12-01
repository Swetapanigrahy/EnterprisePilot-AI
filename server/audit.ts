import crypto from 'node:crypto';
import type { AuditEntry, UserRole } from '../src/shared/types.ts';
import { getDb, saveDb } from './store.ts';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'secret',
  'apiKey',
  'authorization',
  'cookie',
  'jwt',
]);

export function redactSensitiveData(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { value: typeof input === 'string' ? redactString(input) : input };
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(k) || k.toLowerCase().includes('secret') || k.toLowerCase().includes('password')) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      out[k] = redactString(v);
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = redactSensitiveData(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function redactString(value: string): string {
  // Redact email addresses partially and potential SSN/bearer strings
  return value
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, (m) => {
      const [local, domain] = m.split('@');
      return `${(local ?? '').slice(0, 2)}***@${domain ?? ''}`;
    })
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_SSN]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
}

export function computeAuditHash(
  prevHash: string,
  payload: Omit<AuditEntry, 'hash' | 'prevHash'>,
): string {
  const canonical = JSON.stringify({
    prevHash,
    id: payload.id,
    sequence: payload.sequence,
    traceId: payload.traceId,
    userId: payload.userId,
    role: payload.role,
    action: payload.action,
    category: payload.category,
    status: payload.status,
    latencyMs: payload.latencyMs,
    inputRedacted: payload.inputRedacted,
    outputRedacted: payload.outputRedacted,
    tokenUsage: payload.tokenUsage ?? null,
    timestamp: payload.timestamp,
  });

  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function appendAuditEntry(params: {
  traceId: string;
  userId: string;
  userName: string;
  role: UserRole;
  action: string;
  category: AuditEntry['category'];
  status: AuditEntry['status'];
  latencyMs: number;
  input?: unknown;
  output?: unknown;
  tokenUsage?: AuditEntry['tokenUsage'];
}): AuditEntry {
  const db = getDb();
  const last = db.auditLogs[db.auditLogs.length - 1];
  const prevHash = last ? last.hash : '0'.repeat(64);
  const sequence = last ? last.sequence + 1 : 1;

  const base: Omit<AuditEntry, 'hash' | 'prevHash'> = {
    id: `AUD-${String(sequence).padStart(4, '0')}`,
    sequence,
    traceId: params.traceId,
    userId: params.userId,
    userName: params.userName,
    role: params.role,
    action: params.action,
    category: params.category,
    status: params.status,
    latencyMs: Math.round(params.latencyMs),
    inputRedacted: redactSensitiveData(params.input ?? {}),
    outputRedacted: redactSensitiveData(params.output ?? {}),
    tokenUsage: params.tokenUsage,
    timestamp: new Date().toISOString(),
  };

  const hash = computeAuditHash(prevHash, base);
  const entry: AuditEntry = { ...base, prevHash, hash };
  db.auditLogs.push(entry);
  saveDb();
  return entry;
}

export function verifyAuditChain(): {
  valid: boolean;
  totalEntries: number;
  brokenAtId: string | null;
  verifiedAt: string;
} {
  const db = getDb();
  let expectedPrev = '0'.repeat(64);

  for (const entry of db.auditLogs) {
    if (entry.prevHash !== expectedPrev) {
      return {
        valid: false,
        totalEntries: db.auditLogs.length,
        brokenAtId: entry.id,
        verifiedAt: new Date().toISOString(),
      };
    }

    const { hash, prevHash, ...rest } = entry;
    const recomputed = computeAuditHash(prevHash, rest);
    if (recomputed !== hash) {
      return {
        valid: false,
        totalEntries: db.auditLogs.length,
        brokenAtId: entry.id,
        verifiedAt: new Date().toISOString(),
      };
    }
    expectedPrev = hash;
  }

  return {
    valid: true,
    totalEntries: db.auditLogs.length,
    brokenAtId: null,
    verifiedAt: new Date().toISOString(),
  };
}

export function auditEntriesToCsv(entries: AuditEntry[]): string {
  const headers = [
    'ID',
    'Sequence',
    'Timestamp',
    'TraceID',
    'User',
    'Role',
    'Category',
    'Action',
    'Status',
    'LatencyMs',
    'Tokens',
    'CostUSD',
    'Hash',
    'PrevHash',
  ];

  const escape = (v: unknown) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };

  const rows = entries.map((e) => [
    e.id,
    e.sequence,
    e.timestamp,
    e.traceId,
    e.userName,
    e.role,
    e.category,
    e.action,
    e.status,
    e.latencyMs,
    e.tokenUsage ? e.tokenUsage.inputTokens + e.tokenUsage.outputTokens : 0,
    e.tokenUsage ? e.tokenUsage.estimatedCostUsd.toFixed(5) : '0',
    e.hash,
    e.prevHash,
  ]);

  return [headers.join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
}
