import { useEffect, useMemo } from 'react';
import { formatDue, todayISO } from '../lib/dates';
import { chainRows, GROUP_LABEL, isBlocked, openBlockers, taskMap, taskProgress, type GroupId } from '../lib/graph';
import { loadStatus, peekStatus, useStatusTick } from '../lib/useGh';
import { useStore } from '../store';
import { useUi } from '../ui';
import { LANE_COLORS, type Task } from '../types';
import { IconBranch, IconCheck, IconCommit, IconIssue, IconLock, IconNote, IconPR, IconSearch, IconX } from './Icons';

const TITLES = { today: 'Today', upcoming: 'Upcoming', backlog: 'Backlog', blocked: 'Blocked', all: 'All open', done: 'Done', nodes: 'Nodes' } as const;

export function StatusDot({ task, blocked, small }: { task: Task; blocked: boolean; small?: boolean }) {
  const cls = blocked ? 'blocked' : task.status;
  return (
    <span className={`sdot ${cls}${small ? ' small' : ''}`} aria-label={blocked ? 'Blocked' : task.status === 'doing' ? 'Doing' : task.status === 'done' ? 'Done' : 'To do'}>
      {task.status === 'done' && <IconCheck strokeWidth={2.6} />}
      {blocked && <IconLock strokeWidth={2.2} />}
    </span>
  );
}

const GH_ICON = { pr: IconPR, issue: IconIssue, commit: IconCommit, branch: IconBranch } as const;

interface RowProps {
  task: Task;
  /** rail line stops at the top / bottom of this row */
  first: boolean;
  last: boolean;
  /** waits for a task further up, not the row above: nudged to the right */
  branch?: boolean;
  /** search results: show the status as text */
  showStatus?: boolean;
}

function Row({ task, first, last, branch, showStatus }: RowProps) {
  const { table, setStatus } = useStore();
  const { selectedId, openDetail, detailOpen, visible } = useUi();
  useStatusTick();
  const byId = useMemo(() => taskMap(table), [table]);
  const blocked = isBlocked(task, byId);
  const open = openBlockers(task, byId);
  const prog = taskProgress(task);
  const nodes = task.nodeIds.map((id) => table.nodes.find((n) => n.id === id)).filter((n) => !!n);
  const lane = nodes[0] ? LANE_COLORS[nodes[0].color % LANE_COLORS.length] : 'var(--rail)';
  const due = task.due ? formatDue(task.due) : null;
  const selected = selectedId === task.id;
  void visible;

  return (
    <li
      className={`row-item${selected ? ' selected' : ''}${task.status === 'done' ? ' is-done' : ''}${first ? ' first' : ''}${last ? ' last' : ''}${branch ? ' branch' : ''}`}
      style={{ ['--lane' as string]: lane }}
      data-task={task.id}
    >
      <button
        className="rail"
        aria-label={task.status === 'done' ? `Reopen T-${task.seq}` : `Complete T-${task.seq}`}
        onClick={() => setStatus(task.id, task.status === 'done' ? 'todo' : 'done')}
      >
        <StatusDot task={task} blocked={blocked} />
      </button>
      <button className="row-main" onClick={() => openDetail(task.id)} aria-current={selected && detailOpen ? 'true' : undefined}>
        <span className="row-title">
          <span className="tid">T-{task.seq}</span>
          <span className="title-text">{task.title}</span>
        </span>
        <span className="row-meta">
          {nodes.map((n) => (
            <span key={n!.id} className="mini-chip">
              <span className="dot" style={{ background: LANE_COLORS[n!.color % LANE_COLORS.length] }} />
              {n!.name}
            </span>
          ))}
          {showStatus && <span className={`mini-chip status-${task.status}`}>{task.status === 'todo' ? 'to do' : task.status}</span>}
          {due && task.status !== 'done' && <span className={`due due-${due.tone}`}>{due.label}</span>}
          {blocked && (
            <span className="mini-chip warn" title={open.map((b) => `T-${b.seq} ${b.title}`).join('\n')}>
              <IconLock width={11} height={11} /> waits for {open.map((b) => `T-${b.seq}`).join(', ')}
            </span>
          )}
          {prog.total > 1 && (
            <span className="mini-chip" title="Checklist">
              <IconCheck width={11} height={11} /> {prog.done}/{prog.total}
            </span>
          )}
          {task.gh.map((l) => {
            const st = peekStatus(l);
            const I = GH_ICON[st?.kind ?? l.kind];
            return (
              <span key={l.id} className={`mini-chip gh st-${st?.state ?? 'none'}`} title={st ? `${st.state}: ${st.title}` : 'GitHub link'}>
                <I width={11} height={11} />
                {st?.state === 'merged' ? 'merged' : st?.state === 'open' ? 'open' : st?.ci === 'failure' ? 'failing' : ''}
              </span>
            );
          })}
          {task.notes.length > 0 && (
            <span className="mini-chip" title={`${task.notes.length} notes`}>
              <IconNote width={11} height={11} /> {task.notes.length}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

export function TaskList() {
  const { table, session, prefs, setPrefs } = useStore();
  const { view, visible, nodeFilter, setNodeFilter, search, setSearch, searchRef, focusCapture } = useUi();
  const filterNode = table.nodes.find((n) => n.id === nodeFilter);
  const searching = search.trim().length > 0;
  const byId = useMemo(() => taskMap(table), [table]);
  const chains = useMemo(() => (view === 'all' && !searching ? chainRows(visible, byId, todayISO()) : null), [view, searching, visible, byId]);

  // Fetch live status for linked PRs/commits of the tasks on screen (cached for a few minutes).
  useEffect(() => {
    if (!session) return;
    for (const t of visible.slice(0, 40)) {
      if (t.status === 'done') continue;
      for (const l of t.gh) void loadStatus(session.token, l);
    }
  }, [visible, session]);

  const emptyCopy: Record<string, [string, string]> = {
    today: ['Nothing due today', 'Tasks show up here when they are due today, overdue, or marked Doing.'],
    upcoming: ['Nothing scheduled ahead', 'Give a task a due date, or type @friday when you capture it.'],
    backlog: ['The backlog is empty', 'Tasks without a due date wait here until you pick them up.'],
    blocked: ['Nothing is blocked', 'A task lands here while something it depends on is still open.'],
    all: ['No open tasks', 'Press c to capture one.'],
    done: ['Nothing finished yet', 'Completed tasks are listed here, newest first.'],
  };

  const doneNote =
    view === 'done'
      ? 'Newest first'
      : view === 'today'
        ? 'Doing, overdue and due today'
        : view === 'all'
          ? 'By due date. Tasks that wait for another sit right under it'
          : '';

  return (
    <section className="list-pane" aria-label={TITLES[view]}>
      <div className="list-head">
        <h1>
          {searching ? 'Search' : TITLES[view]} <span className="count">{visible.length}</span>
        </h1>
        {searching ? (
          <span className="muted small hide-narrow">Every task in this table, finished ones too</span>
        ) : (
          doneNote && <span className="muted small hide-narrow">{doneNote}</span>
        )}
        <span className="grow" />
        <label className="search">
          <IconSearch width={14} height={14} />
          <input ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" aria-label="Search tasks" />
          {search && (
            <button className="icon-btn" aria-label="Clear search" onClick={() => setSearch('')}>
              <IconX width={12} height={12} />
            </button>
          )}
        </label>
      </div>

      {filterNode && !searching && (
        <div className="filter-bar">
          <span className="node-chip big">
            <span className="dot" style={{ background: LANE_COLORS[filterNode.color % LANE_COLORS.length] }} />
            {filterNode.name}
            <button aria-label="Clear node filter" onClick={() => setNodeFilter(null)}>
              <IconX width={11} height={11} />
            </button>
          </span>
          {filterNode.links.length > 0 && (
            <label className="check">
              <input type="checkbox" checked={prefs.includeConnected} onChange={(e) => setPrefs({ includeConnected: e.target.checked })} />
              include {filterNode.links.length} connected {filterNode.links.length === 1 ? 'node' : 'nodes'}
            </label>
          )}
        </div>
      )}

      {visible.length === 0 ? (
        <div className="empty">
          <h2>{search ? 'No tasks match that search' : emptyCopy[view]?.[0]}</h2>
          <p>{search ? 'Try fewer words, or clear the search.' : emptyCopy[view]?.[1]}</p>
          {!search && view !== 'done' && (
            <button className="btn primary" onClick={focusCapture}>
              Capture a task
            </button>
          )}
        </div>
      ) : (
        <ol className={`rows${searching ? ' flat' : ''}`}>
          {searching &&
            visible.map((t) => <Row key={t.id} task={t} first last showStatus />)}
          {!searching &&
            chains &&
            chains.map((r, i) => (
              <GroupedRow key={r.task.id} row={r} head={i === 0 || chains[i - 1].group !== r.group ? r.group : null} count={chains.filter((x) => x.group === r.group).length} />
            ))}
          {!searching && !chains && visible.map((t, i) => <Row key={t.id} task={t} first={i === 0} last={i === visible.length - 1} />)}
        </ol>
      )}
    </section>
  );
}

function GroupedRow({ row, head, count }: { row: ReturnType<typeof chainRows>[number]; head: GroupId | null; count: number }) {
  return (
    <>
      {head && (
        <li className={`group-h g-${head}`} aria-hidden={false}>
          <h2>{GROUP_LABEL[head]}</h2>
          <span className="count">{count}</span>
        </li>
      )}
      <Row task={row.task} first={!row.joinUp} last={!row.joinDown} branch={row.branch} />
    </>
  );
}
