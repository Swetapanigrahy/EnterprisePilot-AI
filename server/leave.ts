import type {
  LeaveBalance,
  LeaveRequest,
  LeaveType,
  ValidationRuleCheck,
} from '../src/shared/types.ts';
import { appendAuditEntry } from './audit.ts';
import { getDb, saveDb } from './store.ts';

export function calculateDateStats(startDate: string, endDate: string): {
  calendarDays: number;
  businessDays: number;
  weekendDays: string[];
  holidayHits: { date: string; name: string; isBlackout?: boolean }[];
} {
  const db = getDb();
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    throw new Error('Invalid date range: endDate must be on or after startDate.');
  }

  let calendarDays = 0;
  let businessDays = 0;
  const weekendDays: string[] = [];
  const holidayHits: { date: string; name: string; isBlackout?: boolean }[] = [];

  const cur = new Date(start);
  while (cur <= end) {
    calendarDays += 1;
    const iso = cur.toISOString().slice(0, 10);
    const dayOfWeek = cur.getUTCDay();
    const holiday = db.holidays.find((h) => h.date === iso);

    if (dayOfWeek === 0 || dayOfWeek === 6) {
      weekendDays.push(iso);
    } else if (holiday && !holiday.isBlackout) {
      holidayHits.push({ date: iso, name: holiday.name, isBlackout: false });
    } else {
      businessDays += 1;
      if (holiday?.isBlackout) {
        holidayHits.push({ date: iso, name: holiday.name, isBlackout: true });
      }
    }

    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  return { calendarDays, businessDays, weekendDays, holidayHits };
}

export function getUserBalance(userId: string): LeaveBalance {
  const db = getDb();
  const existing = db.balances.find((b) => b.userId === userId && b.year === 2026);
  if (existing) return existing;

  const fallback: LeaveBalance = {
    userId,
    year: 2026,
    balances: {
      annual: { allocated: 20, used: 0, pending: 0, available: 20 },
      sick: { allocated: 10, used: 0, pending: 0, available: 10 },
      casual: { allocated: 5, used: 0, pending: 0, available: 5 },
      unpaid: { allocated: 30, used: 0, pending: 0, available: 30 },
      parental: { allocated: 80, used: 0, pending: 0, available: 80 },
    },
  };
  db.balances.push(fallback);
  saveDb();
  return fallback;
}

export function checkTeamAndSelfConflicts(params: {
  userId: string;
  department: string;
  startDate: string;
  endDate: string;
}): {
  selfOverlaps: LeaveRequest[];
  teamOverlaps: LeaveRequest[];
  blackoutDates: { date: string; name: string }[];
  dateStats: ReturnType<typeof calculateDateStats>;
} {
  const db = getDb();
  const dateStats = calculateDateStats(params.startDate, params.endDate);

  const overlaps = db.leaveRequests.filter(
    (r) =>
      (r.status === 'approved' || r.status === 'pending_manager') &&
      r.startDate <= params.endDate &&
      r.endDate >= params.startDate,
  );

  const selfOverlaps = overlaps.filter((r) => r.userId === params.userId);
  const teamOverlaps = overlaps.filter(
    (r) => r.userId !== params.userId && r.department === params.department,
  );
  const blackoutDates = dateStats.holidayHits
    .filter((h) => h.isBlackout)
    .map((h) => ({ date: h.date, name: h.name }));

  return { selfOverlaps, teamOverlaps, blackoutDates, dateStats };
}

export function validateLeaveRules(params: {
  userId: string;
  department: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
}): {
  verdict: 'eligible' | 'needs_approval' | 'not_eligible';
  checks: ValidationRuleCheck[];
  businessDays: number;
  calendarDays: number;
  balanceBefore: number;
  balanceAfter: number;
  conflicts: string[];
} {
  const balance = getUserBalance(params.userId);
  const balSlot = balance.balances[params.leaveType];
  const conflictCheck = checkTeamAndSelfConflicts({
    userId: params.userId,
    department: params.department,
    startDate: params.startDate,
    endDate: params.endDate,
  });

  const { businessDays, calendarDays, weekendDays } = conflictCheck.dateStats;
  const checks: ValidationRuleCheck[] = [];
  const conflicts: string[] = [];

  // 1. Working days check
  checks.push({
    rule: 'Working Days Calculation',
    passed: businessDays > 0,
    detail:
      businessDays > 0
        ? `${businessDays} business day(s) across ${calendarDays} calendar day(s)${
            weekendDays.length > 0 ? ` (${weekendDays.length} weekend day(s) excluded)` : ''
          }.`
        : 'Selected range falls entirely on weekends/company holidays (0 business days).',
  });

  // 2. Balance sufficiency
  const sufficient = params.leaveType === 'unpaid' || balSlot.available >= businessDays;
  checks.push({
    rule: 'Balance Sufficiency',
    passed: sufficient,
    detail: sufficient
      ? `Available ${params.leaveType} balance: ${balSlot.available} day(s); remaining after request: ${balSlot.available - businessDays} day(s).`
      : `Insufficient ${params.leaveType} balance (${balSlot.available} available vs ${businessDays} required).`,
  });

  // 3. Notice period (7 calendar days for >=3 business days annual leave)
  const today = new Date();
  const start = new Date(`${params.startDate}T00:00:00Z`);
  const leadDays = Math.ceil((start.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const noticeRequired = params.leaveType === 'annual' && businessDays >= 3 ? 7 : 0;
  const noticeOk = leadDays >= noticeRequired;
  checks.push({
    rule: 'Advance Notice Period',
    passed: noticeOk,
    detail:
      noticeRequired > 0
        ? `Lead time is ${leadDays} day(s) (policy minimum: ${noticeRequired} days for >=3 business days).`
        : `Lead time is ${leadDays} day(s); meets policy requirement for ${businessDays} business day(s).`,
  });

  // 4. Max consecutive days (10 days for annual)
  const withinMaxConsecutive = params.leaveType !== 'annual' || businessDays <= 10;
  checks.push({
    rule: 'Consecutive Day Limit',
    passed: withinMaxConsecutive,
    detail: withinMaxConsecutive
      ? `${businessDays} business day(s) is within the 10-day standard threshold.`
      : `${businessDays} days exceeds the 10-day cap and requires VP People Operations sign-off.`,
  });

  // 5. Self overlap
  const noSelfOverlap = conflictCheck.selfOverlaps.length === 0;
  if (!noSelfOverlap) {
    conflicts.push(
      `Overlaps with your existing request ${conflictCheck.selfOverlaps.map((r) => r.id).join(', ')}`,
    );
  }
  checks.push({
    rule: 'Personal Overlap Check',
    passed: noSelfOverlap,
    detail: noSelfOverlap
      ? 'No overlapping approved or pending leave on your schedule.'
      : `Conflicts with existing request(s): ${conflictCheck.selfOverlaps.map((r) => r.id).join(', ')}.`,
  });

  // 6. Team coverage & Blackout window
  const teamCount = conflictCheck.teamOverlaps.length;
  const withinTeamCap = teamCount < 2;
  if (teamCount > 0) {
    conflicts.push(
      `${conflictCheck.teamOverlaps.map((r) => `${r.userName} (${r.startDate} to ${r.endDate})`).join('; ')}`,
    );
  }
  checks.push({
    rule: 'Department Overlap Cap (Max 2)',
    passed: withinTeamCap,
    detail:
      teamCount === 0
        ? `No other ${params.department} colleagues have leave during this window.`
        : `${teamCount} ${params.department} colleague(s) overlapping (${conflictCheck.teamOverlaps.map((r) => r.userName).join(', ')}).`,
  });

  const noBlackout = conflictCheck.blackoutDates.length === 0;
  if (!noBlackout) {
    conflicts.push(
      `Touches Company Blackout Window: ${conflictCheck.blackoutDates.map((b) => b.date).join(', ')}`,
    );
  }
  checks.push({
    rule: 'Company Blackout Window',
    passed: noBlackout,
    detail: noBlackout
      ? 'Dates do not fall inside the Q4 Dec 22–31 Blackout Window.'
      : `Touches blackout dates (${conflictCheck.blackoutDates.map((b) => b.date).join(', ')}). Exception approval required.`,
  });

  let verdict: 'eligible' | 'needs_approval' | 'not_eligible' = 'eligible';
  if (businessDays === 0 || !noSelfOverlap || (!sufficient && params.leaveType !== 'unpaid')) {
    verdict = 'not_eligible';
  } else if (!noBlackout || !withinTeamCap || !withinMaxConsecutive || !noticeOk || params.leaveType === 'unpaid') {
    verdict = 'needs_approval';
  }

  return {
    verdict,
    checks,
    businessDays,
    calendarDays,
    balanceBefore: balSlot.available,
    balanceAfter: balSlot.available - businessDays,
    conflicts,
  };
}

export function createLeaveRequest(params: {
  userId: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  reason: string;
  idempotencyKey?: string;
  traceId?: string;
}): { request: LeaveRequest; deduplicated: boolean } {
  const db = getDb();

  if (params.idempotencyKey) {
    const existing = db.leaveRequests.find((r) => r.idempotencyKey === params.idempotencyKey);
    if (existing) {
      return { request: existing, deduplicated: true };
    }
  }

  const user = db.users.find((u) => u.id === params.userId);
  if (!user) throw new Error('Authenticated user not found.');

  const validation = validateLeaveRules({
    userId: user.id,
    department: user.department,
    leaveType: params.leaveType,
    startDate: params.startDate,
    endDate: params.endDate,
  });

  if (validation.businessDays <= 0) {
    throw new Error('Selected date range contains 0 working business days.');
  }

  const bal = getUserBalance(user.id);
  const slot = bal.balances[params.leaveType];
  if (params.leaveType !== 'unpaid' && slot.available < validation.businessDays) {
    throw new Error(
      `Insufficient ${params.leaveType} leave balance (${slot.available} available, ${validation.businessDays} required).`,
    );
  }

  slot.pending += validation.businessDays;
  slot.available = Math.max(0, slot.allocated - slot.used - slot.pending);

  const id = `LR-${db.nextRequestNum}`;
  db.nextRequestNum += 1;
  const now = new Date().toISOString();

  const reqObj: LeaveRequest = {
    id,
    userId: user.id,
    userName: user.name,
    department: user.department,
    managerId: user.managerId,
    leaveType: params.leaveType,
    startDate: params.startDate,
    endDate: params.endDate,
    calendarDays: validation.calendarDays,
    businessDays: validation.businessDays,
    reason: params.reason,
    status: 'pending_manager',
    idempotencyKey: params.idempotencyKey,
    createdAt: now,
    updatedAt: now,
    timeline: [{ status: 'Submitted', actorName: user.name, timestamp: now }],
  };

  db.leaveRequests.unshift(reqObj);

  if (user.managerId) {
    const manager = db.users.find((u) => u.id === user.managerId);
    db.notifications.unshift({
      id: `ntf-${Date.now()}`,
      userId: user.managerId,
      title: `New Leave Request ${id}`,
      body: `${user.name} requested ${validation.businessDays} day(s) of ${params.leaveType} leave (${params.startDate} to ${params.endDate}).`,
      type: 'approval',
      read: false,
      linkTo: 'approvals',
      createdAt: now,
    });
    if (manager) {
      db.mockDispatches.unshift({
        id: `dsp-${Date.now()}`,
        channel: 'email',
        recipient: manager.email,
        subject: `[Approval Needed] ${user.name} — ${id}`,
        preview: `${validation.businessDays} business day(s) ${params.leaveType} leave (${params.startDate} to ${params.endDate}).`,
        timestamp: now,
        mocked: true,
      });
    }
  }

  saveDb();

  appendAuditEntry({
    traceId: params.traceId ?? `trc-leave-${Date.now()}`,
    userId: user.id,
    userName: user.name,
    role: user.role,
    action: 'leave.submitted',
    category: 'leave',
    status: 'success',
    latencyMs: 24,
    input: {
      leaveType: params.leaveType,
      startDate: params.startDate,
      endDate: params.endDate,
      idempotencyKey: params.idempotencyKey,
    },
    output: { requestId: id, businessDays: validation.businessDays, status: 'pending_manager' },
  });

  return { request: reqObj, deduplicated: false };
}

export function cancelLeaveRequest(params: {
  requestId: string;
  actorUserId: string;
  traceId?: string;
}): LeaveRequest {
  const db = getDb();
  const reqObj = db.leaveRequests.find((r) => r.id.toUpperCase() === params.requestId.toUpperCase());
  if (!reqObj) {
    throw new Error(`Leave request ${params.requestId} not found.`);
  }
  const actor = db.users.find((u) => u.id === params.actorUserId);
  if (!actor) throw new Error('User not found.');

  if (reqObj.userId !== actor.id && actor.role !== 'hr_admin') {
    throw new Error('You can only cancel your own leave requests.');
  }
  if (reqObj.status === 'cancelled' || reqObj.status === 'rejected') {
    throw new Error(`Request ${reqObj.id} is already ${reqObj.status}.`);
  }

  const bal = getUserBalance(reqObj.userId);
  const slot = bal.balances[reqObj.leaveType];
  if (reqObj.status === 'pending_manager') {
    slot.pending = Math.max(0, slot.pending - reqObj.businessDays);
  } else if (reqObj.status === 'approved') {
    slot.used = Math.max(0, slot.used - reqObj.businessDays);
  }
  slot.available = Math.max(0, slot.allocated - slot.used - slot.pending);

  const now = new Date().toISOString();
  reqObj.status = 'cancelled';
  reqObj.updatedAt = now;
  reqObj.timeline.push({ status: 'Cancelled', actorName: actor.name, timestamp: now });
  saveDb();

  appendAuditEntry({
    traceId: params.traceId ?? `trc-cancel-${Date.now()}`,
    userId: actor.id,
    userName: actor.name,
    role: actor.role,
    action: 'leave.cancelled',
    category: 'leave',
    status: 'success',
    latencyMs: 18,
    input: { requestId: reqObj.id },
    output: { status: 'cancelled', restoredDays: reqObj.businessDays },
  });

  return reqObj;
}

export function decideLeaveRequest(params: {
  requestId: string;
  actorUserId: string;
  decision: 'approved' | 'rejected';
  comment?: string;
}): LeaveRequest {
  const db = getDb();
  const reqObj = db.leaveRequests.find((r) => r.id === params.requestId);
  if (!reqObj) throw new Error(`Leave request ${params.requestId} not found.`);

  const actor = db.users.find((u) => u.id === params.actorUserId);
  if (!actor) throw new Error('Approver not found.');

  if (actor.role === 'employee') {
    throw new Error('Employees cannot approve leave requests.');
  }
  if (actor.role === 'manager' && reqObj.managerId !== actor.id) {
    throw new Error('Managers can only decide requests for their direct reports.');
  }
  if (reqObj.status !== 'pending_manager') {
    throw new Error(`Request ${reqObj.id} is already ${reqObj.status}.`);
  }

  const bal = getUserBalance(reqObj.userId);
  const slot = bal.balances[reqObj.leaveType];
  slot.pending = Math.max(0, slot.pending - reqObj.businessDays);
  if (params.decision === 'approved') {
    slot.used += reqObj.businessDays;
  }
  slot.available = Math.max(0, slot.allocated - slot.used - slot.pending);

  const now = new Date().toISOString();
  reqObj.status = params.decision;
  reqObj.decidedBy = actor.name;
  reqObj.decidedAt = now;
  reqObj.managerComment = params.comment?.trim() || undefined;
  reqObj.updatedAt = now;
  reqObj.timeline.push({
    status: params.decision === 'approved' ? 'Approved' : 'Rejected',
    actorName: actor.name,
    comment: reqObj.managerComment,
    timestamp: now,
  });

  db.notifications.unshift({
    id: `ntf-${Date.now()}`,
    userId: reqObj.userId,
    title: `Leave Request ${reqObj.id} ${params.decision === 'approved' ? 'Approved' : 'Rejected'}`,
    body: `${actor.name} ${params.decision} your ${reqObj.leaveType} leave (${reqObj.startDate} to ${reqObj.endDate}).`,
    type: params.decision === 'approved' ? 'success' : 'warning',
    read: false,
    linkTo: 'leave',
    createdAt: now,
  });

  const employee = db.users.find((u) => u.id === reqObj.userId);
  if (employee) {
    db.mockDispatches.unshift({
      id: `dsp-${Date.now()}`,
      channel: 'slack',
      recipient: `@${employee.name.toLowerCase().replace(/\s+/g, '.')}`,
      subject: `Leave ${reqObj.id} ${params.decision}`,
      preview: reqObj.managerComment || `Your request (${reqObj.startDate} to ${reqObj.endDate}) was ${params.decision}.`,
      timestamp: now,
      mocked: true,
    });
  }

  saveDb();

  appendAuditEntry({
    traceId: `trc-approval-${Date.now()}`,
    userId: actor.id,
    userName: actor.name,
    role: actor.role,
    action: `approval.${params.decision}`,
    category: 'approval',
    status: 'success',
    latencyMs: 21,
    input: { requestId: reqObj.id, decision: params.decision, comment: params.comment ?? '' },
    output: { status: reqObj.status, employee: reqObj.userName },
  });

  return reqObj;
}
