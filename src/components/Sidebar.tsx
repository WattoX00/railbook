import { useEffect, useMemo, useRef, useState } from 'react';
import { nodeProgress, tableProgress, viewCounts, type ViewId } from '../lib/graph';
import { relTime } from '../lib/util';
import { useStore } from '../store';
import { useUi } from '../ui';
import { LANE_COLORS } from '../types';
import { IconAll, IconBacklog, IconBlocked, IconChevron, IconDone, IconHelp, IconNodes, IconPlus, IconRefresh, IconSave, IconToday, IconUpcoming } from './Icons';

export const NAV: { id: ViewId; label: string; Icon: typeof IconToday; key: string }[] = [
  { id: 'today', label: 'Today', Icon: IconToday, key: 'T' },
  { id: 'upcoming', label: 'Upcoming', Icon: IconUpcoming, key: 'U' },
  { id: 'backlog', label: 'Backlog', Icon: IconBacklog, key: 'B' },
  { id: 'blocked', label: 'Blocked', Icon: IconBlocked, key: 'L' },
  { id: 'all', label: 'All open', Icon: IconAll, key: 'A' },
  { id: 'done', label: 'Done', Icon: IconDone, key: 'D' },
  { id: 'nodes', label: 'Nodes', Icon: IconNodes, key: 'N' },
];

export function SyncChip({ compact }: { compact?: boolean }) {
  const { session, sync, dirty, save } = useStore();
  const { openDialog } = useUi();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  if (!session) {
    return (
      <button className="sync-chip local" onClick={() => openDialog({ kind: 'settings' })}>
        <span className="sdot-lite" /> {compact ? 'Local' : 'On this device · Connect GitHub'}
      </button>
    );
  }
  if (sync.busy === 'saving') return <span className="sync-chip busy"><IconRefresh className="spin" width={13} height={13} /> Saving…</span>;
  if (sync.needsLogin) {
    return (
      <button className="sync-chip err" onClick={() => openDialog({ kind: 'settings' })}>
        Sign in again
      </button>
    );
  }
  if (dirty.count > 0) {
    return (
      <button className="sync-chip dirty" onClick={() => void save()} title="Save to GitHub (Ctrl+S)">
        <IconSave width={14} height={14} /> {compact ? 'Save' : `Save ${dirty.count > 1 ? `${dirty.count} tables` : 'changes'}`}
        {!compact && <kbd>Ctrl S</kbd>}
      </button>
    );
  }
  return (
    <span className="sync-chip ok" title={sync.lastSyncAt ? `Synced ${relTime(sync.lastSyncAt)}` : ''}>
      <span className="sdot-lite ok" /> {compact ? 'Saved' : sync.lastSyncAt ? `Saved · ${relTime(sync.lastSyncAt)}` : 'Saved'}
    </span>
  );
}

export function TableMenu() {
  const { table, tables, setActiveTable, addTable, deleteTable } = useStore();
  const { openDialog, setNodeFilter } = useUi();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const prog = tableProgress(table);

  return (
    <div className="table-menu" ref={ref}>
      <button className="table-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="table-name">{table.name}</span>
        <span className="muted small">
          {prog.done}/{prog.total}
        </span>
        <IconChevron />
      </button>
      {open && (
        <div className="menu" role="menu">
          {tables.map((t) => (
            <button
              key={t.id}
              role="menuitemradio"
              aria-checked={t.id === table.id}
              className={t.id === table.id ? 'on' : ''}
              onClick={() => {
                setActiveTable(t.id);
                setNodeFilter(null);
                setOpen(false);
              }}
            >
              {t.name}
            </button>
          ))}
          <hr />
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              openDialog({ kind: 'prompt', title: 'New table', label: 'Name', confirmLabel: 'Create table', onSubmit: (v) => addTable(v) });
            }}
          >
            <IconPlus /> New table
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              openDialog({ kind: 'bulk' });
            }}
          >
            Bulk add tasks
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              openDialog({ kind: 'tableSettings' });
            }}
          >
            Table settings
          </button>
          <button
            role="menuitem"
            className="danger"
            disabled={tables.length < 2}
            onClick={() => {
              setOpen(false);
              openDialog({
                kind: 'confirm',
                title: `Delete “${table.name}”?`,
                body: `All ${table.tasks.length} tasks and ${table.nodes.length} nodes in this table go away. The file is removed from the repo the next time you save.`,
                confirmLabel: 'Delete table',
                danger: true,
                onConfirm: () => deleteTable(table.id),
              });
            }}
          >
            Delete table
          </button>
        </div>
      )}
    </div>
  );
}

export function Sidebar() {
  const { table, session, pull, sync } = useStore();
  const { view, setView, nodeFilter, setNodeFilter, openDialog } = useUi();
  const counts = useMemo(() => viewCounts(table), [table]);

  return (
    <nav className="sidebar" aria-label="Main">
      <div className="brand">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
          <path d="M8 4v16" stroke="var(--lane-a)" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M8 10c0 6 8 2 8 8" stroke="var(--lane-b)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <circle cx="8" cy="4" r="2.6" fill="var(--bg)" stroke="var(--lane-a)" strokeWidth="2" />
          <circle cx="8" cy="20" r="2.6" fill="var(--lane-a)" />
          <circle cx="16" cy="18" r="2.6" fill="var(--lane-b)" />
        </svg>
        Railbook
      </div>

      <TableMenu />

      <ul className="nav">
        {NAV.map(({ id, label, Icon }) => (
          <li key={id}>
            <button className={view === id ? 'on' : ''} aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>
              <Icon />
              <span>{label}</span>
              {id !== 'nodes' && counts[id as Exclude<ViewId, 'nodes'>] > 0 && id !== 'done' && <span className="n">{counts[id as Exclude<ViewId, 'nodes'>]}</span>}
              {id === 'nodes' && table.nodes.length > 0 && <span className="n">{table.nodes.length}</span>}
            </button>
          </li>
        ))}
      </ul>

      {table.nodes.length > 0 && (
        <>
          <div className="side-h">Filter by node</div>
          <ul className="node-list">
            {table.nodes.map((n) => {
              const p = nodeProgress(n, table);
              const on = nodeFilter === n.id;
              return (
                <li key={n.id}>
                  <button
                    className={on ? 'on' : ''}
                    aria-pressed={on}
                    onClick={() => {
                      setNodeFilter(on ? null : n.id);
                      if (view === 'nodes') setView('today');
                    }}
                  >
                    <span className="dot" style={{ background: LANE_COLORS[n.color % LANE_COLORS.length] }} />
                    <span className="grow ellipsis">{n.name}</span>
                    <span className="n">{p.total ? `${Math.round(p.ratio * 100)}%` : ''}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <div className="side-foot">
        <SyncChip />
        {sync.error && <p className="sync-error" role="alert">{sync.error}</p>}
        {sync.notice && !sync.error && <p className="muted small">{sync.notice}</p>}
        <div className="foot-actions">
          {session && (
            <button className="icon-btn" aria-label="Pull from GitHub" title="Pull from GitHub" onClick={() => void pull()} disabled={!!sync.busy}>
              <IconRefresh className={sync.busy === 'pulling' ? 'spin' : ''} />
            </button>
          )}
          <button className="icon-btn" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" onClick={() => openDialog({ kind: 'help' })}>
            <IconHelp />
          </button>
          <button className="btn small ghost" onClick={() => openDialog({ kind: 'settings' })}>
            Settings
          </button>
        </div>
      </div>
    </nav>
  );
}
