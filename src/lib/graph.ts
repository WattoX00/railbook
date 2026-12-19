import type { NodeItem, Table, Task } from '../types';
import { addDays, todayISO } from './dates';
import { checklistCounts } from './md';

export type ViewId = 'today' | 'upcoming' | 'backlog' | 'blocked' | 'all' | 'done' | 'nodes';

export function taskMap(table: Table): Map<string, Task> {
  return new Map(table.tasks.map((t) => [t.id, t]));
}

/** Open blockers of a task (blockers that exist and are not done). */
export function openBlockers(task: Task, byId: Map<string, Task>): Task[] {
  return task.blockedBy.map((id) => byId.get(id)).filter((t): t is Task => !!t && t.status !== 'done');
}

export function isBlocked(task: Task, byId: Map<string, Task>): boolean {
  return task.status !== 'done' && openBlockers(task, byId).length > 0;
}

/** Tasks that list `task` as a blocker. */
export function blocking(task: Task, table: Table): Task[] {
  return table.tasks.filter((t) => t.blockedBy.includes(task.id));
}

/** True if making `blockerId` a blocker of `taskId` would create a cycle. */
export function wouldCycle(tasks: Task[], taskId: string, blockerId: string): boolean {
  if (taskId === blockerId) return true;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const seen = new Set<string>();
  const stack = [blockerId];
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === taskId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const b of byId.get(cur)?.blockedBy ?? []) stack.push(b);
  }
  return false;
}

export function taskProgress(task: Task): { done: number; total: number; ratio: number } {
  const c = checklistCounts(task.body);
  if (c.total > 0) {
    const done = task.status === 'done' ? c.total : c.done;
    return { done, total: c.total, ratio: done / c.total };
  }
  return { done: task.status === 'done' ? 1 : 0, total: 1, ratio: task.status === 'done' ? 1 : task.status === 'doing' ? 0.5 : 0 };
}

export function nodeProgress(node: NodeItem, table: Table): { done: number; total: number; ratio: number } {
  const own = table.tasks.filter((t) => t.nodeIds.includes(node.id));
  const done = own.filter((t) => t.status === 'done').length;
  return { done, total: own.length, ratio: own.length ? done / own.length : 0 };
}

export function tableProgress(table: Table): { done: number; total: number; ratio: number } {
  const total = table.tasks.length;
  const done = table.tasks.filter((t) => t.status === 'done').length;
  return { done, total, ratio: total ? done / total : 0 };
}

/** Node ids reachable by a direct link, plus the node itself. */
export function withConnected(nodeId: string, table: Table): Set<string> {
  const node = table.nodes.find((n) => n.id === nodeId);
  return new Set([nodeId, ...(node?.links ?? [])]);
}

export interface ViewOptions {
  nodeFilter: string | null;
  includeConnected: boolean;
  search: string;
  today?: string;
}

const byDueThenSeq = (a: Task, b: Task) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.seq - b.seq;

export type GroupId = 'overdue' | 'today' | 'week' | 'later' | 'none';
export const GROUP_LABEL: Record<GroupId, string> = {
  overdue: 'Overdue',
  today: 'Today',
  week: 'Next 7 days',
  later: 'Later',
  none: 'No due date',
};

export function groupOf(due: string | null, today: string): GroupId {
  if (!due) return 'none';
  if (due < today) return 'overdue';
  if (due === today) return 'today';
  return due <= addDays(today, 7) ? 'week' : 'later';
}

export interface ChainRow {
  task: Task;
  group: GroupId;
  /** this row waits for the row directly above it (draw the rail through) */
  joinUp: boolean;
  /** the row directly below waits for this one */
  joinDown: boolean;
  /** waits for something further up, not the row above: shown slightly indented */
  branch: boolean;
}

/**
 * Orders open tasks by due date, but keeps a task right under the task that blocks it, so a chain
 * (A, then B waits for A, then C waits for B) reads top to bottom. A chain sits where its earliest
 * due date falls. If a task has several open blockers it hangs under the one that sorts last.
 */
export function chainRows(list: Task[], byId: Map<string, Task>, today: string): ChainRow[] {
  const sorted = [...list].sort(byDueThenSeq);
  const rank = new Map(sorted.map((t, i) => [t.id, i]));
  const parentOf = new Map<string, string>();
  for (const t of sorted) {
    let best: Task | null = null;
    for (const b of openBlockers(t, byId)) {
      if (!rank.has(b.id)) continue;
      if (!best || rank.get(b.id)! > rank.get(best.id)!) best = b;
    }
    if (best) parentOf.set(t.id, best.id);
  }
  const kids = new Map<string, Task[]>();
  for (const t of sorted) {
    const p = parentOf.get(t.id);
    if (p) kids.set(p, [...(kids.get(p) ?? []), t]);
  }
  const subMin = new Map<string, string>();
  const minDue = (t: Task): string => {
    const hit = subMin.get(t.id);
    if (hit) return hit;
    let m = t.due ?? '9999-99-99';
    const stack = [...(kids.get(t.id) ?? [])];
    while (stack.length) {
      const k = stack.pop()!;
      if ((k.due ?? '9999-99-99') < m) m = k.due ?? '9999-99-99';
      stack.push(...(kids.get(k.id) ?? []));
    }
    subMin.set(t.id, m);
    return m;
  };
  const roots = sorted
    .filter((t) => !parentOf.has(t.id))
    .sort((a, b) => minDue(a).localeCompare(minDue(b)) || rank.get(a.id)! - rank.get(b.id)!);

  const out: ChainRow[] = [];
  const parentRow: (string | null)[] = [];
  for (const root of roots) {
    const group = groupOf(minDue(root) === '9999-99-99' ? null : minDue(root), today);
    const stack: Task[] = [root];
    while (stack.length) {
      const t = stack.pop()!;
      out.push({ task: t, group, joinUp: false, joinDown: false, branch: false });
      parentRow.push(parentOf.get(t.id) ?? null);
      const ks = kids.get(t.id) ?? [];
      for (let i = ks.length - 1; i >= 0; i--) stack.push(ks[i]);
    }
  }
  for (let i = 0; i < out.length; i++) {
    const p = parentRow[i];
    if (!p) continue;
    if (i > 0 && out[i - 1].task.id === p) {
      out[i].joinUp = true;
      out[i - 1].joinDown = true;
    } else {
      out[i].branch = true;
    }
  }
  return out;
}

/** Search looks at every task in the table, finished or not, whatever view or node filter is active. */
export function searchTable(table: Table, query: string): Task[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const nodeName = new Map(table.nodes.map((n) => [n.id, n.name]));
  return table.tasks
    .filter((t) => {
      const hay = [
        `t-${t.seq}`,
        t.title,
        t.body,
        t.due ?? '',
        t.status,
        ...t.notes.map((n) => n.text),
        ...t.nodeIds.map((id) => nodeName.get(id) ?? ''),
        ...t.gh.map((l) => `${l.repo} ${l.ref}`),
      ]
        .join(' ')
        .toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.seq - b.seq);
}

export function selectView(table: Table, view: ViewId, opts: ViewOptions): Task[] {
  const today = opts.today ?? todayISO();
  if (opts.search.trim()) return searchTable(table, opts.search);
  const byId = taskMap(table);
  let list = table.tasks;

  if (opts.nodeFilter) {
    const ids = opts.includeConnected ? withConnected(opts.nodeFilter, table) : new Set([opts.nodeFilter]);
    list = list.filter((t) => t.nodeIds.some((n) => ids.has(n)));
  }

  switch (view) {
    case 'today':
      return list
        .filter((t) => t.status !== 'done' && (t.status === 'doing' || (t.due !== null && t.due <= today)))
        .sort((a, b) => Number(b.status === 'doing') - Number(a.status === 'doing') || byDueThenSeq(a, b));
    case 'upcoming':
      return list.filter((t) => t.status !== 'done' && t.due !== null && t.due > today).sort(byDueThenSeq);
    case 'backlog':
      return list.filter((t) => t.status === 'todo' && t.due === null).sort((a, b) => a.seq - b.seq);
    case 'blocked':
      return list.filter((t) => isBlocked(t, byId)).sort(byDueThenSeq);
    case 'done':
      return list.filter((t) => t.status === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
    default:
      return chainRows(
        list.filter((t) => t.status !== 'done'),
        byId,
        today,
      ).map((r) => r.task);
  }
}

export function viewCounts(table: Table, today = todayISO()): Record<Exclude<ViewId, 'nodes'>, number> {
  const o = { nodeFilter: null, includeConnected: false, search: '', today };
  return {
    today: selectView(table, 'today', o).length,
    upcoming: selectView(table, 'upcoming', o).length,
    backlog: selectView(table, 'backlog', o).length,
    blocked: selectView(table, 'blocked', o).length,
    all: selectView(table, 'all', o).length,
    done: selectView(table, 'done', o).length,
  };
}
