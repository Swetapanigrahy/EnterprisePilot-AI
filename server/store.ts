import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import type {
  AgentThread,
  AppNotification,
  AuditEntry,
  ExpenseClaim,
  Holiday,
  LeaveBalance,
  LeaveRequest,
  MockDispatchRecord,
  PolicyChunk,
  PolicyDocument,
  UserRecord,
} from '../src/shared/types.ts';
import { computeAuditHash } from './audit.ts';
import { chunkPolicyDocument } from './rag.ts';

export interface DatabaseState {
  users: UserRecord[];
  balances: LeaveBalance[];
  leaveRequests: LeaveRequest[];
  expenses: ExpenseClaim[];
  holidays: Holiday[];
  documents: PolicyDocument[];
  chunks: PolicyChunk[];
  threads: AgentThread[];
  auditLogs: AuditEntry[];
  notifications: AppNotification[];
  mockDispatches: MockDispatchRecord[];
  nextRequestNum: number;
  nextExpenseNum: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

let cachedDb: DatabaseState | null = null;

const ACME_LEAVE_POLICY_TEXT = `# Acme Corp Global Leave & Time-Off Policy (2026)
Effective Date: January 1, 2026 | Document ID: POL-HR-2026-01 | Version 2.4

--- Page 1 ---
## 1. Leave Types & Annual Entitlements
Acme Corp provides competitive paid time off to support employee wellbeing and sustainable performance:
- **Annual Leave (PTO)**: Full-time employees receive **20 paid business days** per calendar year, accrued evenly at 1.67 days per month (front-loaded on January 1 for eligible full-time staff).
- **Sick Leave**: **10 paid days** per calendar year for personal illness, medical appointments, or acute recovery. Sick leave does not carry forward.
- **Casual Leave**: **5 paid days** per calendar year for urgent personal matters or family errands that arise with short notice.
- **Parental Leave**: Up to **16 weeks (80 business days)** of 100% paid leave for primary and secondary caregivers upon birth, adoption, or foster placement.
- **Unpaid Leave**: Available upon exhaustion of paid balances with Manager and VP of People Operations approval, up to 30 calendar days.

## 2. Carry-Forward & Accrual Rules
Unused **Annual Leave** up to a maximum of **5 business days** automatically carries forward into the next calendar year.
- Carried-forward days must be utilized on or before **March 31** of the following year; unused carry-forward days expire on April 1 unless prohibited by local statutory law.
- Casual Leave and Sick Leave do not carry forward and are reset on January 1.
- Employees with a negative leave balance are not permitted to submit additional paid Annual Leave requests unless converted to Unpaid Leave.

--- Page 2 ---
## 3. Notice Periods & Consecutive Day Limits
To maintain team continuity and sprint predictability, employees should adhere to the following notice rules:
- **1 to 2 business days**: At least **2 business days** advance notice is recommended (same-day notice is accepted for Sick or emergency Casual Leave).
- **3 to 5 business days**: Minimum **7 calendar days** advance notice prior to the start date.
- **6 or more consecutive business days**: Minimum **14 calendar days** advance notice and a documented handoff plan.
- **Maximum Consecutive Days**: Standard Annual Leave requests may not exceed **10 consecutive business days** without secondary approval from the Department Director or VP of People Operations.

## 4. Blackout Windows & Team Overlap
Certain critical operational windows require full coverage:
- **Q4 Year-End Freeze & Payroll Blackout**: **December 22 through December 31** is a designated Company Blackout Window for Engineering, Finance, and People Operations. Leave during blackout dates requires explicit Manager + HR Admin exception approval.
- **December 1–21 Holiday Window**: Requests between December 1 and December 21 are eligible under standard Annual or Casual Leave rules provided team coverage criteria are met.
- **Team Overlap Threshold**: No more than **2 employees within the same department** may take overlapping planned leave simultaneously without Manager override.

--- Page 3 ---
## 5. Medical Documentation & Approval Routing
- **Medical Documentation**: Sick leave exceeding **3 consecutive business days** requires a licensed medical practitioner's note uploaded to HR Operations upon return.
- **Approval Routing**: All Annual, Casual, Unpaid, and Parental leave requests transition to \`pending_manager\` upon submission and require Manager sign-off within 48 business hours.
- **Cancellations & Modifications**: Approved or pending requests may be cancelled by the employee prior to the start date. Cancelled pending days are immediately restored to the employee's available balance.
`;

const REMOTE_WORK_HANDBOOK_TEXT = `# Remote Work & Hybrid Operations Handbook
Effective Date: March 1, 2026 | Version 1.8

--- Page 1 ---
## 1. Hybrid Attendance & Core Hours
Acme Corp operates a **3-2 Hybrid Model**: employees within 35 miles of a hub work onsite Tuesday, Wednesday, and Thursday, and remotely Monday and Friday.
- **Core Collaboration Hours**: All team members are expected to be reachable on Slack and Google Meet between **10:00 AM and 3:00 PM** in their primary hub time zone.

## 2. Home Office Equipment Stipend
- Newly hired full-time employees receive a one-time **$1,000 USD** Home Office Equipment Stipend for ergonomic chairs, monitors, and lighting.
- Employees also receive **$75/month** toward high-speed residential internet.

## 3. Working Abroad (Workations)
Full-time employees in good standing may work remotely from an approved international location for up to **20 business days per calendar year**, subject to Manager and Security approval 14 days in advance.
`;

const EXPENSE_POLICY_TEXT = `# Expense & Travel Reimbursement Policy
Effective Date: February 1, 2026 | Version 3.1

--- Page 1 ---
## 1. Expense Submission Deadlines
- All business travel and client meal expenses must be submitted with itemized receipts within **30 calendar days** of the transaction date.
- Any single expense exceeding **$500** requires pre-approval from the employee's direct manager.

## 2. Travel Per Diem & Lodging
- Domestic hotel stays are capped at **$275/night** before taxes ($350/night in Tier-1 metro hubs such as New York, San Francisco, and London).
- Meals during business travel are reimbursed up to **$85/day** with itemized receipts; alcohol is not reimbursable unless tied to pre-approved client entertainment.
`;

function createInitialSeedData(): DatabaseState {
  const demoPassword = process.env.DEMO_USER_PASSWORD || 'DemoUser!2026';
  const passwordHash = bcrypt.hashSync(demoPassword, 10);

  const users: UserRecord[] = [
    {
      id: 'usr-hr-1',
      name: 'Priya Sharma',
      email: 'hr@enterprisepilot.ai',
      passwordHash,
      role: 'hr_admin',
      department: 'People Operations',
      title: 'VP of People Operations',
      managerId: null,
      isActive: true,
    },
    {
      id: 'usr-mgr-1',
      name: 'Marcus Vance',
      email: 'manager@enterprisepilot.ai',
      passwordHash,
      role: 'manager',
      department: 'Engineering',
      title: 'Engineering Manager',
      managerId: 'usr-hr-1',
      isActive: true,
    },
    {
      id: 'usr-mgr-2',
      name: 'Elena Rodriguez',
      email: 'elena.rodriguez@enterprisepilot.ai',
      passwordHash,
      role: 'manager',
      department: 'Product',
      title: 'Director of Product',
      managerId: 'usr-hr-1',
      isActive: true,
    },
    {
      id: 'usr-emp-1',
      name: 'Alex Rivera',
      email: 'employee@enterprisepilot.ai',
      passwordHash,
      role: 'employee',
      department: 'Engineering',
      title: 'Senior Software Engineer',
      managerId: 'usr-mgr-1',
      isActive: true,
    },
    {
      id: 'usr-emp-2',
      name: 'Sophia Chen',
      email: 'sophia.chen@enterprisepilot.ai',
      passwordHash,
      role: 'employee',
      department: 'Engineering',
      title: 'Staff Frontend Engineer',
      managerId: 'usr-mgr-1',
      isActive: true,
    },
    {
      id: 'usr-emp-3',
      name: "Liam O'Connor",
      email: 'liam.oconnor@enterprisepilot.ai',
      passwordHash,
      role: 'employee',
      department: 'Engineering',
      title: 'Platform Engineer',
      managerId: 'usr-mgr-1',
      isActive: true,
    },
    {
      id: 'usr-emp-4',
      name: 'Aisha Patel',
      email: 'aisha.patel@enterprisepilot.ai',
      passwordHash,
      role: 'employee',
      department: 'Engineering',
      title: 'ML Engineer',
      managerId: 'usr-mgr-1',
      isActive: true,
    },
    {
      id: 'usr-emp-5',
      name: 'Noah Kim',
      email: 'noah.kim@enterprisepilot.ai',
      passwordHash,
      role: 'employee',
      department: 'Product',
      title: 'Senior Product Designer',
      managerId: 'usr-mgr-2',
      isActive: true,
    },
    {
      id: 'usr-emp-6',
      name: 'Maya Lin',
      email: 'maya.lin@enterprisepilot.ai',
      passwordHash,
      role: 'employee',
      department: 'Product',
      title: 'Product Manager',
      managerId: 'usr-mgr-2',
      isActive: true,
    },
    {
      id: 'usr-emp-7',
      name: 'Daniel Brooks',
      email: 'daniel.brooks@enterprisepilot.ai',
      passwordHash,
      role: 'employee',
      department: 'People Operations',
      title: 'HR Generalist',
      managerId: 'usr-hr-1',
      isActive: true,
    },
    {
      id: 'usr-emp-8',
      name: 'Hannah Abbott',
      email: 'hannah.abbott@enterprisepilot.ai',
      passwordHash,
      role: 'employee',
      department: 'Engineering',
      title: 'QA Automation Engineer',
      managerId: 'usr-mgr-1',
      isActive: true,
    },
  ];

  const balances: LeaveBalance[] = users.map((u) => {
    if (u.id === 'usr-emp-1') {
      return {
        userId: u.id,
        year: 2026,
        balances: {
          annual: { allocated: 20, used: 6, pending: 0, available: 14 },
          sick: { allocated: 10, used: 2, pending: 0, available: 8 },
          casual: { allocated: 5, used: 1, pending: 2, available: 2 },
          unpaid: { allocated: 30, used: 0, pending: 0, available: 30 },
          parental: { allocated: 80, used: 0, pending: 0, available: 80 },
        },
      };
    }
    if (u.id === 'usr-emp-2') {
      return {
        userId: u.id,
        year: 2026,
        balances: {
          annual: { allocated: 20, used: 4, pending: 5, available: 11 },
          sick: { allocated: 10, used: 1, pending: 0, available: 9 },
          casual: { allocated: 5, used: 1, pending: 0, available: 4 },
          unpaid: { allocated: 30, used: 0, pending: 0, available: 30 },
          parental: { allocated: 80, used: 0, pending: 0, available: 80 },
        },
      };
    }
    return {
      userId: u.id,
      year: 2026,
      balances: {
        annual: { allocated: 20, used: 3, pending: 0, available: 17 },
        sick: { allocated: 10, used: 1, pending: 0, available: 9 },
        casual: { allocated: 5, used: 0, pending: 0, available: 5 },
        unpaid: { allocated: 30, used: 0, pending: 0, available: 30 },
        parental: { allocated: 80, used: 0, pending: 0, available: 80 },
      },
    };
  });

  const holidays: Holiday[] = [
    { id: 'hol-1', date: '2026-01-01', name: "New Year's Day", region: 'Global' },
    { id: 'hol-2', date: '2026-05-25', name: 'Memorial Day', region: 'US' },
    { id: 'hol-3', date: '2026-07-03', name: 'Independence Day (Observed)', region: 'US' },
    { id: 'hol-4', date: '2026-09-07', name: 'Labor Day', region: 'US' },
    { id: 'hol-5', date: '2026-11-26', name: 'Thanksgiving Day', region: 'US' },
    { id: 'hol-6', date: '2026-12-22', name: 'Q4 Payroll & Release Freeze (Blackout)', region: 'Global', isBlackout: true },
    { id: 'hol-7', date: '2026-12-23', name: 'Q4 Payroll & Release Freeze (Blackout)', region: 'Global', isBlackout: true },
    { id: 'hol-8', date: '2026-12-24', name: 'Christmas Eve (Blackout)', region: 'Global', isBlackout: true },
    { id: 'hol-9', date: '2026-12-25', name: 'Christmas Day', region: 'Global', isBlackout: true },
    { id: 'hol-10', date: '2026-12-31', name: "New Year's Eve (Blackout)", region: 'Global', isBlackout: true },
  ];

  const leaveRequests: LeaveRequest[] = [
    {
      id: 'LR-101',
      userId: 'usr-emp-1',
      userName: 'Alex Rivera',
      department: 'Engineering',
      managerId: 'usr-mgr-1',
      leaveType: 'annual',
      startDate: '2026-10-14',
      endDate: '2026-10-16',
      calendarDays: 3,
      businessDays: 3,
      reason: 'Autumn family getaway',
      status: 'approved',
      managerComment: 'Approved—sprint handoff already covered with Sophia.',
      decidedBy: 'Marcus Vance',
      decidedAt: '2026-10-05T15:20:00.000Z',
      createdAt: '2026-10-04T10:15:00.000Z',
      updatedAt: '2026-10-05T15:20:00.000Z',
      timeline: [
        { status: 'Submitted', actorName: 'Alex Rivera', timestamp: '2026-10-04T10:15:00.000Z' },
        {
          status: 'Approved',
          actorName: 'Marcus Vance',
          comment: 'Approved—sprint handoff already covered with Sophia.',
          timestamp: '2026-10-05T15:20:00.000Z',
        },
      ],
    },
    {
      id: 'LR-102',
      userId: 'usr-emp-1',
      userName: 'Alex Rivera',
      department: 'Engineering',
      managerId: 'usr-mgr-1',
      leaveType: 'casual',
      startDate: '2026-11-30',
      endDate: '2026-12-01',
      calendarDays: 2,
      businessDays: 2,
      reason: 'Home lease renewal & utility inspection',
      status: 'pending_manager',
      createdAt: '2026-11-18T09:30:00.000Z',
      updatedAt: '2026-11-18T09:30:00.000Z',
      timeline: [
        { status: 'Submitted', actorName: 'Alex Rivera', timestamp: '2026-11-18T09:30:00.000Z' },
      ],
    },
    {
      id: 'LR-103',
      userId: 'usr-emp-2',
      userName: 'Sophia Chen',
      department: 'Engineering',
      managerId: 'usr-mgr-1',
      leaveType: 'annual',
      startDate: '2026-12-14',
      endDate: '2026-12-18',
      calendarDays: 5,
      businessDays: 5,
      reason: 'Winter travel to Vancouver',
      status: 'pending_manager',
      createdAt: '2026-11-19T14:05:00.000Z',
      updatedAt: '2026-11-19T14:05:00.000Z',
      timeline: [
        { status: 'Submitted', actorName: 'Sophia Chen', timestamp: '2026-11-19T14:05:00.000Z' },
      ],
    },
    {
      id: 'LR-104',
      userId: 'usr-emp-3',
      userName: "Liam O'Connor",
      department: 'Engineering',
      managerId: 'usr-mgr-1',
      leaveType: 'sick',
      startDate: '2026-11-18',
      endDate: '2026-11-19',
      calendarDays: 2,
      businessDays: 2,
      reason: 'Seasonal flu recovery',
      status: 'approved',
      managerComment: 'Get well soon, Liam.',
      decidedBy: 'Marcus Vance',
      decidedAt: '2026-11-18T08:45:00.000Z',
      createdAt: '2026-11-18T08:10:00.000Z',
      updatedAt: '2026-11-18T08:45:00.000Z',
      timeline: [
        { status: 'Submitted', actorName: "Liam O'Connor", timestamp: '2026-11-18T08:10:00.000Z' },
        {
          status: 'Approved',
          actorName: 'Marcus Vance',
          comment: 'Get well soon, Liam.',
          timestamp: '2026-11-18T08:45:00.000Z',
        },
      ],
    },
    {
      id: 'LR-105',
      userId: 'usr-emp-5',
      userName: 'Noah Kim',
      department: 'Product',
      managerId: 'usr-mgr-2',
      leaveType: 'annual',
      startDate: '2026-12-07',
      endDate: '2026-12-10',
      calendarDays: 4,
      businessDays: 4,
      reason: 'Family holiday trip',
      status: 'pending_manager',
      createdAt: '2026-11-17T11:00:00.000Z',
      updatedAt: '2026-11-17T11:00:00.000Z',
      timeline: [
        { status: 'Submitted', actorName: 'Noah Kim', timestamp: '2026-11-17T11:00:00.000Z' },
      ],
    },
  ];

  const now = new Date().toISOString();
  const docsRaw = [
    {
      id: 'doc-policy-leave',
      title: 'Acme Corp Global Leave & Time-Off Policy (2026)',
      fileName: 'acme-leave-policy-2026.md',
      mimeType: 'text/markdown',
      version: '2.4',
      uploadedBy: 'usr-hr-1',
      uploadedByName: 'Priya Sharma',
      rawText: ACME_LEAVE_POLICY_TEXT,
    },
    {
      id: 'doc-policy-remote',
      title: 'Remote Work & Hybrid Operations Handbook',
      fileName: 'remote-work-handbook.md',
      mimeType: 'text/markdown',
      version: '1.8',
      uploadedBy: 'usr-hr-1',
      uploadedByName: 'Priya Sharma',
      rawText: REMOTE_WORK_HANDBOOK_TEXT,
    },
    {
      id: 'doc-policy-expense',
      title: 'Expense & Travel Reimbursement Policy',
      fileName: 'expense-travel-policy.md',
      mimeType: 'text/markdown',
      version: '3.1',
      uploadedBy: 'usr-hr-1',
      uploadedByName: 'Priya Sharma',
      rawText: EXPENSE_POLICY_TEXT,
    },
  ];

  const documents: PolicyDocument[] = [];
  const chunks: PolicyChunk[] = [];

  for (const d of docsRaw) {
    const docChunks = chunkPolicyDocument({
      id: d.id,
      title: d.title,
      version: d.version,
      uploadedBy: d.uploadedBy,
      rawText: d.rawText,
    });
    chunks.push(...docChunks);
    documents.push({
      ...d,
      status: 'indexed',
      chunkCount: docChunks.length,
      charCount: d.rawText.length,
      createdAt: now,
      updatedAt: now,
    });
  }

  const auditLogs: AuditEntry[] = [];
  const seedEvents: Omit<AuditEntry, 'hash' | 'prevHash'>[] = [
    {
      id: 'AUD-0001',
      sequence: 1,
      traceId: 'trc-seed-001',
      userId: 'usr-hr-1',
      userName: 'Priya Sharma',
      role: 'hr_admin',
      action: 'document.indexed',
      category: 'document',
      status: 'success',
      latencyMs: 312,
      inputRedacted: { title: 'Acme Corp Global Leave & Time-Off Policy (2026)', version: '2.4' },
      outputRedacted: { chunkCount: chunks.filter((c) => c.docId === 'doc-policy-leave').length },
      timestamp: '2026-11-17T08:00:00.000Z',
    },
    {
      id: 'AUD-0002',
      sequence: 2,
      traceId: 'trc-seed-002',
      userId: 'usr-emp-1',
      userName: 'Alex Rivera',
      role: 'employee',
      action: 'leave.submitted',
      category: 'leave',
      status: 'success',
      latencyMs: 42,
      inputRedacted: { requestId: 'LR-102', leaveType: 'casual', dates: '2026-11-30..2026-12-01' },
      outputRedacted: { status: 'pending_manager' },
      timestamp: '2026-11-18T09:30:00.000Z',
    },
    {
      id: 'AUD-0003',
      sequence: 3,
      traceId: 'trc-seed-003',
      userId: 'usr-mgr-1',
      userName: 'Marcus Vance',
      role: 'manager',
      action: 'approval.decided',
      category: 'approval',
      status: 'success',
      latencyMs: 38,
      inputRedacted: { requestId: 'LR-104', decision: 'approved' },
      outputRedacted: { employee: "Liam O'Connor", status: 'approved' },
      timestamp: '2026-11-18T08:45:00.000Z',
    },
  ];

  let prevHash = '0'.repeat(64);
  for (const item of seedEvents) {
    const hash = computeAuditHash(prevHash, item);
    auditLogs.push({ ...item, prevHash, hash });
    prevHash = hash;
  }

  const notifications: AppNotification[] = [
    {
      id: 'ntf-1',
      userId: 'usr-mgr-1',
      title: '2 Pending Leave Approvals',
      body: 'Alex Rivera (LR-102) and Sophia Chen (LR-103) are awaiting manager review.',
      type: 'approval',
      read: false,
      linkTo: 'approvals',
      createdAt: '2026-11-19T14:05:00.000Z',
    },
    {
      id: 'ntf-2',
      userId: 'usr-emp-1',
      title: 'Leave Request LR-101 Approved',
      body: 'Marcus Vance approved your October annual leave request.',
      type: 'success',
      read: true,
      linkTo: 'leave',
      createdAt: '2026-10-05T15:20:00.000Z',
    },
    {
      id: 'ntf-3',
      userId: 'usr-hr-1',
      title: '2026 Leave Policy Indexed',
      body: 'Acme Corp Global Leave & Time-Off Policy v2.4 is active in the Knowledge Base.',
      type: 'info',
      read: false,
      linkTo: 'documents',
      createdAt: '2026-11-17T08:00:00.000Z',
    },
  ];

  const mockDispatches: MockDispatchRecord[] = [
    {
      id: 'dsp-1',
      channel: 'slack',
      recipient: '#mgr-marcus-vance',
      subject: 'Pending Leave Request LR-103',
      preview: 'Sophia Chen requested 5 Annual Leave days (Dec 14 – Dec 18, 2026).',
      timestamp: '2026-11-19T14:05:02.000Z',
      mocked: true,
    },
  ];

  const expenses: ExpenseClaim[] = [
    {
      id: 'EXP-201',
      userId: 'usr-emp-1',
      userName: 'Alex Rivera',
      department: 'Engineering',
      managerId: 'usr-mgr-1',
      category: 'equipment',
      amountUsd: 420,
      expenseDate: '2026-11-08',
      merchant: 'Ergotron Direct',
      description: 'Dual monitor desk mount under Home Office Equipment Stipend',
      requiresPreApproval: false,
      status: 'approved',
      managerComment: 'Within $1,000 onboarding & home office allowance.',
      decidedBy: 'Marcus Vance',
      decidedAt: '2026-11-10T11:15:00.000Z',
      createdAt: '2026-11-09T14:20:00.000Z',
    },
    {
      id: 'EXP-202',
      userId: 'usr-emp-1',
      userName: 'Alex Rivera',
      department: 'Engineering',
      managerId: 'usr-mgr-1',
      category: 'lodging',
      amountUsd: 640,
      expenseDate: '2026-11-14',
      merchant: 'The Hoxton Chicago (2 nights)',
      description: 'Customer architecture summit hotel stay ($320/night)',
      requiresPreApproval: true,
      policyWarning:
        'Exceeds $500 single-expense pre-approval threshold and $275/night standard domestic lodging cap.',
      status: 'pending_manager',
      createdAt: '2026-11-15T16:45:00.000Z',
    },
    {
      id: 'EXP-203',
      userId: 'usr-emp-2',
      userName: 'Sophia Chen',
      department: 'Engineering',
      managerId: 'usr-mgr-1',
      category: 'meals',
      amountUsd: 78,
      expenseDate: '2026-11-17',
      merchant: 'Tartine Manufactory',
      description: 'Team design-review working lunch (itemized receipt attached)',
      requiresPreApproval: false,
      status: 'pending_manager',
      createdAt: '2026-11-18T13:10:00.000Z',
    },
    {
      id: 'EXP-204',
      userId: 'usr-emp-5',
      userName: 'Noah Kim',
      department: 'Product',
      managerId: 'usr-mgr-2',
      category: 'travel',
      amountUsd: 312,
      expenseDate: '2026-11-11',
      merchant: 'United Airlines',
      description: 'Round-trip economy airfare for Seattle user research interviews',
      requiresPreApproval: false,
      status: 'approved',
      managerComment: 'Approved for Q4 customer discovery.',
      decidedBy: 'Elena Rodriguez',
      decidedAt: '2026-11-12T10:05:00.000Z',
      createdAt: '2026-11-11T17:30:00.000Z',
    },
  ];

  return {
    users,
    balances,
    leaveRequests,
    expenses,
    holidays,
    documents,
    chunks,
    threads: [],
    auditLogs,
    notifications,
    mockDispatches,
    nextRequestNum: 106,
    nextExpenseNum: 205,
  };
}

export function getDb(): DatabaseState {
  if (cachedDb) return cachedDb;

  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseState;
      if (!Array.isArray(parsed.expenses)) {
        const seeded = createInitialSeedData();
        parsed.expenses = seeded.expenses;
        parsed.nextExpenseNum = seeded.nextExpenseNum;
      }
      if (!parsed.nextExpenseNum) {
        parsed.nextExpenseNum = 205;
      }
      cachedDb = parsed;
      return cachedDb;
    } catch {
      // Fallback to fresh seed if file is corrupted
    }
  }

  cachedDb = createInitialSeedData();
  saveDb();
  return cachedDb;
}

export function saveDb(): void {
  if (!cachedDb) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${DB_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(cachedDb, null, 2), 'utf8');
    fs.renameSync(tmpPath, DB_PATH);
  } catch {
    const fallbackDir = path.join(os.tmpdir(), 'enterprisepilot-data');
    if (!fs.existsSync(fallbackDir)) {
      fs.mkdirSync(fallbackDir, { recursive: true });
    }
    const fallbackFile = path.join(fallbackDir, 'db.json');
    fs.writeFileSync(fallbackFile, JSON.stringify(cachedDb, null, 2), 'utf8');
  }
}

export function resetDemoDb(): DatabaseState {
  cachedDb = createInitialSeedData();
  saveDb();
  return cachedDb;
}
