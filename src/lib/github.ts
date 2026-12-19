import type { GhKind, GhLink } from '../types';
import { slug, uid } from './util';

const API = 'https://api.github.com';

export class GhError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function gh<T = unknown>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path.startsWith('http') ? path : API + path, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        Authorization: `Bearer ${token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new GhError('Cannot reach GitHub. Check your connection.', 0);
  }
  if (!res.ok) {
    let detail = '';
    try {
      detail = ((await res.json()) as { message?: string }).message ?? '';
    } catch {
      /* ignore */
    }
    if (res.status === 401) throw new GhError('GitHub rejected the token. It may be expired or revoked.', 401);
    if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') {
      throw new GhError('GitHub rate limit reached. Try again in a few minutes.', 403);
    }
    throw new GhError(detail || `GitHub returned ${res.status}`, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// ---------- link parsing ----------

const REPO = '[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+';

/**
 * Accepts: full github.com URLs (pull, issues, commit, tree), owner/repo#12,
 * #12 or 12, a commit sha (7-40 hex), or branch:name. Short forms use `defaultRepo`.
 */
export function parseGhInput(raw: string, defaultRepo: string | undefined): Omit<GhLink, 'id'> | null {
  const input = raw.trim();
  if (!input) return null;

  let m = new RegExp(`^https?://(?:www\\.)?github\\.com/(${REPO})/(pull|issues)/(\\d+)`).exec(input);
  if (m) return { kind: m[2] === 'pull' ? 'pr' : 'issue', repo: m[1], ref: m[3] };

  m = new RegExp(`^https?://(?:www\\.)?github\\.com/(${REPO})/commit/([0-9a-f]{7,40})`, 'i').exec(input);
  if (m) return { kind: 'commit', repo: m[1], ref: m[2].toLowerCase() };

  m = new RegExp(`^https?://(?:www\\.)?github\\.com/(${REPO})/tree/(.+?)(?:[?#].*)?$`).exec(input);
  if (m) return { kind: 'branch', repo: m[1], ref: decodeURIComponent(m[2]).replace(/\/+$/, '') };

  m = new RegExp(`^(${REPO})#(\\d+)$`).exec(input);
  if (m) return { kind: 'issue', repo: m[1], ref: m[2] }; // resolved to pr/issue on first fetch

  if (!defaultRepo) return null;

  m = /^#?(\d+)$/.exec(input);
  if (m) return { kind: 'issue', repo: defaultRepo, ref: m[1] };

  m = /^[0-9a-f]{7,40}$/i.exec(input);
  if (m) return { kind: 'commit', repo: defaultRepo, ref: input.toLowerCase() };

  m = /^branch:(.+)$/.exec(input);
  if (m) return { kind: 'branch', repo: defaultRepo, ref: m[1].trim() };

  return null;
}

export function newLink(p: Omit<GhLink, 'id'>): GhLink {
  return { id: uid(), ...p };
}

export function linkUrl(l: GhLink): string {
  const base = `https://github.com/${l.repo}`;
  switch (l.kind) {
    case 'pr':
      return `${base}/pull/${l.ref}`;
    case 'issue':
      return `${base}/issues/${l.ref}`;
    case 'commit':
      return `${base}/commit/${l.ref}`;
    case 'branch':
      return `${base}/tree/${l.ref.split('/').map(encodeURIComponent).join('/')}`;
  }
}

export function linkLabel(l: GhLink): string {
  switch (l.kind) {
    case 'pr':
      return `${l.repo.split('/')[1]}#${l.ref}`;
    case 'issue':
      return `${l.repo.split('/')[1]}#${l.ref}`;
    case 'commit':
      return `${l.repo.split('/')[1]}@${l.ref.slice(0, 7)}`;
    case 'branch':
      return `${l.repo.split('/')[1]}:${l.ref}`;
  }
}

export function sameLink(a: Pick<GhLink, 'kind' | 'repo' | 'ref'>, b: Pick<GhLink, 'kind' | 'repo' | 'ref'>): boolean {
  const norm = (k: GhKind) => (k === 'pr' ? 'issue' : k);
  return (
    norm(a.kind) === norm(b.kind) &&
    a.repo.toLowerCase() === b.repo.toLowerCase() &&
    (a.kind === 'commit' || b.kind === 'commit'
      ? a.ref.startsWith(b.ref.slice(0, 7)) || b.ref.startsWith(a.ref.slice(0, 7))
      : a.ref === b.ref)
  );
}

export const branchNameFor = (seq: number, title: string) => `t-${seq}-${slug(title, 36)}`;
export const commitPrefixFor = (seq: number) => `T-${seq}: `;

// ---------- live status ----------

export type LinkState = 'open' | 'draft' | 'merged' | 'closed' | 'ok' | 'missing' | 'error';
export type CiState = 'success' | 'failure' | 'pending' | 'none';

export interface LinkStatus {
  state: LinkState;
  title: string;
  detail: string;
  ci: CiState;
  /** present when a PR/issue turned out to be the other kind */
  kind?: GhKind;
  fetchedAt: number;
}

interface CheckRuns {
  check_runs: { status: string; conclusion: string | null }[];
}
interface CombinedStatus {
  state: string;
  total_count: number;
}

async function ciFor(token: string, repo: string, sha: string): Promise<CiState> {
  try {
    const [runs, combined] = await Promise.all([
      gh<CheckRuns>(token, `/repos/${repo}/commits/${sha}/check-runs?per_page=50`).catch(() => null),
      gh<CombinedStatus>(token, `/repos/${repo}/commits/${sha}/status`).catch(() => null),
    ]);
    const states: CiState[] = [];
    if (runs && runs.check_runs.length) {
      const bad = ['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure'];
      if (runs.check_runs.some((r) => r.conclusion && bad.includes(r.conclusion))) states.push('failure');
      else if (runs.check_runs.some((r) => r.status !== 'completed')) states.push('pending');
      else states.push('success');
    }
    if (combined && combined.total_count > 0) {
      states.push(combined.state === 'success' ? 'success' : combined.state === 'pending' ? 'pending' : 'failure');
    }
    if (states.includes('failure')) return 'failure';
    if (states.includes('pending')) return 'pending';
    if (states.includes('success')) return 'success';
    return 'none';
  } catch {
    return 'none';
  }
}

interface PullResp {
  title: string;
  state: 'open' | 'closed';
  merged: boolean;
  draft: boolean;
  user: { login: string };
  head: { sha: string; ref: string };
  changed_files?: number;
  additions?: number;
  deletions?: number;
  comments?: number;
}
interface IssueResp {
  title: string;
  state: 'open' | 'closed';
  user: { login: string };
  pull_request?: unknown;
  comments: number;
}
interface CommitResp {
  sha: string;
  commit: { message: string; author: { name: string; date: string } };
}
interface BranchResp {
  commit: { sha: string; commit: { message: string } };
}
interface RepoResp {
  default_branch: string;
}
interface CompareResp {
  ahead_by: number;
  behind_by: number;
}

export async function fetchStatus(token: string, link: GhLink): Promise<LinkStatus> {
  const now = Date.now();
  try {
    if (link.kind === 'pr' || link.kind === 'issue') {
      // Issues API answers for both and tells us which one it is.
      const issue = await gh<IssueResp>(token, `/repos/${link.repo}/issues/${link.ref}`);
      if (issue.pull_request) {
        const pr = await gh<PullResp>(token, `/repos/${link.repo}/pulls/${link.ref}`);
        const ci = await ciFor(token, link.repo, pr.head.sha);
        const state: LinkState = pr.merged ? 'merged' : pr.state === 'closed' ? 'closed' : pr.draft ? 'draft' : 'open';
        const bits = [`by ${pr.user.login}`];
        if (pr.changed_files !== undefined) bits.push(`${pr.changed_files} files +${pr.additions} -${pr.deletions}`);
        return { state, title: pr.title, detail: bits.join(' · '), ci, kind: 'pr', fetchedAt: now };
      }
      return {
        state: issue.state === 'open' ? 'open' : 'closed',
        title: issue.title,
        detail: `by ${issue.user.login}${issue.comments ? ` · ${issue.comments} comments` : ''}`,
        ci: 'none',
        kind: 'issue',
        fetchedAt: now,
      };
    }
    if (link.kind === 'commit') {
      const c = await gh<CommitResp>(token, `/repos/${link.repo}/commits/${link.ref}`);
      const ci = await ciFor(token, link.repo, c.sha);
      return {
        state: 'ok',
        title: c.commit.message.split('\n')[0],
        detail: `${c.commit.author.name} · ${new Date(c.commit.author.date).toLocaleDateString()}`,
        ci,
        fetchedAt: now,
      };
    }
    // branch
    const enc = link.ref.split('/').map(encodeURIComponent).join('/');
    const b = await gh<BranchResp>(token, `/repos/${link.repo}/branches/${enc}`);
    const repo = await gh<RepoResp>(token, `/repos/${link.repo}`);
    const owner = link.repo.split('/')[0];
    const [cmp, prs, ci] = await Promise.all([
      repo.default_branch === link.ref
        ? Promise.resolve(null)
        : gh<CompareResp>(token, `/repos/${link.repo}/compare/${encodeURIComponent(repo.default_branch)}...${enc}`).catch(() => null),
      gh<{ number: number; state: string; merged_at: string | null }[]>(
        token,
        `/repos/${link.repo}/pulls?head=${encodeURIComponent(`${owner}:${link.ref}`)}&state=all&per_page=1`,
      ).catch(() => []),
      ciFor(token, link.repo, b.commit.sha),
    ]);
    const bits: string[] = [];
    if (cmp) bits.push(cmp.ahead_by ? `${cmp.ahead_by} ahead of ${repo.default_branch}` : `level with ${repo.default_branch}`);
    if (prs[0]) bits.push(`PR #${prs[0].number} ${prs[0].merged_at ? 'merged' : prs[0].state}`);
    return {
      state: prs[0]?.merged_at ? 'merged' : 'ok',
      title: b.commit.commit.message.split('\n')[0],
      detail: bits.join(' · ') || 'branch exists',
      ci,
      fetchedAt: now,
    };
  } catch (e) {
    if (e instanceof GhError && e.status === 404) {
      return { state: 'missing', title: 'Not found', detail: 'The token cannot see it, or it was deleted.', ci: 'none', fetchedAt: now };
    }
    return { state: 'error', title: 'Could not load', detail: e instanceof Error ? e.message : 'Unknown error', ci: 'none', fetchedAt: now };
  }
}

// ---------- scanning repos for T-<n> ----------

export interface Suggestion {
  seq: number;
  link: Omit<GhLink, 'id'>;
  title: string;
}

const MENTION = /\bT-?(\d{1,5})\b/gi;

export function findSeqs(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(MENTION)) out.add(Number(m[1]));
  return [...out];
}

interface PullListItem {
  number: number;
  title: string;
  body: string | null;
  head: { ref: string };
}
interface BranchListItem {
  name: string;
}
interface CommitListItem {
  sha: string;
  commit: { message: string };
}

/** Looks at recent PRs, branches and commits for mentions like T-42 / t-42-fix-login. */
export async function scanRepo(token: string, repo: string): Promise<Suggestion[]> {
  const [prs, branches, commits] = await Promise.all([
    gh<PullListItem[]>(token, `/repos/${repo}/pulls?state=all&sort=updated&direction=desc&per_page=50`).catch(() => []),
    gh<BranchListItem[]>(token, `/repos/${repo}/branches?per_page=100`).catch(() => []),
    gh<CommitListItem[]>(token, `/repos/${repo}/commits?per_page=50`).catch(() => []),
  ]);
  const out: Suggestion[] = [];
  for (const p of prs) {
    for (const seq of findSeqs(`${p.title} ${p.head.ref} ${(p.body ?? '').slice(0, 2000)}`)) {
      out.push({ seq, link: { kind: 'pr', repo, ref: String(p.number) }, title: p.title });
    }
  }
  for (const b of branches) {
    for (const seq of findSeqs(b.name)) {
      out.push({ seq, link: { kind: 'branch', repo, ref: b.name }, title: b.name });
    }
  }
  for (const c of commits) {
    for (const seq of findSeqs(c.commit.message.split('\n')[0])) {
      out.push({ seq, link: { kind: 'commit', repo, ref: c.sha }, title: c.commit.message.split('\n')[0] });
    }
  }
  return out;
}
