import { LANE_COLORS, type NodeItem, type Status, type Table, type Task } from '../types';
import { MAX_REPEAT, parseBulk, parseCapture } from './capture';
import { dueAt, type Cadence } from './dates';
import { uid } from './util';

/** Upper bound for one action, so a typo like *9999 cannot flood the table. */
export const MAX_CREATE = 500;

export interface Draft {
  title: string;
  body: string;
  status: Status;
  nodeIds: string[];
  due: string | null;
  /** existing task ids this one waits for */
  blockedBy: string[];
  /** also wait for the task created right before (or `after` for the first one) */
  chain: boolean;
}

/** Unticks every checklist item, so a copy starts fresh. */
export function resetChecklist(md: string): string {
  return md.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[[xX]\]/gm, '$1[ ]');
}

/** "Review (3/30)" or "Review (3)" -> "Review", so repeating a copy does not stack numbers. */
export function stripNumber(title: string): string {
  const base = title.replace(/\s*\(\d+(?:\/\d+)?\)\s*$/, '').trim();
  return base || title;
}

/** "Day {n}" -> "Day 3". Without {n}: "Title (3/30)", or "Title (3)" when there is no total. */
export function repeatTitle(title: string, n: number, total: number | null): string {
  if (/\{n\}/i.test(title) || /\{total\}/i.test(title)) {
    return title.replace(/\{n\}/gi, String(n)).replace(/\{total\}/gi, String(total ?? n));
  }
  return total && total > 1 ? `${title} (${n}/${total})` : `${title} (${n})`;
}

export function lastTask(table: Table): Task | null {
  let best: Task | null = null;
  for (const t of table.tasks) if (!best || t.seq > best.seq) best = t;
  return best;
}

/** Adds drafts as new tasks with fresh ids and the next T-numbers. Pure: returns a new table. */
export function appendTasks(table: Table, drafts: Draft[], after: string | null, now = Date.now()): { table: Table; created: Task[] } {
  const created: Task[] = [];
  let seq = table.nextSeq;
  let prev = after;
  for (const d of drafts.slice(0, MAX_CREATE)) {
    const blockedBy = [...new Set([...d.blockedBy, ...(d.chain && prev ? [prev] : [])])];
    const task: Task = {
      id: uid(),
      seq: seq++,
      title: d.title,
      body: d.body,
      status: d.status,
      nodeIds: d.nodeIds,
      due: d.due,
      blockedBy,
      gh: [],
      notes: [],
      createdAt: now,
      updatedAt: now,
      doneAt: d.status === 'done' ? now : null,
    };
    created.push(task);
    prev = task.id;
  }
  if (!created.length) return { table, created };
  return { table: { ...table, tasks: [...table.tasks, ...created], nextSeq: seq, updatedAt: now }, created };
}

export interface CaptureDefaults {
  nodeId?: string | null;
  due?: string | null;
}

/** Finds nodes by name (case-insensitive) and creates the missing ones. */
function resolveNodes(nodes: NodeItem[], names: string[], now: number): { nodes: NodeItem[]; ids: string[] } {
  const list = [...nodes];
  const ids: string[] = [];
  for (const name of names) {
    let node = list.find((n) => n.name.toLowerCase() === name.toLowerCase());
    if (!node) {
      node = { id: uid(), name, color: list.length % LANE_COLORS.length, links: [], updatedAt: now };
      list.push(node);
    }
    if (!ids.includes(node.id)) ids.push(node.id);
  }
  return { nodes: list, ids };
}

/** One line of capture syntax (plus an optional Markdown body) into one or more tasks. */
export function applyCapture(
  table: Table,
  input: string,
  defaults: CaptureDefaults = {},
  body = '',
  now = Date.now(),
): { table: Table; created: Task[] } | null {
  const p = parseCapture(input);
  if (!p.title) return null;
  const { nodes, ids } = resolveNodes(table.nodes, p.nodes, now);
  const nodeIds = defaults.nodeId && !ids.includes(defaults.nodeId) ? [defaults.nodeId, ...ids] : ids;
  const blockedBy = p.blockedBy.map((n) => table.tasks.find((t) => t.seq === n)?.id).filter((x): x is string => !!x);
  const start = p.due ?? defaults.due ?? null;
  const total = Math.min(p.repeat, MAX_REPEAT);
  const drafts: Draft[] = [];
  for (let i = 0; i < total; i++) {
    drafts.push({
      title: total > 1 ? repeatTitle(p.title, i + 1, total) : p.title,
      body,
      status: p.doing && i === 0 ? 'doing' : 'todo',
      nodeIds,
      due: dueAt(start, p.cadence, i),
      // copies are independent unless ^^ is used: then each waits for the one before it
      blockedBy: i === 0 ? blockedBy : [],
      chain: p.afterPrev,
    });
  }
  // "the task right before": the newest task in the table, which in a bulk run is the previous line
  const prev = lastTask(table)?.id ?? null;
  const withNodes = { ...table, nodes };
  const res = appendTasks(withNodes, drafts, prev, now);
  return res;
}

/** Many lines at once. Each line sees the tasks created by the lines above it. */
export function applyBulk(table: Table, text: string, defaults: CaptureDefaults = {}, now = Date.now()): { table: Table; created: Task[] } {
  let cur = table;
  const created: Task[] = [];
  for (const { line, body } of parseBulk(text)) {
    if (created.length >= MAX_CREATE) break;
    const r = applyCapture(cur, line, defaults, body, now);
    if (!r) continue;
    cur = r.table;
    created.push(...r.created);
  }
  return { table: cur, created };
}

export interface RepeatOptions {
  /** number of copies to add */
  count: number;
  cadence: Cadence;
  /** due date of the first copy (null = no due date) */
  start: string | null;
  /** add " (2)", " (3)" ... to the titles */
  numbered: boolean;
  /** each copy waits for the one before it, and the first one waits for the source task */
  lock: boolean;
}

/** Copies a task (title, description with fresh checklists, nodes) `count` times. */
export function repeatTask(table: Table, sourceId: string, o: RepeatOptions, now = Date.now()): { table: Table; created: Task[] } | null {
  const src = table.tasks.find((t) => t.id === sourceId);
  if (!src) return null;
  const count = Math.max(1, Math.min(MAX_REPEAT, Math.floor(o.count)));
  const body = resetChecklist(src.body);
  const drafts: Draft[] = [];
  for (let i = 0; i < count; i++) {
    drafts.push({
      title: o.numbered || /\{n\}/i.test(src.title) ? repeatTitle(stripNumber(src.title), i + 2, null) : src.title,
      body,
      status: 'todo',
      nodeIds: [...src.nodeIds],
      due: dueAt(o.start, o.cadence, i),
      blockedBy: [],
      chain: o.lock,
    });
  }
  return appendTasks(table, drafts, src.id, now);
}
