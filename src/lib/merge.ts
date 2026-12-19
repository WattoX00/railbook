import type { NodeItem, Table, Task } from '../types';
import { canon } from './util';

type Entity = { id: string; updatedAt: number };

function mergeEntities<T extends Entity>(local: T[], remote: T[], tombs: Record<string, number>): T[] {
  const map = new Map<string, T>();
  for (const e of remote) map.set(e.id, e);
  for (const e of local) {
    const other = map.get(e.id);
    // ties go to local: it is the copy the person just touched
    if (!other || e.updatedAt >= other.updatedAt) map.set(e.id, e);
  }
  return [...map.values()].filter((e) => !((tombs[e.id] ?? -1) >= e.updatedAt));
}

/** Entity-level merge of two versions of the same table. */
export function mergeTable(local: Table, remote: Table): Table {
  const tombstones: Record<string, number> = { ...remote.tombstones };
  for (const [id, ts] of Object.entries(local.tombstones)) tombstones[id] = Math.max(tombstones[id] ?? 0, ts);

  const newer = local.updatedAt >= remote.updatedAt ? local : remote;
  let tasks = mergeEntities<Task>(local.tasks, remote.tasks, tombstones);
  const nodes = mergeEntities<NodeItem>(local.nodes, remote.nodes, tombstones);

  // Two devices may have handed out the same T-number. Renumber the later one.
  let nextSeq = Math.max(local.nextSeq, remote.nextSeq, ...tasks.map((t) => t.seq + 1));
  const seen = new Map<number, Task>();
  tasks = [...tasks]
    .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
    .map((t) => {
      if (!seen.has(t.seq)) {
        seen.set(t.seq, t);
        return t;
      }
      return { ...t, seq: nextSeq++ };
    });

  // Drop references to things that no longer exist.
  const taskIds = new Set(tasks.map((t) => t.id));
  const nodeIds = new Set(nodes.map((n) => n.id));
  tasks = tasks.map((t) => {
    const blockedBy = t.blockedBy.filter((id) => taskIds.has(id));
    const nIds = t.nodeIds.filter((id) => nodeIds.has(id));
    return blockedBy.length === t.blockedBy.length && nIds.length === t.nodeIds.length ? t : { ...t, blockedBy, nodeIds: nIds };
  });
  const cleanNodes = nodes.map((n) => {
    const links = n.links.filter((id) => nodeIds.has(id));
    return links.length === n.links.length ? n : { ...n, links };
  });

  return {
    ...newer,
    nextSeq,
    tasks: tasks.sort((a, b) => a.seq - b.seq),
    nodes: cleanNodes,
    tombstones,
    createdAt: Math.min(local.createdAt, remote.createdAt),
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
  };
}

export interface MergeInput {
  local: Table[];
  remote: Table[];
  /** table JSON as of the last successful sync, by id */
  saved: Record<string, string>;
}

/**
 * Merges whole workspaces. A table deleted locally is only dropped if the remote copy has not
 * changed since the last sync; otherwise the remote copy wins, so nothing gets lost silently.
 */
export function mergeWorkspace({ local, remote, saved }: MergeInput): Table[] {
  const localById = new Map(local.map((t) => [t.id, t]));
  const remoteById = new Map(remote.map((t) => [t.id, t]));
  const out: Table[] = [];
  const ids = new Set([...localById.keys(), ...remoteById.keys()]);
  for (const id of ids) {
    const l = localById.get(id);
    const r = remoteById.get(id);
    if (l && r) out.push(mergeTable(l, r));
    else if (l) out.push(l);
    else if (r) {
      const wasSynced = id in saved;
      if (!wasSynced || canon(r) !== saved[id]) out.push(r);
      // else: deleted here and untouched there -> stays deleted
    }
  }
  return out;
}
