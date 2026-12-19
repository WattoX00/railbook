export type Status = 'todo' | 'doing' | 'done';

export interface Note {
  id: string;
  text: string;
  at: number;
}

export type GhKind = 'pr' | 'issue' | 'commit' | 'branch';

export interface GhLink {
  id: string;
  kind: GhKind;
  /** owner/name */
  repo: string;
  /** PR/issue number, commit sha or branch name */
  ref: string;
}

export interface NodeItem {
  id: string;
  name: string;
  /** index into the lane palette */
  color: number;
  /** ids of connected nodes (kept symmetric) */
  links: string[];
  /** position in the Nodes graph (0..640, 0..420); unset = automatic layout */
  x?: number;
  y?: number;
  updatedAt: number;
}

export interface Task {
  id: string;
  /** human id: T-<seq>, unique within a table */
  seq: number;
  title: string;
  body: string;
  status: Status;
  nodeIds: string[];
  /** YYYY-MM-DD, local */
  due: string | null;
  /** ids of tasks that must be done first */
  blockedBy: string[];
  gh: GhLink[];
  notes: Note[];
  createdAt: number;
  updatedAt: number;
  doneAt: number | null;
}

export interface Table {
  id: string;
  name: string;
  /** repos (owner/name) scanned for T-<n> mentions; first one is the default for short links */
  codeRepos: string[];
  nextSeq: number;
  nodes: NodeItem[];
  tasks: Task[];
  /** id -> deletion time, so deletions survive a merge */
  tombstones: Record<string, number>;
  createdAt: number;
  updatedAt: number;
}

export interface Session {
  token: string;
  /** owner/name of the private data repo */
  repo: string;
  branch: string;
  login: string;
}

export const LANE_COLORS = [
  '#5B8CFF',
  '#34D3A3',
  '#F2B84B',
  '#FF7A90',
  '#B48CFF',
  '#4FC6E8',
  '#9BD34A',
  '#FF9D5C',
] as const;
