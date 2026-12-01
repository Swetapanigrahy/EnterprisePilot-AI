import { useEffect, useMemo, useState } from 'react';
import { Building2, Mail, Search, Users } from 'lucide-react';
import {
  ROLE_LABELS,
  type LeaveRequest,
  type UserPublic,
} from '../shared/types.js';
import { apiFetch, cn } from '../lib/api.js';
import { useToast } from './ToastContext.js';

interface DirectoryViewProps {
  currentUser: UserPublic;
}

export function DirectoryView({ currentUser }: DirectoryViewProps) {
  const { pushToast } = useToast();
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [teamLeaves, setTeamLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiFetch<{ users: UserPublic[] }>('/api/users'),
      apiFetch<{ events: LeaveRequest[] }>('/api/leave/team-calendar'),
    ])
      .then(([userRes, calRes]) => {
        setUsers(userRes.users);
        setTeamLeaves(calRes.events);
      })
      .catch((err) => {
        pushToast({
          title: 'Failed to load directory',
          description: err instanceof Error ? err.message : 'Error',
          variant: 'error',
        });
      })
      .finally(() => setLoading(false));
  }, [currentUser.id]);

  const departments = useMemo(
    () => Array.from(new Set(users.map((u) => u.department))).sort(),
    [users],
  );

  const userById = useMemo(() => {
    const map = new Map<string, UserPublic>();
    users.forEach((u) => map.set(u.id, u));
    return map;
  }, [users]);

  const upcomingLeaveByUser = useMemo(() => {
    const map = new Map<string, LeaveRequest>();
    teamLeaves.forEach((ev) => {
      if (!map.has(ev.userId)) {
        map.set(ev.userId, ev);
      }
    });
    return map;
  }, [teamLeaves]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (departmentFilter !== 'all' && u.department !== departmentFilter) return false;
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        u.name.toLowerCase().includes(q) ||
        u.title.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [users, departmentFilter, query]);

  const groupedByDept = useMemo(() => {
    const groups = new Map<string, UserPublic[]>();
    for (const u of filteredUsers) {
      const list = groups.get(u.department) ?? [];
      list.push(u);
      groups.set(u.department, list);
    }
    return Array.from(groups.entries());
  }, [filteredUsers]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Team Directory & Org Chart</h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Active reporting hierarchy across Engineering, Product, and People Operations
          </p>
        </div>
        <div className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
          {users.length} active employees · {departments.length} departments
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, role title, or email…"
            className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {['all', ...departments].map((dept) => (
            <button
              key={dept}
              type="button"
              onClick={() => setDepartmentFilter(dept)}
              className={cn(
                'h-9 rounded-lg border px-3 text-xs font-medium transition-colors',
                departmentFilter === dept
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-subtle)] text-[var(--accent-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              )}
            >
              {dept === 'all' ? 'All Departments' : dept}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-36 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      ) : groupedByDept.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center">
          <Users className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <p className="mt-2 text-sm font-medium">No employees match your filters</p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByDept.map(([dept, members]) => (
            <section key={dept} className="space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-[var(--accent-primary)]" />
                  <h2 className="text-sm font-semibold">{dept}</h2>
                </div>
                <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                  {members.length} members
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {members.map((member) => {
                  const manager = member.managerId ? userById.get(member.managerId) : null;
                  const upcomingLeave = upcomingLeaveByUser.get(member.id);
                  const isYou = member.id === currentUser.id;
                  return (
                    <div
                      key={member.id}
                      className={cn(
                        'rounded-xl border bg-[var(--bg-surface)] p-4',
                        isYou
                          ? 'border-[var(--accent-primary)]'
                          : 'border-[var(--border-hairline)]',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {member.name}{' '}
                            {isYou && (
                              <span className="text-xs font-normal text-[var(--accent-primary)]">
                                (You)
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                            {member.title}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                          {ROLE_LABELS[member.role]}
                        </span>
                      </div>

                      <div className="mt-3 space-y-1.5 border-t border-[var(--border-hairline)] pt-3 text-xs">
                        <div className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                          <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                          <span className="truncate font-mono text-[11px]">{member.email}</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {manager ? `Reports to ${manager.name}` : 'Executive Leadership'}
                        </p>
                        {upcomingLeave && (
                          <p className="font-mono text-[11px] text-amber-600 dark:text-amber-400 tabular-nums">
                            Scheduled Leave: {upcomingLeave.startDate} → {upcomingLeave.endDate} (
                            {upcomingLeave.status === 'approved' ? 'Approved' : 'Pending'})
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
