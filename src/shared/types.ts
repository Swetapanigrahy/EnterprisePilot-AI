export const USER_ROLES = ['employee', 'manager', 'hr_admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_LABELS: Record<UserRole, string> = {
  employee: 'Employee',
  manager: 'Manager',
  hr_admin: 'HR Admin',
};

export const LEAVE_TYPES = ['annual', 'sick', 'casual', 'unpaid', 'parental'] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  annual: 'Annual Leave',
  sick: 'Sick Leave',
  casual: 'Casual Leave',
  unpaid: 'Unpaid Leave',
  parental: 'Parental Leave',
};

export const LEAVE_STATUSES = ['pending_manager', 'approved', 'rejected', 'cancelled'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export interface UserPublic {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  title: string;
  managerId: string | null;
  isActive: boolean;
}

export interface UserRecord extends UserPublic {
  passwordHash: string;
}

export interface LeaveBalance {
  userId: string;
  year: number;
  balances: Record<
    LeaveType,
    {
      allocated: number;
      used: number;
      pending: number;
      available: number;
    }
  >;
}

export interface LeaveRequestTimelineItem {
  status: string;
  actorName: string;
  comment?: string;
  timestamp: string;
}

export interface LeaveRequest {
  id: string;
  userId: string;
  userName: string;
  department: string;
  managerId: string | null;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  calendarDays: number;
  businessDays: number;
  reason: string;
  status: LeaveStatus;
  managerComment?: string;
  decidedBy?: string;
  decidedAt?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
  timeline: LeaveRequestTimelineItem[];
}

export interface Holiday {
  id: string;
  date: string;
  name: string;
  region: string;
  isBlackout?: boolean;
}

export interface PolicyDocument {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  version: string;
  uploadedBy: string;
  uploadedByName: string;
  status: 'indexed' | 'processing' | 'failed';
  chunkCount: number;
  charCount: number;
  rawText: string;
  createdAt: string;
  updatedAt: string;
}

export interface PolicyChunk {
  id: string;
  docId: string;
  docTitle: string;
  version: string;
  page: number;
  section: string;
  uploadedBy: string;
  content: string;
  sanitized: boolean;
  injectionFlagged: boolean;
  embedding?: number[];
}

export interface Citation {
  chunkId: string;
  docId: string;
  docTitle: string;
  page: number;
  section: string;
  score: number;
  excerpt: string;
}

export type AgentStepStatus = 'running' | 'completed' | 'interrupted' | 'skipped' | 'error';

export interface AgentStep {
  id: string;
  node:
    | 'understand_intent'
    | 'retrieve_policy'
    | 'check_balance'
    | 'check_requests'
    | 'check_team_approvals'
    | 'check_conflicts'
    | 'validate_policy'
    | 'risk_gate'
    | 'human_approval'
    | 'execute_action'
    | 'audit_and_respond';
  label: string;
  status: AgentStepStatus;
  durationMs: number;
  startedAt: string;
  inputSummary?: Record<string, unknown>;
  outputSummary?: Record<string, unknown>;
  error?: string;
}

export interface ValidationRuleCheck {
  rule: string;
  passed: boolean;
  detail: string;
}

export interface ApprovalInterruptPayload {
  actionType: 'submit_leave' | 'cancel_leave' | 'clarify';
  summary: string;
  leaveType?: LeaveType;
  startDate?: string;
  endDate?: string;
  calendarDays?: number;
  businessDays?: number;
  reason?: string;
  requestId?: string;
  balanceBefore?: number;
  balanceAfter?: number;
  conflicts?: string[];
  validationVerdict?: 'eligible' | 'needs_approval' | 'not_eligible';
  validationChecks?: ValidationRuleCheck[];
  citations?: Citation[];
  clarificationQuestion?: string;
  resolved?: boolean;
  resolution?: 'approved' | 'rejected' | 'edited';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  steps?: AgentStep[];
  citations?: Citation[];
  interrupt?: ApprovalInterruptPayload;
  traceId?: string;
  tokenUsage?: {
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  };
}

export interface AgentThread {
  id: string;
  userId: string;
  title: string;
  status: 'idle' | 'interrupted' | 'completed';
  checkpointState?: {
    intent: string;
    leaveType?: LeaveType;
    startDate?: string;
    endDate?: string;
    reason?: string;
    requestId?: string;
    citations: Citation[];
    steps: AgentStep[];
    interruptPayload: ApprovalInterruptPayload;
    traceId: string;
    startTimeMs: number;
    tokenUsage: {
      inputTokens: number;
      outputTokens: number;
      estimatedCostUsd: number;
    };
  };
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditEntry {
  id: string;
  sequence: number;
  traceId: string;
  userId: string;
  userName: string;
  role: UserRole;
  action: string;
  category: 'agent' | 'tool' | 'approval' | 'leave' | 'document' | 'auth';
  status: 'success' | 'failure' | 'interrupted';
  latencyMs: number;
  inputRedacted: Record<string, unknown>;
  outputRedacted: Record<string, unknown>;
  tokenUsage?: {
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  };
  prevHash: string;
  hash: string;
  timestamp: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: 'info' | 'approval' | 'success' | 'warning';
  read: boolean;
  linkTo?: string;
  createdAt: string;
}

export interface MockDispatchRecord {
  id: string;
  channel: 'email' | 'slack';
  recipient: string;
  subject: string;
  preview: string;
  timestamp: string;
  mocked: true;
}

export interface DashboardMetrics {
  kpis: {
    label: string;
    value: string;
    subtext: string;
  }[];
  leaveByType: { type: string; used: number; pending: number; available: number }[];
  agentPerformance: { day: string; runs: number; avgLatencyMs: number; successRate: number }[];
  topPolicyQuestions: { question: string; count: number }[];
}

export interface RagEvalItem {
  question: string;
  expectedDocTitle: string;
  expectedSectionKeyword: string;
  matched: boolean;
  topDocTitle: string | null;
  topSection: string | null;
  topScore: number;
}

export interface RagEvalReport {
  totalQuestions: number;
  hits: number;
  hitRate: number;
  evaluatedAt: string;
  results: RagEvalItem[];
}

export const EXPENSE_CATEGORIES = ['travel', 'lodging', 'meals', 'equipment'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  travel: 'Travel & Transit',
  lodging: 'Hotel & Lodging',
  meals: 'Meals & Per Diem',
  equipment: 'Home Office & Equipment',
};

export type ExpenseStatus = 'pending_manager' | 'approved' | 'rejected';

export interface ExpenseClaim {
  id: string;
  userId: string;
  userName: string;
  department: string;
  managerId: string | null;
  category: ExpenseCategory;
  amountUsd: number;
  expenseDate: string;
  merchant: string;
  description: string;
  requiresPreApproval: boolean;
  policyWarning?: string;
  status: ExpenseStatus;
  managerComment?: string;
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface PolicySection {
  id: string;
  heading: string;
  page: number;
  body: string;
}

export interface PolicyFullDocument extends Omit<PolicyDocument, 'rawText'> {
  rawText: string;
  sections: PolicySection[];
}

export interface WorkflowNodeSpec {
  id: string;
  order: number;
  label: string;
  kind: 'llm' | 'rag' | 'deterministic' | 'guardrail' | 'interrupt' | 'execution' | 'audit';
  summary: string;
  inputs: string[];
  outputs: string[];
  guardrails: string[];
}

export interface WorkflowOverview {
  graphName: string;
  checkpointBackend: string;
  nodes: WorkflowNodeSpec[];
  checkpoints: {
    threadId: string;
    title: string;
    status: AgentThread['status'];
    updatedAt: string;
    pendingSummary?: string;
    stepCount: number;
  }[];
  stats: {
    totalRuns: number;
    interruptedThreads: number;
    completedThreads: number;
    avgLatencyMs: number;
  };
}

