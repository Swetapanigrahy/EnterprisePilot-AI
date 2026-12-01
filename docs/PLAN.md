# EnterprisePilot AI — Requirements & Architecture Plan

## 1. Requirements (EARS Format)

### Authentication & RBAC
- **REQ-AUTH-01**: When a user submits valid credentials to `/api/auth/login`, the system shall verify the bcrypt password hash and issue a signed JWT inside an `httpOnly` cookie.
- **REQ-AUTH-02**: While a request lacks a valid session cookie, protected API routes and views shall reject access with HTTP `401` or render the sign-in flow.
- **REQ-AUTH-03**: Where a route specifies allowed roles (`employee`, `manager`, `hr_admin`), the system shall enforce authorization on both Express middleware and React view guards.

### Knowledge Base & RAG
- **REQ-RAG-01**: When an HR Admin uploads a Markdown, TXT, or PDF policy document, the system shall parse, clean, chunk (~800 tokens, 100 overlap, preserving section headings), embed via `gemini-embedding-2`, and index chunks with metadata (`docId`, `title`, `page`, `section`, `version`, `uploadedBy`).
- **REQ-RAG-02**: While retrieving policy context, the system shall perform hybrid semantic + lexical search with MMR diversity and return verifiable source citations.
- **REQ-RAG-03**: If a policy answer is not present in indexed documents, the system shall state that the policy was not found rather than inventing rules.

### Leave Management & Approvals
- **REQ-LEAVE-01**: The system shall track employee leave balances per year across `annual`, `sick`, `casual`, `unpaid`, and `parental` leave types.
- **REQ-LEAVE-02**: When an employee submits a leave request, the system shall compute business days excluding weekends and company holidays, validate policy rules, and transition the request to `pending_manager`.
- **REQ-LEAVE-03**: When a manager approves or rejects a pending request, the system shall update the request status, adjust balances atomically, notify the employee, and append an audit log entry.

### Agentic Workflow & HITL Interrupts
- **REQ-AGENT-01**: When a user asks to analyze policy, check balance, and submit leave, the agent graph shall execute: `understand_intent` -> `retrieve_policy` -> `check_balance` -> `check_conflicts` -> `validate_policy` -> `risk_gate` -> (`human_approval` | `refusal`) -> `execute_action` -> `audit_and_respond`.
- **REQ-AGENT-02**: While waiting for confirmation at `human_approval`, the graph shall pause and persist the checkpoint to disk so resuming via Approve / Edit / Reject works even after a page refresh or server restart.
- **REQ-AGENT-03**: While executing, the server shall stream node execution steps and tokens over SSE to the UI Agent Trace timeline.

### Tamper-Evident Audit Log
- **REQ-AUDIT-01**: Whenever an agent run, tool call, approval decision, or leave action occurs, the system shall append a SHA-256 hash-chained audit entry linking to `prevHash` with PII/secrets redacted.
- **REQ-AUDIT-02**: When an authorized user triggers verification, the system shall recompute all hashes sequentially and report chain integrity status.
