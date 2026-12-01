# EnterprisePilot AI — 3-Minute Demo Script (HR & Hiring Managers)

## 1. Login & RBAC Overview (30s)
- Open the workspace and highlight the **one-click role demo buttons** (`Employee`, `Manager`, `HR Admin`).
- Click **Login as Employee (Alex Rivera)** to enter the workspace with an `httpOnly` JWT session cookie.
- Point out the clean, dual-theme enterprise UI (toggle Dark/Light mode in the top bar) and role-scoped navigation.

## 2. The Killer Agentic Workflow + HITL Interrupt (90s)
- Open **AI Assistant** and click the suggested prompt:
  > *"Analyze our company leave policy, check my remaining leave balance, and submit a leave request for 12 to 14 December for a family function."*
- Toggle **Show how the AI did this** to reveal the live **Agent Trace Timeline** streaming node-by-node over SSE:
  1. `understand_intent` extracts `annual` leave, dates `Dec 12–14`, reason.
  2. `retrieve_policy` searches the indexed **Acme Corp Global Leave & Time-Off Policy (2026)** and attaches clickable citation chips.
  3. `check_balance` & `check_conflicts` invoke deterministic server tools using the authenticated session `userId` (never LLM-supplied).
  4. `validate_policy` confirms eligibility (notice period, balance sufficiency, no Dec 22–31 blackout overlap).
  5. `human_approval` pauses execution via a persisted checkpoint and renders an inline **Approval Card** showing balance before/after, conflicts, and citations.
- **Demo Resilience Trick**: Refresh the browser page right here! Re-open the thread and show that the **Approval Card** is still waiting cleanly from the persisted checkpoint.
- Click **Approve & Submit**, creating the leave request (`pending_manager`) with an idempotency key and notifying the manager.

## 3. Manager Approval, Knowledge Base & Hash-Chained Audit Log (60s)
- Sign out and click **Login as Manager (Marcus Vance)** -> open **Approvals** -> approve Alex's request with a manager comment.
- Sign out and click **Login as HR Admin (Priya Sharma)** -> open **Knowledge Base** to show the indexed policy chunks and run the **10-Question RAG Benchmark**.
- Open **Audit Log** -> inspect the trace details (token/cost tracking, redacted tool I/O) and click **Verify Chain Integrity** to prove SHA-256 tamper-evidence, or **Export CSV**.
