import type { NodeItem, Table, Task } from '../types';
import { todayISO } from './dates';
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

export function selectView(table: Table, view: ViewId, opts: ViewOptions): Task[] {
  const today = opts.today ?? todayISO();
  const byId = taskMap(table);
  let list = table.tasks;

  if (opts.nodeFilter) {
    const ids = opts.includeConnected ? withConnected(opts.nodeFilter, table) : new Set([opts.nodeFilter]);
    list = list.filter((t) => t.nodeIds.some((n) => ids.has(n)));
  }
  const q = opts.search.trim().toLowerCase();
  if (q) {
    list = list.filter((t) => {
      const hay = `t-${t.seq} ${t.title} ${t.body} ${t.notes.map((n) => n.text).join(' ')}`.toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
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
      return list.filter((t) => t.status !== 'done').sort((a, b) => a.seq - b.seq);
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
