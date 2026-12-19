import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LANE_COLORS, type GhLink, type NodeItem, type Session, type Status, type Table, type Task } from './types';
import { applyBulk, applyCapture, repeatTask, type RepeatOptions } from './lib/create';
import { todayISO } from './lib/dates';
import { wouldCycle } from './lib/graph';
import { GhError } from './lib/github';
import { mergeWorkspace } from './lib/merge';
import { clearSession, loadData, loadPrefs, loadSession, saveData, savePrefs, saveSession, wipeLocalData, type Data, type Prefs } from './lib/storage';
import { commit, commitMessage, connect as ghConnect, fetchRemote, getHead, normalizeTable } from './lib/sync';
import { canon, uid } from './lib/util';

// ---------- starter content ----------

function starterTable(): Table {
  const now = Date.now();
  const app: NodeItem = { id: uid(), name: 'app', color: 0, links: [], updatedAt: now };
  const infra: NodeItem = { id: uid(), name: 'infra', color: 1, links: [], updatedAt: now };
  app.links = [infra.id];
  infra.links = [app.id];
  const base = { nodeIds: [] as string[], due: null as string | null, blockedBy: [] as string[], gh: [], notes: [], createdAt: now, updatedAt: now, doneAt: null };
  const t1: Task = {
    ...base,
    id: uid(),
    seq: 1,
    title: 'Set up CI for the main branch',
    body: 'Run tests and the build on every push.\n\n- [x] Pick a runner\n- [ ] Cache dependencies\n- [ ] Fail the build on type errors\n\n```yaml\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n```\n',
    status: 'doing',
    nodeIds: [infra.id],
  };
  const t2: Task = {
    ...base,
    id: uid(),
    seq: 2,
    title: 'Ship the login page',
    body: 'Needs CI so we notice regressions.\n\n> Tip: press **?** to see every keyboard shortcut.',
    status: 'todo',
    nodeIds: [app.id],
    due: todayISO(),
    blockedBy: [t1.id],
  };
  const t3: Task = {
    ...base,
    id: uid(),
    seq: 3,
    title: 'Write the README',
    body: '',
    status: 'todo',
    nodeIds: [app.id],
  };
  return {
    id: uid(),
    name: 'First project',
    codeRepos: [],
    nextSeq: 4,
    nodes: [app, infra],
    tasks: [t1, t2, t3],
    tombstones: {},
    createdAt: now,
    updatedAt: now,
  };
}

function initialData(): Data {
  const stored = loadData();
  if (stored && stored.tables) {
    const tables = stored.tables.map((t) => normalizeTable(t));
    return { tables, order: stored.order ?? tables.map((t) => t.id), saved: stored.saved ?? {}, baseCommit: stored.baseCommit ?? null, pristine: !!stored.pristine };
  }
  const t = starterTable();
  return { tables: [t], order: [t.id], saved: {}, baseCommit: null, pristine: true };
}

// ---------- context ----------

export interface SyncState {
  busy: 'saving' | 'pulling' | null;
  error: string | null;
  needsLogin: boolean;
  lastSyncAt: number | null;
  notice: string | null;
}

export interface TaskPatch extends Partial<Omit<Task, 'id' | 'seq' | 'createdAt'>> {}

export type { CaptureDefaults } from './lib/create';
import type { CaptureDefaults } from './lib/create';

interface Store {
  tables: Table[];
  table: Table;
  setActiveTable: (id: string) => void;
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;

  addTable: (name: string) => string;
  renameTable: (name: string) => void;
  setCodeRepos: (repos: string[]) => void;
  deleteTable: (id: string) => void;

  addNode: (name: string) => string;
  updateNode: (id: string, patch: Partial<Pick<NodeItem, 'name' | 'color'>>) => void;
  toggleNodeLink: (a: string, b: string) => void;
  deleteNode: (id: string) => void;
  setNodePositions: (pos: Record<string, { x: number; y: number }>) => void;
  resetNodeLayout: () => void;

  /** one line of capture syntax; may create several tasks (*30). Returns what was created. */
  capture: (input: string, defaults?: CaptureDefaults) => Task[];
  /** many lines at once, indented lines become descriptions */
  bulkAdd: (text: string, defaults?: CaptureDefaults) => Task[];
  repeat: (taskId: string, opts: RepeatOptions) => Task[];
  updateTask: (id: string, patch: TaskPatch) => void;
  setStatus: (id: string, status: Status) => void;
  deleteTask: (id: string) => void;
  toggleBlocker: (taskId: string, blockerId: string) => boolean;
  addNote: (taskId: string, text: string) => void;
  deleteNote: (taskId: string, noteId: string) => void;
  addGhLink: (taskId: string, link: GhLink) => void;
  removeGhLink: (taskId: string, linkId: string) => void;
  resolveGhKind: (taskId: string, linkId: string, kind: GhLink['kind']) => void;

  session: Session | null;
  sync: SyncState;
  dirty: { count: number; tableIds: string[]; deletedIds: string[] };
  signIn: (token: string, repo: string, remember: boolean) => Promise<void>;
  signOut: (wipe: boolean) => void;
  save: () => Promise<boolean>;
  pull: () => Promise<void>;
  clearNotice: () => void;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

function errMsg(e: unknown): string {
  if (e instanceof GhError) return e.message;
  return e instanceof Error ? e.message : 'Something went wrong.';
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data>(initialData);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [session, setSession] = useState<Session | null>(loadSession);
  const [sync, setSync] = useState<SyncState>({ busy: null, error: null, needsLogin: false, lastSyncAt: null, notice: null });
  const dataRef = useRef(data);
  dataRef.current = data;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const busyRef = useRef(false);

  // Local-first: every change lands in localStorage right away (debounced a little).
  useEffect(() => {
    const id = setTimeout(() => {
      if (!saveData(data)) setSync((s) => ({ ...s, error: 'This device has no room left to keep your changes. Save to GitHub now.' }));
    }, 250);
    return () => clearTimeout(id);
  }, [data]);

  // The debounce above must never lose an edit: write immediately when the page is hidden or closed.
  useEffect(() => {
    const flush = () => void saveData(dataRef.current);
    const onVis = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    savePrefs(prefs);
  }, [prefs]);

  const setPrefs = useCallback((p: Partial<Prefs>) => setPrefsState((x) => ({ ...x, ...p })), []);

  const orderedTables = useMemo(() => {
    const byId = new Map(data.tables.map((t) => [t.id, t]));
    const out = data.order.map((id) => byId.get(id)).filter((t): t is Table => !!t);
    for (const t of data.tables) if (!data.order.includes(t.id)) out.push(t);
    return out;
  }, [data.tables, data.order]);

  const table = orderedTables.find((t) => t.id === prefs.activeTable) ?? orderedTables[0];

  // ---------- mutation helpers ----------

  const mutate = useCallback((fn: (tables: Table[]) => Table[], order?: (o: string[]) => string[]) => {
    setData((d) => {
      const tables = fn(d.tables);
      const ord = order ? order(d.order) : d.order;
      return { ...d, tables, order: ord, pristine: false };
    });
  }, []);

  const withTable = useCallback(
    (id: string, fn: (t: Table) => Table) => mutate((ts) => ts.map((t) => (t.id === id ? { ...fn(t), updatedAt: Date.now() } : t))),
    [mutate],
  );

  const tid = table?.id;
  const inTable = useCallback((fn: (t: Table) => Table) => tid && withTable(tid, fn), [tid, withTable]);

  const patchTask = (t: Table, id: string, patch: TaskPatch): Table => ({
    ...t,
    tasks: t.tasks.map((x) => (x.id === id ? { ...x, ...patch, updatedAt: Date.now() } : x)),
  });

  // ---------- tables ----------

  const addTable = useCallback(
    (name: string) => {
      const now = Date.now();
      const t: Table = { id: uid(), name: name.trim() || 'Untitled', codeRepos: [], nextSeq: 1, nodes: [], tasks: [], tombstones: {}, createdAt: now, updatedAt: now };
      mutate(
        (ts) => [...ts, t],
        (o) => [...o, t.id],
      );
      setPrefs({ activeTable: t.id });
      return t.id;
    },
    [mutate, setPrefs],
  );

  const renameTable = useCallback((name: string) => inTable((t) => ({ ...t, name: name.trim() || t.name })), [inTable]);
  const setCodeRepos = useCallback((repos: string[]) => inTable((t) => ({ ...t, codeRepos: repos })), [inTable]);

  const deleteTable = useCallback(
    (id: string) => {
      mutate(
        (ts) => ts.filter((t) => t.id !== id),
        (o) => o.filter((x) => x !== id),
      );
      setPrefsState((p) => (p.activeTable === id ? { ...p, activeTable: null } : p));
    },
    [mutate],
  );

  // ---------- nodes ----------

  const addNode = useCallback(
    (name: string) => {
      const id = uid();
      inTable((t) => ({
        ...t,
        nodes: [...t.nodes, { id, name: name.trim(), color: t.nodes.length % LANE_COLORS.length, links: [], updatedAt: Date.now() }],
      }));
      return id;
    },
    [inTable],
  );

  const updateNode = useCallback(
    (id: string, patch: Partial<Pick<NodeItem, 'name' | 'color'>>) =>
      inTable((t) => ({ ...t, nodes: t.nodes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)) })),
    [inTable],
  );

  const toggleNodeLink = useCallback(
    (a: string, b: string) => {
      if (a === b) return;
      inTable((t) => {
        const linked = t.nodes.find((n) => n.id === a)?.links.includes(b);
        const now = Date.now();
        return {
          ...t,
          nodes: t.nodes.map((n) => {
            if (n.id !== a && n.id !== b) return n;
            const other = n.id === a ? b : a;
            const links = linked ? n.links.filter((x) => x !== other) : [...new Set([...n.links, other])];
            return { ...n, links, updatedAt: now };
          }),
        };
      });
    },
    [inTable],
  );

  const deleteNode = useCallback(
    (id: string) =>
      inTable((t) => {
        const now = Date.now();
        return {
          ...t,
          nodes: t.nodes.filter((n) => n.id !== id).map((n) => (n.links.includes(id) ? { ...n, links: n.links.filter((x) => x !== id), updatedAt: now } : n)),
          tasks: t.tasks.map((x) => (x.nodeIds.includes(id) ? { ...x, nodeIds: x.nodeIds.filter((n) => n !== id), updatedAt: now } : x)),
          tombstones: { ...t.tombstones, [id]: now },
        };
      }),
    [inTable],
  );

  const setNodePositions = useCallback(
    (pos: Record<string, { x: number; y: number }>) =>
      inTable((t) => {
        const now = Date.now();
        return {
          ...t,
          nodes: t.nodes.map((n) => {
            const p = pos[n.id];
            return p ? { ...n, x: Math.round(p.x), y: Math.round(p.y), updatedAt: now } : n;
          }),
        };
      }),
    [inTable],
  );

  const resetNodeLayout = useCallback(
    () =>
      inTable((t) => {
        const now = Date.now();
        return {
          ...t,
          nodes: t.nodes.map((n) => {
            if (n.x === undefined && n.y === undefined) return n;
            const { x: _x, y: _y, ...rest } = n;
            return { ...rest, updatedAt: now };
          }),
        };
      }),
    [inTable],
  );

  // ---------- tasks ----------

  const commitCreated = useCallback(
    (build: (t: Table) => { table: Table; created: Task[] } | null): Task[] => {
      const cur = dataRef.current.tables.find((t) => t.id === tid);
      if (!cur) return [];
      const res = build(cur);
      if (!res || !res.created.length) return [];
      withTable(cur.id, () => res.table);
      return res.created;
    },
    [tid, withTable],
  );

  const capture = useCallback(
    (input: string, defaults: CaptureDefaults = {}): Task[] => commitCreated((t) => applyCapture(t, input, defaults)),
    [commitCreated],
  );

  const bulkAdd = useCallback(
    (text: string, defaults: CaptureDefaults = {}): Task[] => commitCreated((t) => applyBulk(t, text, defaults)),
    [commitCreated],
  );

  const repeat = useCallback((taskId: string, opts: RepeatOptions): Task[] => commitCreated((t) => repeatTask(t, taskId, opts)), [commitCreated]);

  const updateTask = useCallback((id: string, patch: TaskPatch) => inTable((t) => patchTask(t, id, patch)), [inTable]);

  const setStatus = useCallback(
    (id: string, status: Status) => inTable((t) => patchTask(t, id, { status, doneAt: status === 'done' ? Date.now() : null })),
    [inTable],
  );

  const deleteTask = useCallback(
    (id: string) =>
      inTable((t) => {
        const now = Date.now();
        return {
          ...t,
          tasks: t.tasks
            .filter((x) => x.id !== id)
            .map((x) => (x.blockedBy.includes(id) ? { ...x, blockedBy: x.blockedBy.filter((b) => b !== id), updatedAt: now } : x)),
          tombstones: { ...t.tombstones, [id]: now },
        };
      }),
    [inTable],
  );

  const toggleBlocker = useCallback(
    (taskId: string, blockerId: string): boolean => {
      const cur = dataRef.current.tables.find((t) => t.id === tid);
      const task = cur?.tasks.find((x) => x.id === taskId);
      if (!cur || !task) return false;
      if (task.blockedBy.includes(blockerId)) {
        withTable(cur.id, (t) => patchTask(t, taskId, { blockedBy: task.blockedBy.filter((b) => b !== blockerId) }));
        return true;
      }
      if (wouldCycle(cur.tasks, taskId, blockerId)) return false;
      withTable(cur.id, (t) => patchTask(t, taskId, { blockedBy: [...task.blockedBy, blockerId] }));
      return true;
    },
    [tid, withTable],
  );

  const addNote = useCallback(
    (taskId: string, text: string) => {
      const clean = text.trim();
      if (!clean) return;
      inTable((t) => {
        const task = t.tasks.find((x) => x.id === taskId);
        return task ? patchTask(t, taskId, { notes: [...task.notes, { id: uid(), text: clean, at: Date.now() }] }) : t;
      });
    },
    [inTable],
  );

  const deleteNote = useCallback(
    (taskId: string, noteId: string) =>
      inTable((t) => {
        const task = t.tasks.find((x) => x.id === taskId);
        return task ? patchTask(t, taskId, { notes: task.notes.filter((n) => n.id !== noteId) }) : t;
      }),
    [inTable],
  );

  const addGhLink = useCallback(
    (taskId: string, link: GhLink) =>
      inTable((t) => {
        const task = t.tasks.find((x) => x.id === taskId);
        return task ? patchTask(t, taskId, { gh: [...task.gh, link] }) : t;
      }),
    [inTable],
  );

  const removeGhLink = useCallback(
    (taskId: string, linkId: string) =>
      inTable((t) => {
        const task = t.tasks.find((x) => x.id === taskId);
        return task ? patchTask(t, taskId, { gh: task.gh.filter((l) => l.id !== linkId) }) : t;
      }),
    [inTable],
  );

  /** `#12` is stored as an issue until GitHub tells us it is really a PR. */
  const resolveGhKind = useCallback(
    (taskId: string, linkId: string, kind: GhLink['kind']) =>
      inTable((t) => {
        const task = t.tasks.find((x) => x.id === taskId);
        const link = task?.gh.find((l) => l.id === linkId);
        if (!task || !link || link.kind === kind) return t;
        return patchTask(t, taskId, { gh: task.gh.map((l) => (l.id === linkId ? { ...l, kind } : l)) });
      }),
    [inTable],
  );

  // ---------- dirty state ----------

  const dirty = useMemo(() => {
    const tableIds = data.tables.filter((t) => data.saved[t.id] !== canon(t)).map((t) => t.id);
    const deletedIds = Object.keys(data.saved).filter((id) => !data.tables.some((t) => t.id === id));
    return { count: tableIds.length + deletedIds.length, tableIds, deletedIds };
  }, [data.tables, data.saved]);

  // ---------- sync ----------

  const applyRemote = useCallback((remote: { head: string | null; tables: Table[]; order: string[] }) => {
    setData((d) => {
      const local = d.pristine ? [] : d.tables;
      const merged = mergeWorkspace({ local, remote: remote.tables, saved: d.saved });
      const saved = Object.fromEntries(remote.tables.map((t) => [t.id, canon(t)]));
      let tables = merged;
      let pristine = false;
      if (tables.length === 0) {
        tables = [starterTable()];
        pristine = true;
      }
      const ids = tables.map((t) => t.id);
      const order = [...remote.order.filter((id) => ids.includes(id)), ...d.order.filter((id) => ids.includes(id) && !remote.order.includes(id)), ...ids];
      return { tables, order: [...new Set(order)], saved, baseCommit: remote.head, pristine };
    });
  }, []);

  const pull = useCallback(async () => {
    const s = sessionRef.current;
    if (!s || busyRef.current) return;
    if (!navigator.onLine) return;
    busyRef.current = true;
    setSync((x) => ({ ...x, busy: 'pulling', error: null }));
    try {
      const head = await getHead(s);
      if (head !== dataRef.current.baseCommit) {
        const remote = await fetchRemote(s, head);
        applyRemote(remote);
      }
      setSync((x) => ({ ...x, busy: null, lastSyncAt: Date.now(), needsLogin: false }));
    } catch (e) {
      setSync((x) => ({ ...x, busy: null, error: errMsg(e), needsLogin: e instanceof GhError && e.status === 401 }));
    } finally {
      busyRef.current = false;
    }
  }, [applyRemote]);

  const save = useCallback(async (): Promise<boolean> => {
    const s = sessionRef.current;
    if (!s) {
      setSync((x) => ({ ...x, error: 'Connect a GitHub repository first to save.' }));
      return false;
    }
    if (busyRef.current) return false;
    if (!navigator.onLine) {
      setSync((x) => ({ ...x, error: 'You are offline. Your changes are kept on this device. Save again when you are back online.' }));
      return false;
    }
    busyRef.current = true;
    setSync((x) => ({ ...x, busy: 'saving', error: null, notice: null }));
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const head = await getHead(s);
        let d = dataRef.current;
        let tables = d.tables;
        let order = d.order;
        let merged = false;
        if (head !== d.baseCommit) {
          const remote = await fetchRemote(s, head);
          tables = mergeWorkspace({ local: d.pristine ? [] : tables, remote: remote.tables, saved: d.saved });
          order = [...new Set([...remote.order, ...order])].filter((id) => tables.some((t) => t.id === id));
          d = { ...d, saved: Object.fromEntries(remote.tables.map((t) => [t.id, canon(t)])) };
          merged = remote.tables.length > 0;
        }
        const changed = tables.filter((t) => d.saved[t.id] !== canon(t));
        const deletedIds = Object.keys(d.saved).filter((id) => !tables.some((t) => t.id === id));
        if (changed.length === 0 && deletedIds.length === 0) {
          setData((cur) => ({ ...cur, tables, order, saved: d.saved, baseCommit: head }));
          setSync((x) => ({ ...x, busy: null, lastSyncAt: Date.now(), notice: merged ? 'Pulled changes from GitHub. Nothing new to save.' : 'Already saved.' }));
          return true;
        }
        const prevById = new Map<string, Table>();
        for (const t of dataRef.current.tables) prevById.set(t.id, t);
        const message = commitMessage(
          changed.map((t) => {
            const savedJson = d.saved[t.id];
            let prev: Table | null = null;
            if (savedJson) {
              try {
                prev = JSON.parse(savedJson) as Table;
              } catch {
                prev = null;
              }
            }
            return { name: t.name, prev, next: t };
          }),
          deletedIds.map((id) => prevById.get(id)?.name ?? id),
        );
        try {
          const newHead = await commit(s, head, { changed, deletedIds, order, message });
          const newSaved: Record<string, string> = { ...d.saved };
          for (const id of deletedIds) delete newSaved[id];
          for (const t of changed) newSaved[t.id] = canon(t);
          // Edits made while the commit was in flight stay local and show up as unsaved.
          setData((cur) => {
            const mergedLocal = mergeWorkspace({ local: cur.pristine ? [] : cur.tables, remote: tables, saved: newSaved });
            return { ...cur, tables: mergedLocal.length ? mergedLocal : cur.tables, order, saved: newSaved, baseCommit: newHead, pristine: false };
          });
          setSync((x) => ({ ...x, busy: null, lastSyncAt: Date.now(), notice: merged ? 'Saved. Merged in changes from another device.' : 'Saved to GitHub.' }));
          return true;
        } catch (e) {
          // 422 = someone moved the branch between our read and our write. Start over from the new head.
          if (e instanceof GhError && (e.status === 422 || e.status === 409) && attempt < 2) continue;
          throw e;
        }
      }
      throw new GhError('The branch keeps changing. Try saving again.', 409);
    } catch (e) {
      setSync((x) => ({ ...x, busy: null, error: errMsg(e), needsLogin: e instanceof GhError && e.status === 401 }));
      return false;
    } finally {
      busyRef.current = false;
    }
  }, []);

  const signIn = useCallback(
    async (token: string, repo: string, remember: boolean) => {
      const s = await ghConnect(token.trim(), repo.trim());
      saveSession(s, remember);
      sessionRef.current = s;
      setSession(s);
      setSync((x) => ({ ...x, needsLogin: false, error: null }));
      busyRef.current = false;
      const head = await getHead(s);
      const remote = await fetchRemote(s, head);
      applyRemote(remote);
      setSync((x) => ({ ...x, lastSyncAt: Date.now() }));
    },
    [applyRemote],
  );

  const signOut = useCallback((wipe: boolean) => {
    clearSession();
    setSession(null);
    sessionRef.current = null;
    setSync({ busy: null, error: null, needsLogin: false, lastSyncAt: null, notice: null });
    if (wipe) {
      wipeLocalData();
      const t = starterTable();
      setData({ tables: [t], order: [t.id], saved: {}, baseCommit: null, pristine: true });
      setPrefsState((p) => ({ ...p, activeTable: null }));
    } else {
      // keep the work, forget the remote state so a later connect merges instead of assuming
      setData((d) => ({ ...d, saved: {}, baseCommit: null }));
    }
  }, []);

  // Catch up when a saved session starts, and when the tab comes back to the front.
  useEffect(() => {
    if (!session) return;
    void pull();
    const onVis = () => {
      if (document.visibilityState === 'visible' && dirtyRef.current === 0) void pull();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.repo, session?.token]);

  const dirtyRef = useRef(0);
  dirtyRef.current = dirty.count;

  const value: Store = {
    tables: orderedTables,
    table,
    setActiveTable: (id) => setPrefs({ activeTable: id }),
    prefs,
    setPrefs,
    addTable,
    renameTable,
    setCodeRepos,
    deleteTable,
    addNode,
    updateNode,
    toggleNodeLink,
    deleteNode,
    setNodePositions,
    resetNodeLayout,
    capture,
    bulkAdd,
    repeat,
    updateTask,
    setStatus,
    deleteTask,
    toggleBlocker,
    addNote,
    deleteNote,
    addGhLink,
    removeGhLink,
    resolveGhKind,
    session,
    sync,
    dirty,
    signIn,
    signOut,
    save,
    pull,
    clearNotice: () => setSync((x) => ({ ...x, notice: null, error: null })),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
