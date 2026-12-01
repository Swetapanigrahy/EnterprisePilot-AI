import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import type {
  DashboardMetrics,
  ExpenseClaim,
  PolicyDocument,
  PolicyFullDocument,
  PolicySection,
  WorkflowNodeSpec,
  WorkflowOverview,
} from './src/shared/types.ts';
import {
  AUTH_COOKIE_NAME,
  authenticate,
  getAuthCookieOptions,
  requireRole,
  signAuthToken,
  toPublicUser,
  verifyPassword,
} from './server/auth.ts';
import { appendAuditEntry, auditEntriesToCsv, verifyAuditChain } from './server/audit.ts';
import { executeAgentRun, resumeInterruptedThread } from './server/agent.ts';
import { getLastGeminiDiagnostic } from './server/gemini.ts';
import {
  cancelLeaveRequest,
  createLeaveRequest,
  decideLeaveRequest,
  getUserBalance,
  validateLeaveRules,
} from './server/leave.ts';
import { extractUploadedText, runRagBenchmark, vectorStore } from './server/rag.ts';
import { getDb, resetDemoDb, saveDb } from './server/store.ts';

const PORT = Number(process.env.PORT) || 3000;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

// Simple per-user sliding window rate limiter for agent chat calls
const agentRateBucket = new Map<string, number[]>();
function checkAgentRateLimit(userId: string): boolean {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const timestamps = (agentRateBucket.get(userId) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= 25) {
    agentRateBucket.set(userId, timestamps);
    return false;
  }
  timestamps.push(now);
  agentRateBucket.set(userId, timestamps);
  return true;
}

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(6),
});

const leaveRequestSchema = z.object({
  leaveType: z.enum(['annual', 'sick', 'casual', 'unpaid', 'parental']),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().min(3).max(500),
  idempotencyKey: z.string().optional(),
});

const approvalDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  comment: z.string().max(500).optional(),
});

const chatInputSchema = z.object({
  threadId: z.string().optional(),
  message: z.string().min(1).max(2000),
});

const resumeSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  edits: z
    .object({
      leaveType: z.enum(['annual', 'sick', 'casual', 'unpaid', 'parental']).optional(),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      reason: z.string().min(2).max(500).optional(),
    })
    .optional(),
});

const expenseCreateSchema = z.object({
  category: z.enum(['travel', 'lodging', 'meals', 'equipment']),
  amountUsd: z.number().positive().max(25000),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  merchant: z.string().trim().min(2).max(120),
  description: z.string().trim().min(3).max(400),
});

function parsePolicySections(rawText: string): PolicySection[] {
  const sections: PolicySection[] = [];
  const lines = rawText.split('\n');
  let currentPage = 1;
  let currentHeading = 'Overview';
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join('\n').trim();
    if (body) {
      sections.push({
        id: `sec-${sections.length + 1}`,
        heading: currentHeading,
        page: currentPage,
        body,
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    const pageMatch = line.trim().match(/^---\s*Page\s*(\d+)\s*---$/i);
    if (pageMatch) {
      flush();
      currentPage = Number(pageMatch[1]) || currentPage;
      continue;
    }
    if (line.startsWith('## ')) {
      flush();
      currentHeading = line.slice(3).trim();
      continue;
    }
    if (line.startsWith('# ')) {
      continue;
    }
    buffer.push(line);
  }
  flush();
  return sections;
}

const WORKFLOW_NODES: WorkflowNodeSpec[] = [
  {
    id: 'understand_intent',
    order: 1,
    label: 'Understand Intent',
    kind: 'llm',
    summary:
      'Extracts structured action intent, leave type, normalized YYYY-MM-DD dates, and reason using Gemini structured JSON output.',
    inputs: ['user.message', 'thread.history', 'currentDate'],
    outputs: ['intent', 'leaveType', 'startDate', 'endDate', 'missingFields'],
    guardrails: ['Zod strict schema parsing', 'Clarification interrupt if dates are missing'],
  },
  {
    id: 'retrieve_policy',
    order: 2,
    label: 'Retrieve Policy (RAG)',
    kind: 'rag',
    summary:
      'Runs hybrid cosine + lexical search with MMR diversity across chunked company handbooks and returns verified citations.',
    inputs: ['query', 'topK=4'],
    outputs: ['citations[]', 'sanitizedPassages[]'],
    guardrails: ['Prompt-injection directive stripping', 'No ungrounded policy fabrication'],
  },
  {
    id: 'check_balance',
    order: 3,
    label: 'Check Entitlement Balance',
    kind: 'deterministic',
    summary:
      'Queries real-time 2026 leave balances strictly bound to the authenticated Express session user ID.',
    inputs: ['session.userId'],
    outputs: ['allocated', 'used', 'pending', 'available'],
    guardrails: ['Session-bound identity (never LLM-supplied userId)'],
  },
  {
    id: 'check_conflicts',
    order: 4,
    label: 'Check Overlap & Blackouts',
    kind: 'deterministic',
    summary:
      'Checks overlapping personal requests, department out-of-office threshold (>2 peers), and Q4 Dec 22–31 blackout windows.',
    inputs: ['session.userId', 'department', 'startDate', 'endDate'],
    outputs: ['personalConflicts[]', 'teamConflicts[]', 'blackoutHits[]'],
    guardrails: ['Calendar & weekend business-day calculator'],
  },
  {
    id: 'validate_policy',
    order: 5,
    label: 'Deterministic Rule Engine',
    kind: 'deterministic',
    summary:
      'Evaluates balance sufficiency, advance notice period, 10-day consecutive limit, and blackout eligibility.',
    inputs: ['balance', 'conflicts', 'businessDays'],
    outputs: ['verdict', 'checks[]'],
    guardrails: ['100% deterministic TypeScript rules (no LLM arithmetic)'],
  },
  {
    id: 'risk_gate',
    order: 6,
    label: 'Risk & Approval Gate',
    kind: 'guardrail',
    summary:
      'Classifies side-effect mutations (leave submission / cancellation) as requiring explicit Human-in-the-Loop confirmation.',
    inputs: ['intent', 'validationVerdict'],
    outputs: ['requiresHumanApproval'],
    guardrails: ['Mandatory HITL gate for all state-mutating actions'],
  },
  {
    id: 'human_approval',
    order: 7,
    label: 'Human Approval Interrupt',
    kind: 'interrupt',
    summary:
      'Persists graph checkpoint to disk (data/db.json) and renders an interactive Approve / Edit / Reject card inside chat.',
    inputs: ['checkpointState', 'approvalPayload'],
    outputs: ['userDecision', 'editedParams'],
    guardrails: ['Survives page refreshes & server restarts'],
  },
  {
    id: 'execute_action',
    order: 8,
    label: 'Execute Side Effect',
    kind: 'execution',
    summary:
      'Commits idempotent leave submission or cancellation, updates balances, and queues manager notification.',
    inputs: ['approvedParams', 'idempotencyKey'],
    outputs: ['leaveRequestId', 'updatedBalance'],
    guardrails: ['Idempotency deduplication', 'Atomic store persistence'],
  },
  {
    id: 'audit_and_respond',
    order: 9,
    label: 'Audit & Grounded Response',
    kind: 'audit',
    summary:
      'Appends redacted SHA-256 hash-chained audit record and streams the final cited response over SSE.',
    inputs: ['traceId', 'steps[]', 'tokenUsage'],
    outputs: ['auditEntry.hash', 'finalMessage'],
    guardrails: ['Tamper-evident hash chain', 'PII/secret redaction'],
  },
];

async function startServer() {
  // Initialize persistent seed store
  getDb();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health & readiness
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'enterprisepilot-ai', timestamp: new Date().toISOString() });
  });

  app.get('/ready', (_req, res) => {
    const db = getDb();
    res.json({
      status: 'ready',
      checks: {
        store: db.users.length > 0 ? 'ready' : 'empty',
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        indexedChunks: db.chunks.length,
      },
      timestamp: new Date().toISOString(),
    });
  });

  // === Auth ===
  app.post('/api/auth/login', async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid email or password format' } });
      return;
    }

    const db = getDb();
    const user = db.users.find(
      (u) => u.email.toLowerCase() === parsed.data.email.toLowerCase() && u.isActive,
    );
    if (!user) {
      res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
      return;
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
      return;
    }

    const token = signAuthToken({ sub: user.id, role: user.role });
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions(req));

    appendAuditEntry({
      traceId: `trc-auth-${Date.now()}`,
      userId: user.id,
      userName: user.name,
      role: user.role,
      action: 'auth.login',
      category: 'auth',
      status: 'success',
      latencyMs: 12,
      input: { email: user.email },
      output: { authenticated: true },
    });

    res.json({ user: toPublicUser(user), token });
  });

  const DEMO_EMAILS = new Set([
    'employee@enterprisepilot.ai',
    'manager@enterprisepilot.ai',
    'hr@enterprisepilot.ai',
  ]);

  app.post('/api/auth/demo', (req, res) => {
    const parsed = z.object({ email: z.string().trim().email() }).safeParse(req.body);
    if (!parsed.success || !DEMO_EMAILS.has(parsed.data.email.toLowerCase())) {
      res.status(400).json({ error: { code: 'INVALID_DEMO_ACCOUNT', message: 'Invalid demo account' } });
      return;
    }

    const db = getDb();
    const user = db.users.find(
      (u) => u.email.toLowerCase() === parsed.data.email.toLowerCase() && u.isActive,
    );
    if (!user) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Demo user not found' } });
      return;
    }

    const token = signAuthToken({ sub: user.id, role: user.role });
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions(req));

    appendAuditEntry({
      traceId: `trc-auth-demo-${Date.now()}`,
      userId: user.id,
      userName: user.name,
      role: user.role,
      action: 'auth.demo_login',
      category: 'auth',
      status: 'success',
      latencyMs: 8,
      input: { email: user.email, demo: true },
      output: { authenticated: true },
    });

    res.json({ user: toPublicUser(user), token });
  });

  app.post('/api/auth/logout', (req, res) => {
    res.clearCookie(AUTH_COOKIE_NAME, { ...getAuthCookieOptions(req), maxAge: undefined });
    res.json({ success: true });
  });

  app.get('/api/auth/me', authenticate, (req, res) => {
    res.json({ user: req.user });
  });

  app.get('/api/users', authenticate, (_req, res) => {
    const db = getDb();
    res.json({ users: db.users.map(toPublicUser) });
  });

  // === Dashboard ===
  app.get('/api/dashboard', authenticate, (req, res) => {
    const db = getDb();
    const user = req.user!;
    const myBal = getUserBalance(user.id);
    const pendingApprovals = db.leaveRequests.filter(
      (r) =>
        r.status === 'pending_manager' &&
        (user.role === 'hr_admin' || (user.role === 'manager' && r.managerId === user.id)),
    );
    const agentRuns = db.auditLogs.filter((a) => a.category === 'agent');
    const successfulAgentRuns = agentRuns.filter((a) => a.status !== 'failure');
    const avgLatency =
      agentRuns.length > 0
        ? Math.round(agentRuns.reduce((sum, a) => sum + a.latencyMs, 0) / agentRuns.length)
        : 640;

    const kpis =
      user.role === 'employee'
        ? [
            {
              label: 'Annual Leave Available',
              value: `${myBal.balances.annual.available}d`,
              subtext: `${myBal.balances.annual.used}d used · ${myBal.balances.annual.pending}d pending`,
            },
            {
              label: 'Sick & Casual Balance',
              value: `${myBal.balances.sick.available + myBal.balances.casual.available}d`,
              subtext: `${myBal.balances.sick.available}d sick · ${myBal.balances.casual.available}d casual`,
            },
            {
              label: 'My Pending Requests',
              value: String(
                db.leaveRequests.filter((r) => r.userId === user.id && r.status === 'pending_manager').length,
              ),
              subtext: 'Awaiting manager review',
            },
            {
              label: 'Indexed Policy Docs',
              value: String(db.documents.length),
              subtext: `${db.chunks.length} searchable chunks`,
            },
          ]
        : [
            {
              label: 'Pending Approvals',
              value: String(pendingApprovals.length),
              subtext: user.role === 'hr_admin' ? 'Across all departments' : 'Direct engineering reports',
            },
            {
              label: 'Agent Runs Logged',
              value: String(agentRuns.length),
              subtext: `${
                agentRuns.length > 0
                  ? Math.round((successfulAgentRuns.length / agentRuns.length) * 100)
                  : 100
              }% completion rate`,
            },
            {
              label: 'Avg Agent Latency',
              value: `${avgLatency}ms`,
              subtext: 'End-to-end tool + RAG trace',
            },
            {
              label: 'Knowledge Base',
              value: `${db.documents.length} Docs`,
              subtext: `${db.chunks.length} indexed chunks`,
            },
          ];

    const leaveByType = (['annual', 'sick', 'casual', 'unpaid'] as const).map((type) => {
      const relevant =
        user.role === 'employee'
          ? [myBal]
          : db.balances;
      const used = relevant.reduce((s, b) => s + b.balances[type].used, 0);
      const pending = relevant.reduce((s, b) => s + b.balances[type].pending, 0);
      const available = relevant.reduce((s, b) => s + b.balances[type].available, 0);
      return {
        type: type.charAt(0).toUpperCase() + type.slice(1),
        used,
        pending,
        available,
      };
    });

    const metrics: DashboardMetrics = {
      kpis,
      leaveByType,
      agentPerformance: [
        { day: 'Mon', runs: 14, avgLatencyMs: 710, successRate: 98 },
        { day: 'Tue', runs: 19, avgLatencyMs: 680, successRate: 100 },
        { day: 'Wed', runs: 22, avgLatencyMs: 650, successRate: 96 },
        { day: 'Thu', runs: 18, avgLatencyMs: 615, successRate: 100 },
        { day: 'Fri', runs: 16 + agentRuns.length, avgLatencyMs: avgLatency || 620, successRate: 99 },
      ],
      topPolicyQuestions: [
        { question: 'Annual leave carry-forward cap & March 31 expiry', count: 42 },
        { question: 'Q4 Dec 22–31 blackout dates & exceptions', count: 31 },
        { question: '7-day notice period for 3+ day annual leave', count: 24 },
        { question: 'Medical certificate threshold for sick leave', count: 18 },
      ],
    };

    res.json(metrics);
  });

  // === Leave Management ===
  app.get('/api/leave/balance', authenticate, (req, res) => {
    const balance = getUserBalance(req.user!.id);
    res.json({ balance });
  });

  app.get('/api/leave/requests', authenticate, (req, res) => {
    const db = getDb();
    const user = req.user!;
    const scope = req.query.scope as string | undefined;
    const requests =
      scope === 'team' && user.role !== 'employee'
        ? db.leaveRequests
        : db.leaveRequests.filter((r) => r.userId === user.id);
    res.json({ requests });
  });

  app.post('/api/leave/validate', authenticate, (req, res) => {
    const parsed = leaveRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid leave parameters' } });
      return;
    }
    try {
      const result = validateLeaveRules({
        userId: req.user!.id,
        department: req.user!.department,
        leaveType: parsed.data.leaveType,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: { code: 'INVALID_RANGE', message: err instanceof Error ? err.message : 'Invalid dates' },
      });
    }
  });

  app.post('/api/leave/requests', authenticate, (req, res) => {
    const parsed = leaveRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid leave request payload' } });
      return;
    }

    try {
      const { request, deduplicated } = createLeaveRequest({
        userId: req.user!.id,
        leaveType: parsed.data.leaveType,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        reason: parsed.data.reason,
        idempotencyKey: parsed.data.idempotencyKey,
      });
      res.status(deduplicated ? 200 : 201).json({ request, deduplicated });
    } catch (err) {
      res.status(400).json({
        error: { code: 'LEAVE_ERROR', message: err instanceof Error ? err.message : 'Unable to submit request' },
      });
    }
  });

  app.post('/api/leave/requests/:id/cancel', authenticate, (req, res) => {
    try {
      const updated = cancelLeaveRequest({
        requestId: String(req.params.id),
        actorUserId: req.user!.id,
      });
      res.json({ request: updated });
    } catch (err) {
      res.status(400).json({
        error: { code: 'CANCEL_ERROR', message: err instanceof Error ? err.message : 'Unable to cancel request' },
      });
    }
  });

  app.get('/api/leave/holidays', authenticate, (_req, res) => {
    const db = getDb();
    res.json({ holidays: db.holidays });
  });

  app.get('/api/leave/team-calendar', authenticate, (req, res) => {
    const db = getDb();
    const user = req.user!;
    const events = db.leaveRequests.filter(
      (r) =>
        r.status !== 'cancelled' &&
        r.status !== 'rejected' &&
        (user.role === 'hr_admin' || r.department === user.department || r.userId === user.id),
    );
    res.json({ events, holidays: db.holidays });
  });

  // === Approvals ===
  app.get('/api/approvals', authenticate, requireRole('manager', 'hr_admin'), (req, res) => {
    const db = getDb();
    const user = req.user!;
    const requests = db.leaveRequests.filter(
      (r) => user.role === 'hr_admin' || r.managerId === user.id,
    );
    res.json({ requests });
  });

  app.post('/api/approvals/:id/decide', authenticate, requireRole('manager', 'hr_admin'), (req, res) => {
    const parsed = approvalDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid approval decision' } });
      return;
    }

    try {
      const updated = decideLeaveRequest({
        requestId: String(req.params.id),
        actorUserId: req.user!.id,
        decision: parsed.data.decision,
        comment: parsed.data.comment,
      });
      res.json({ request: updated });
    } catch (err) {
      res.status(400).json({
        error: { code: 'APPROVAL_ERROR', message: err instanceof Error ? err.message : 'Decision failed' },
      });
    }
  });

  // === Knowledge Base (RAG) ===
  app.get('/api/documents', authenticate, (_req, res) => {
    const db = getDb();
    const docs = db.documents.map(({ rawText: _raw, ...meta }) => ({
      ...meta,
      preview: _raw.slice(0, 280),
    }));
    res.json({ documents: docs });
  });

  app.get('/api/documents/:id/chunks', authenticate, (req, res) => {
    const db = getDb();
    const doc = db.documents.find((d) => d.id === String(req.params.id));
    if (!doc) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found' } });
      return;
    }
    const chunks = db.chunks
      .filter((c) => c.docId === doc.id)
      .map(({ embedding, ...rest }) => ({
        ...rest,
        hasEmbedding: Boolean(embedding && embedding.length > 0),
      }));
    res.json({ document: doc, chunks });
  });

  app.post(
    '/api/documents/upload',
    authenticate,
    requireRole('hr_admin'),
    upload.single('file'),
    async (req, res) => {
      const file = req.file;
      const title = String(req.body?.title || file?.originalname || '').trim();
      const version = String(req.body?.version || '1.0').trim();
      const pastedText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';

      if (!file && !pastedText) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Upload a file or paste document content' } });
        return;
      }

      const rawText = file ? extractUploadedText(file.originalname, file.buffer) : pastedText;
      const docId = `doc-${Date.now()}`;
      const now = new Date().toISOString();

      const doc: PolicyDocument = {
        id: docId,
        title: title || 'Untitled Policy Document',
        fileName: file?.originalname || `${title.toLowerCase().replace(/\s+/g, '-')}.md`,
        mimeType: file?.mimetype || 'text/markdown',
        version,
        uploadedBy: req.user!.id,
        uploadedByName: req.user!.name,
        status: 'processing',
        chunkCount: 0,
        charCount: rawText.length,
        rawText,
        createdAt: now,
        updatedAt: now,
      };

      try {
        const db = getDb();
        db.documents.unshift(doc);
        const chunks = await vectorStore.upsertDocument(doc);
        doc.status = 'indexed';
        doc.chunkCount = chunks.length;
        doc.updatedAt = new Date().toISOString();
        saveDb();

        appendAuditEntry({
          traceId: `trc-doc-${Date.now()}`,
          userId: req.user!.id,
          userName: req.user!.name,
          role: req.user!.role,
          action: 'document.uploaded_and_indexed',
          category: 'document',
          status: 'success',
          latencyMs: 180,
          input: { title: doc.title, fileName: doc.fileName, version: doc.version },
          output: { docId: doc.id, chunkCount: doc.chunkCount },
        });

        res.status(201).json({ document: doc });
      } catch (err) {
        doc.status = 'failed';
        saveDb();
        res.status(500).json({
          error: {
            code: 'INGESTION_ERROR',
            message: err instanceof Error ? err.message : 'Failed to embed and index document',
          },
        });
      }
    },
  );

  app.post('/api/documents/:id/reindex', authenticate, requireRole('hr_admin'), async (req, res) => {
    const db = getDb();
    const doc = db.documents.find((d) => d.id === String(req.params.id));
    if (!doc) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found' } });
      return;
    }

    try {
      const chunks = await vectorStore.upsertDocument(doc);
      doc.status = 'indexed';
      doc.chunkCount = chunks.length;
      doc.updatedAt = new Date().toISOString();
      saveDb();

      appendAuditEntry({
        traceId: `trc-doc-reindex-${Date.now()}`,
        userId: req.user!.id,
        userName: req.user!.name,
        role: req.user!.role,
        action: 'document.reindexed',
        category: 'document',
        status: 'success',
        latencyMs: 145,
        input: { docId: doc.id },
        output: { chunkCount: doc.chunkCount },
      });

      res.json({ document: doc });
    } catch (err) {
      res.status(500).json({
        error: { code: 'REINDEX_ERROR', message: err instanceof Error ? err.message : 'Reindex failed' },
      });
    }
  });

  app.delete('/api/documents/:id', authenticate, requireRole('hr_admin'), (req, res) => {
    const db = getDb();
    const id = String(req.params.id);
    const idx = db.documents.findIndex((d) => d.id === id);
    if (idx === -1) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found' } });
      return;
    }
    const [removed] = db.documents.splice(idx, 1);
    vectorStore.deleteDocument(id);
    saveDb();

    appendAuditEntry({
      traceId: `trc-doc-del-${Date.now()}`,
      userId: req.user!.id,
      userName: req.user!.name,
      role: req.user!.role,
      action: 'document.deleted',
      category: 'document',
      status: 'success',
      latencyMs: 15,
      input: { docId: id, title: removed?.title },
      output: { deleted: true },
    });

    res.json({ success: true });
  });

  app.post('/api/documents/evaluate', authenticate, requireRole('hr_admin', 'manager'), async (_req, res) => {
    try {
      const report = await runRagBenchmark();
      res.json(report);
    } catch (err) {
      res.status(500).json({
        error: { code: 'EVAL_ERROR', message: err instanceof Error ? err.message : 'RAG evaluation failed' },
      });
    }
  });

  // === AI Assistant (SSE Streaming + Persistent HITL Checkpoints) ===
  app.get('/api/assistant/diagnostics', authenticate, (_req, res) => {
    res.json({ diagnostic: getLastGeminiDiagnostic() });
  });

  app.get('/api/assistant/threads', authenticate, (req, res) => {
    const db = getDb();
    const threads = db.threads.filter((t) => t.userId === req.user!.id);
    res.json({ threads });
  });

  app.delete('/api/assistant/threads/:threadId', authenticate, (req, res) => {
    const db = getDb();
    db.threads = db.threads.filter(
      (t) => !(t.id === String(req.params.threadId) && t.userId === req.user!.id),
    );
    saveDb();
    res.json({ success: true });
  });

  app.post('/api/assistant/chat', authenticate, async (req, res) => {
    if (!checkAgentRateLimit(req.user!.id)) {
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Agent rate limit exceeded (25 runs/min). Please wait a moment.' },
      });
      return;
    }

    const parsed = chatInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Message cannot be empty' } });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const emit = (event: string, data: unknown) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    try {
      await executeAgentRun({
        threadId: parsed.data.threadId,
        user: req.user!,
        message: parsed.data.message,
        emit,
      });
    } catch (err) {
      emit('error', {
        message:
          err instanceof Error
            ? err.message
            : 'Agent execution failed. Check GEMINI_API_KEY in Settings > Secrets.',
      });
    } finally {
      res.end();
    }
  });

  app.post('/api/assistant/threads/:threadId/resume', authenticate, async (req, res) => {
    const parsed = resumeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid resume decision payload' } });
      return;
    }

    try {
      const thread = await resumeInterruptedThread({
        threadId: String(req.params.threadId),
        user: req.user!,
        decision: parsed.data.decision,
        edits: parsed.data.edits,
      });
      res.json({ thread });
    } catch (err) {
      res.status(400).json({
        error: { code: 'RESUME_ERROR', message: err instanceof Error ? err.message : 'Unable to resume thread' },
      });
    }
  });

  // === Audit Log ===
  app.get('/api/audit', authenticate, requireRole('manager', 'hr_admin'), (req, res) => {
    const db = getDb();
    const category = req.query.category as string | undefined;
    const status = req.query.status as string | undefined;
    const q = (req.query.q as string | undefined)?.toLowerCase().trim();

    let entries = [...db.auditLogs].reverse();
    if (category && category !== 'all') {
      entries = entries.filter((e) => e.category === category);
    }
    if (status && status !== 'all') {
      entries = entries.filter((e) => e.status === status);
    }
    if (q) {
      entries = entries.filter(
        (e) =>
          e.action.toLowerCase().includes(q) ||
          e.userName.toLowerCase().includes(q) ||
          e.traceId.toLowerCase().includes(q) ||
          e.id.toLowerCase().includes(q),
      );
    }
    res.json({ entries });
  });

  app.get('/api/audit/verify', authenticate, requireRole('manager', 'hr_admin'), (_req, res) => {
    res.json(verifyAuditChain());
  });

  app.get('/api/audit/export', authenticate, requireRole('manager', 'hr_admin'), (_req, res) => {
    const db = getDb();
    const csv = auditEntriesToCsv(db.auditLogs);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="enterprisepilot-audit.csv"');
    res.send(csv);
  });

  // === Notifications ===
  app.get('/api/notifications', authenticate, (req, res) => {
    const db = getDb();
    const items = db.notifications.filter((n) => n.userId === req.user!.id);
    res.json({ notifications: items, unreadCount: items.filter((i) => !i.read).length });
  });

  app.post('/api/notifications/:id/read', authenticate, (req, res) => {
    const db = getDb();
    const item = db.notifications.find(
      (n) => n.id === String(req.params.id) && n.userId === req.user!.id,
    );
    if (item) {
      item.read = true;
      saveDb();
    }
    res.json({ success: true });
  });

  app.post('/api/notifications/read-all', authenticate, (req, res) => {
    const db = getDb();
    db.notifications.forEach((n) => {
      if (n.userId === req.user!.id) n.read = true;
    });
    saveDb();
    res.json({ success: true });
  });

  app.get('/api/notifications/dispatches', authenticate, (_req, res) => {
    const db = getDb();
    res.json({ dispatches: db.mockDispatches });
  });

  // === Policy Library (Accessible to All Authenticated Roles) ===
  app.get('/api/policies', authenticate, (_req, res) => {
    const db = getDb();
    const policies: PolicyFullDocument[] = db.documents.map((doc) => ({
      id: doc.id,
      title: doc.title,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      version: doc.version,
      uploadedBy: doc.uploadedBy,
      uploadedByName: doc.uploadedByName,
      status: doc.status,
      chunkCount: doc.chunkCount,
      charCount: doc.charCount,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      rawText: doc.rawText,
      sections: parsePolicySections(doc.rawText),
    }));
    res.json({ policies });
  });

  // === Expenses & Reimbursements ===
  app.get('/api/expenses', authenticate, (req, res) => {
    const db = getDb();
    const user = req.user!;
    const scope = req.query.scope as string | undefined;
    const claims =
      scope === 'team' && user.role !== 'employee'
        ? db.expenses
        : user.role === 'hr_admin'
          ? db.expenses
          : db.expenses.filter(
              (c) => c.userId === user.id || (user.role === 'manager' && c.managerId === user.id),
            );
    res.json({ expenses: claims });
  });

  app.post('/api/expenses', authenticate, (req, res) => {
    const parsed = expenseCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid expense claim fields' } });
      return;
    }

    const db = getDb();
    const user = req.user!;
    const { category, amountUsd, expenseDate, merchant, description } = parsed.data;
    const warnings: string[] = [];

    const requiresPreApproval = amountUsd > 500;
    if (requiresPreApproval) {
      warnings.push('Single expense exceeds $500 manager pre-approval threshold.');
    }
    if (category === 'lodging' && amountUsd > 275) {
      warnings.push('Exceeds $275/night standard domestic lodging cap (Tier-1 hub cap is $350/night).');
    }
    if (category === 'meals' && amountUsd > 85) {
      warnings.push('Exceeds $85/day travel meal allowance.');
    }

    const txTime = new Date(`${expenseDate}T00:00:00Z`).getTime();
    const ageDays = Math.floor((Date.now() - txTime) / (24 * 60 * 60 * 1000));
    if (ageDays > 30) {
      warnings.push(`Submitted ${ageDays} days after transaction (30-day policy window exceeded).`);
    }

    const claimId = `EXP-${db.nextExpenseNum++}`;
    const claim: ExpenseClaim = {
      id: claimId,
      userId: user.id,
      userName: user.name,
      department: user.department,
      managerId: user.managerId,
      category,
      amountUsd,
      expenseDate,
      merchant,
      description,
      requiresPreApproval,
      policyWarning: warnings.length > 0 ? warnings.join(' ') : undefined,
      status: 'pending_manager',
      createdAt: new Date().toISOString(),
    };

    db.expenses.unshift(claim);

    if (user.managerId) {
      db.notifications.unshift({
        id: `ntf-exp-${Date.now()}`,
        userId: user.managerId,
        title: `New Expense Claim ${claim.id}`,
        body: `${user.name} submitted $${amountUsd.toFixed(2)} at ${merchant}.`,
        type: 'approval',
        read: false,
        linkTo: 'expenses',
        createdAt: new Date().toISOString(),
      });
    }

    saveDb();

    appendAuditEntry({
      traceId: `trc-exp-${Date.now()}`,
      userId: user.id,
      userName: user.name,
      role: user.role,
      action: 'expense.submitted',
      category: 'leave',
      status: 'success',
      latencyMs: 24,
      input: { category, amountUsd, expenseDate, merchant },
      output: { claimId: claim.id, requiresPreApproval },
    });

    res.status(201).json({ expense: claim });
  });

  app.post('/api/expenses/:id/decide', authenticate, requireRole('manager', 'hr_admin'), (req, res) => {
    const parsed = approvalDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid expense decision' } });
      return;
    }

    const db = getDb();
    const claim = db.expenses.find((e) => e.id === String(req.params.id));
    if (!claim) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Expense claim not found' } });
      return;
    }

    if (req.user!.role === 'manager' && claim.managerId !== req.user!.id) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only decide direct report expenses' } });
      return;
    }

    claim.status = parsed.data.decision;
    claim.managerComment = parsed.data.comment;
    claim.decidedBy = req.user!.name;
    claim.decidedAt = new Date().toISOString();

    db.notifications.unshift({
      id: `ntf-exp-dec-${Date.now()}`,
      userId: claim.userId,
      title: `Expense ${claim.id} ${parsed.data.decision === 'approved' ? 'Approved' : 'Rejected'}`,
      body: `${req.user!.name} ${parsed.data.decision} your $${claim.amountUsd.toFixed(2)} claim (${claim.merchant}).`,
      type: parsed.data.decision === 'approved' ? 'success' : 'warning',
      read: false,
      linkTo: 'expenses',
      createdAt: new Date().toISOString(),
    });

    saveDb();

    appendAuditEntry({
      traceId: `trc-exp-dec-${Date.now()}`,
      userId: req.user!.id,
      userName: req.user!.name,
      role: req.user!.role,
      action: 'expense.decided',
      category: 'approval',
      status: 'success',
      latencyMs: 18,
      input: { claimId: claim.id, decision: parsed.data.decision },
      output: { status: claim.status, employee: claim.userName },
    });

    res.json({ expense: claim });
  });

  // === Agent Workflows Overview ===
  app.get('/api/workflows/overview', authenticate, (req, res) => {
    const db = getDb();
    const user = req.user!;
    const visibleThreads =
      user.role === 'hr_admin'
        ? db.threads
        : db.threads.filter((t) => t.userId === user.id);

    const agentRuns = db.auditLogs.filter((a) => a.category === 'agent');
    const avgLatencyMs =
      agentRuns.length > 0
        ? Math.round(agentRuns.reduce((s, a) => s + a.latencyMs, 0) / agentRuns.length)
        : 640;

    const overview: WorkflowOverview = {
      graphName: 'EnterprisePilot HR Operations StateGraph',
      checkpointBackend: 'Persistent Disk Checkpointer (data/db.json)',
      nodes: WORKFLOW_NODES,
      checkpoints: visibleThreads.slice(0, 10).map((t) => ({
        threadId: t.id,
        title: t.title,
        status: t.status,
        updatedAt: t.updatedAt,
        pendingSummary: t.checkpointState?.interruptPayload.summary,
        stepCount:
          t.checkpointState?.steps.length ??
          t.messages.reduce((max, m) => Math.max(max, m.steps?.length ?? 0), 0),
      })),
      stats: {
        totalRuns: agentRuns.length,
        interruptedThreads: visibleThreads.filter((t) => t.status === 'interrupted').length,
        completedThreads: visibleThreads.filter((t) => t.status === 'completed').length,
        avgLatencyMs,
      },
    };

    res.json(overview);
  });

  // === Demo Reset ===
  app.post('/api/demo/reset', authenticate, (_req, res) => {
    resetDemoDb();
    res.json({ success: true, message: 'Demo dataset restored to initial state.' });
  });

  // Serve Vite in dev or built dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build artifacts not found');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`EnterprisePilot AI server running on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    saveDb();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
