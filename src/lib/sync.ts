import type { Session, Table } from '../types';
import { GhError, gh } from './github';
import { canon } from './util';

const DIR = 'railbook';
const INDEX = `${DIR}/index.json`;
const tablePath = (id: string) => `${DIR}/tables/${id}.json`;

export interface Remote {
  head: string | null;
  tables: Table[];
  order: string[];
}

export function serializeTable(t: Table): string {
  const sorted = { ...t, tasks: [...t.tasks].sort((a, b) => a.seq - b.seq) };
  return JSON.stringify(sorted, null, 2) + '\n';
}

function b64decode(b64: string): string {
  const bin = atob(b64.replace(/\n/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export async function connect(token: string, repo: string): Promise<Session> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new GhError('Repository must look like owner/name.', 0);
  const [user, info] = await Promise.all([
    gh<{ login: string }>(token, '/user').catch((e) => {
      // Fine-grained tokens cannot always read /user; fall back to the repo owner.
      if (e instanceof GhError && e.status === 403) return { login: repo.split('/')[0] };
      throw e;
    }),
    gh<{ default_branch: string; private: boolean; permissions?: { push?: boolean } }>(token, `/repos/${repo}`).catch((e) => {
      if (e instanceof GhError && e.status === 404) {
        throw new GhError('Repository not found. Check the name and that the token has access to it.', 404);
      }
      throw e;
    }),
  ]);
  if (info.permissions && info.permissions.push === false) {
    throw new GhError('The token can read this repo but not write. Give it "Contents: Read and write".', 403);
  }
  return { token, repo, branch: info.default_branch, login: user.login };
}

export async function getHead(s: Session): Promise<string | null> {
  try {
    const ref = await gh<{ object: { sha: string } }>(s.token, `/repos/${s.repo}/git/ref/heads/${encodeURIComponent(s.branch)}`);
    return ref.object.sha;
  } catch (e) {
    if (e instanceof GhError && (e.status === 404 || e.status === 409)) return null;
    throw e;
  }
}

export async function fetchRemote(s: Session, head: string | null): Promise<Remote> {
  if (!head) return { head: null, tables: [], order: [] };
  const commit = await gh<{ tree: { sha: string } }>(s.token, `/repos/${s.repo}/git/commits/${head}`);
  const tree = await gh<{ tree: { path: string; type: string; sha: string }[] }>(
    s.token,
    `/repos/${s.repo}/git/trees/${commit.tree.sha}?recursive=1`,
  );
  const files = tree.tree.filter((f) => f.type === 'blob' && f.path.startsWith(`${DIR}/`));
  const read = async (sha: string) => {
    const blob = await gh<{ content: string }>(s.token, `/repos/${s.repo}/git/blobs/${sha}`);
    return b64decode(blob.content);
  };
  const indexFile = files.find((f) => f.path === INDEX);
  const tableFiles = files.filter((f) => /^railbook\/tables\/[\w-]+\.json$/.test(f.path));
  const [indexText, ...texts] = await Promise.all([indexFile ? read(indexFile.sha) : Promise.resolve('{}'), ...tableFiles.map((f) => read(f.sha))]);
  const tables: Table[] = [];
  for (const text of texts) {
    try {
      tables.push(normalizeTable(JSON.parse(text)));
    } catch {
      /* skip unreadable file rather than failing the whole load */
    }
  }
  let order: string[] = [];
  try {
    order = (JSON.parse(indexText) as { order?: string[] }).order ?? [];
  } catch {
    /* ignore */
  }
  return { head, tables, order };
}

/** Fills in anything an older or hand-edited file might lack. */
export function normalizeTable(raw: Partial<Table> & { id: string }): Table {
  const now = Date.now();
  return {
    id: raw.id,
    name: raw.name ?? 'Untitled',
    codeRepos: raw.codeRepos ?? [],
    nextSeq: raw.nextSeq ?? Math.max(0, ...(raw.tasks ?? []).map((t) => t.seq)) + 1,
    nodes: (raw.nodes ?? []).map((n) => ({ ...n, links: n.links ?? [] })),
    tasks: (raw.tasks ?? []).map((t) => ({
      ...t,
      body: t.body ?? '',
      nodeIds: t.nodeIds ?? [],
      blockedBy: t.blockedBy ?? [],
      gh: t.gh ?? [],
      notes: t.notes ?? [],
      due: t.due ?? null,
      doneAt: t.doneAt ?? null,
    })),
    tombstones: raw.tombstones ?? {},
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
  };
}

export interface CommitPlan {
  changed: Table[];
  deletedIds: string[];
  order: string[];
  message: string;
}

export async function commit(s: Session, head: string | null, plan: CommitPlan): Promise<string> {
  const files: Record<string, string> = { [INDEX]: JSON.stringify({ version: 1, order: plan.order }, null, 2) + '\n' };
  for (const t of plan.changed) files[tablePath(t.id)] = serializeTable(t);

  if (!head) {
    // Empty repository: the Git Data API refuses to work, so seed it through the Contents API.
    let last = '';
    for (const [path, content] of Object.entries(files)) {
      const res = await gh<{ commit: { sha: string } }>(s.token, `/repos/${s.repo}/contents/${path}`, {
        method: 'PUT',
        body: JSON.stringify({ message: plan.message, content: btoa(unescape(encodeURIComponent(content))), branch: s.branch }),
      });
      last = res.commit.sha;
    }
    return last;
  }

  const base = await gh<{ tree: { sha: string } }>(s.token, `/repos/${s.repo}/git/commits/${head}`);
  const entries: { path: string; mode: string; type: string; sha: string | null }[] = [];
  for (const [path, content] of Object.entries(files)) {
    const blob = await gh<{ sha: string }>(s.token, `/repos/${s.repo}/git/blobs`, {
      method: 'POST',
      body: JSON.stringify({ content, encoding: 'utf-8' }),
    });
    entries.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  for (const id of plan.deletedIds) entries.push({ path: tablePath(id), mode: '100644', type: 'blob', sha: null });

  const tree = await gh<{ sha: string }>(s.token, `/repos/${s.repo}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({ base_tree: base.tree.sha, tree: entries }),
  });
  const created = await gh<{ sha: string }>(s.token, `/repos/${s.repo}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({ message: plan.message, tree: tree.sha, parents: [head] }),
  });
  await gh(s.token, `/repos/${s.repo}/git/refs/heads/${encodeURIComponent(s.branch)}`, {
    method: 'PATCH',
    body: JSON.stringify({ sha: created.sha, force: false }),
  });
  return created.sha;
}

/** "Update Project: +2 tasks, 1 done, 3 edited" */
export function commitMessage(changes: { name: string; prev: Table | null; next: Table }[], deleted: string[]): string {
  const parts: string[] = [];
  for (const { name, prev, next } of changes) {
    if (!prev) {
      parts.push(`Add ${name} (${next.tasks.length} tasks)`);
      continue;
    }
    const prevById = new Map(prev.tasks.map((t) => [t.id, t]));
    let added = 0;
    let done = 0;
    let edited = 0;
    for (const t of next.tasks) {
      const p = prevById.get(t.id);
      if (!p) added++;
      else if (canon(p) !== canon(t)) {
        if (p.status !== 'done' && t.status === 'done') done++;
        else edited++;
      }
    }
    const removed = prev.tasks.filter((t) => !next.tasks.some((n) => n.id === t.id)).length;
    const bits = [added && `+${added} task${added > 1 ? 's' : ''}`, done && `${done} done`, edited && `${edited} edited`, removed && `-${removed} removed`].filter(Boolean);
    parts.push(`${name}: ${bits.join(', ') || 'update'}`);
  }
  for (const n of deleted) parts.push(`Delete ${n}`);
  const head = parts.length === 1 ? parts[0] : `Update ${parts.length} tables`;
  return `railbook: ${head}${parts.length > 1 ? '\n\n' + parts.join('\n') : ''}`;
}
