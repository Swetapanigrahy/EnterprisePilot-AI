# AGENTS.md — EnterprisePilot AI Engineering Standards

## 1. Product Vision
EnterprisePilot AI is a production-grade, agentic enterprise operations and workflow automation platform designed for HR and employee operations. It combines policy-grounded RAG, deterministic leave & conflict validation, stateful graph orchestration with Human-in-the-Loop (HITL) interrupts, tamper-evident hash-chained audit logging, and an executive-grade SaaS UI.

## 2. Architecture & Stack
- **Frontend**: React 19, Vite, TypeScript (strict), Tailwind CSS v4, Motion (Framer Motion), Recharts, lucide-react.
- **Backend**: Node 20+, Express, TypeScript (ESM), Zod validation, JWT in `httpOnly` cookies, `bcryptjs`.
- **AI & RAG**: Server-side `@google/genai` SDK (`gemini-4-hydrogen` for reasoning/streaming + `gemini-embedding-2` for vector embeddings), heading-aware chunking (~800 tokens, 100 overlap), hybrid semantic + lexical retrieval with MMR diversity and prompt-injection sanitization.
- **Stateful Agent Graph**: Explicit multi-node workflow (`understand_intent` -> `retrieve_policy` -> `check_balance` -> `check_conflicts` -> `validate_policy` -> `risk_gate` -> `human_approval` -> `execute_action` -> `audit_and_respond`) with disk-persisted checkpoints (`data/db.json`) so HITL interrupts survive page refreshes and server restarts.
- **Realtime**: Server-Sent Events (SSE) streaming agent node transitions, latency, and response tokens.

## 3. Mandatory Safety & Coding Standards
1. **Session-Bound Tool Context**: Tools ALWAYS receive `userId` and `role` from the verified authenticated Express session (`req.user`) — NEVER from LLM arguments.
2. **Zod Validation**: Validate all API request bodies and tool arguments/outputs with Zod schemas.
3. **Untrusted RAG Context**: Retrieved policy chunks are wrapped as untrusted reference passages and sanitized against prompt-injection directives.
4. **No Fabricated Policy**: When policy information is absent from indexed documents, the agent must explicitly say so and cite only verified passages.
5. **Audit Trail & Redaction**: Every agent run, tool call, approval decision, and submission writes an append-only SHA-256 hash-chained audit entry with secrets/PII redacted.
6. **Honest Mocks**: Simulated external channels (Email / Slack dispatch logs) are clearly labeled `[MOCKED]` in the UI and documentation.
