import { useEffect, useRef } from 'react';
import { CaptureBar } from './components/CaptureBar';
import { Dialogs } from './components/Dialogs';
import { IconMenu, IconPlus } from './components/Icons';
import { LoginScreen } from './components/Login';
import { NodesView } from './components/NodesView';
import { NAV, Sidebar, SyncChip, TableMenu } from './components/Sidebar';
import { TaskDetail } from './components/TaskDetail';
import { TaskList } from './components/TaskList';
import { addDays, todayISO } from './lib/dates';
import type { ViewId } from './lib/graph';
import { useStore } from './store';
import { useUi } from './ui';
import type { Status } from './types';

const GO: Record<string, ViewId> = { t: 'today', u: 'upcoming', b: 'backlog', l: 'blocked', a: 'all', d: 'done', n: 'nodes' };
const NEXT: Record<Status, Status> = { todo: 'doing', doing: 'done', done: 'todo' };

function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

function useTheme() {
  const { prefs } = useStore();
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', prefs.theme);
    const dark = prefs.theme === 'dark' || (prefs.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#101624' : '#f6f4ef');
  }, [prefs.theme]);
}

function useShortcuts() {
  const store = useStore();
  const ui = useUi();
  // read the latest values inside one stable listener
  const ref = useRef({ store, ui });
  ref.current = { store, ui };
  const goPending = useRef<number | undefined>(undefined);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { store: s, ui: u } = ref.current;
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (s.session) void s.save();
        else u.openDialog({ kind: 'settings' });
        return;
      }
      if (e.key === 'Escape') {
        if (u.dialog) return; // <dialog> handles it
        if (u.drawerOpen) u.setDrawerOpen(false);
        else if (u.detailOpen) u.closeDetail();
        else if (u.search && document.activeElement === u.searchRef.current) u.setSearch('');
        else if (u.captureOpen) u.setCaptureOpen(false);
        return;
      }
      if (u.dialog || isTyping(e.target) || mod || e.altKey) return;

      const k = e.key;
      if (goPending.current) {
        window.clearTimeout(goPending.current);
        goPending.current = undefined;
        const v = GO[k.toLowerCase()];
        if (v) {
          e.preventDefault();
          u.setView(v);
        }
        return;
      }
      const list = u.visible;
      const idx = list.findIndex((t) => t.id === u.selectedId);
      const sel = idx >= 0 ? list[idx] : undefined;
      const move = (to: number) => {
        const t = list[Math.max(0, Math.min(list.length - 1, to))];
        if (!t) return;
        u.select(t.id);
        document.querySelector(`[data-task="${t.id}"]`)?.scrollIntoView({ block: 'nearest' });
        if (u.detailOpen) u.openDetail(t.id);
      };

      switch (k) {
        case 'g':
          goPending.current = window.setTimeout(() => (goPending.current = undefined), 900);
          break;
        case 'c':
        case 'q':
          e.preventDefault();
          u.focusCapture();
          break;
        case '/':
          e.preventDefault();
          if (u.view === 'nodes') {
            u.setView('all');
            requestAnimationFrame(() => u.searchRef.current?.focus());
          } else u.searchRef.current?.focus();
          break;
        case '?':
          e.preventDefault();
          u.openDialog({ kind: 'help' });
          break;
        case 'j':
        case 'ArrowDown':
          if (u.view === 'nodes') break;
          e.preventDefault();
          move(idx < 0 ? 0 : idx + 1);
          break;
        case 'k':
        case 'ArrowUp':
          if (u.view === 'nodes') break;
          e.preventDefault();
          move(idx < 0 ? 0 : idx - 1);
          break;
        case 'Enter':
        case 'o':
          if (sel && document.activeElement?.tagName !== 'BUTTON') {
            e.preventDefault();
            u.openDetail(sel.id);
          }
          break;
        case 'x':
          if (sel) s.setStatus(sel.id, sel.status === 'done' ? 'todo' : 'done');
          break;
        case 's':
          if (sel) s.setStatus(sel.id, NEXT[sel.status]);
          break;
        case 'r':
          if (sel) {
            e.preventDefault();
            u.openDialog({ kind: 'repeat', taskId: sel.id });
          }
          break;
        case 'e':
          if (sel) {
            e.preventDefault();
            u.openDetail(sel.id);
            requestAnimationFrame(() => requestAnimationFrame(() => u.descRef.current?.focus()));
          }
          break;
        case 't':
          if (sel) s.updateTask(sel.id, { due: todayISO() });
          break;
        case 'm':
          if (sel) s.updateTask(sel.id, { due: addDays(todayISO(), 1) });
          break;
        case 'w':
          if (sel) s.updateTask(sel.id, { due: addDays(todayISO(), 7) });
          break;
        case '0':
          if (sel) s.updateTask(sel.id, { due: null });
          break;
        case 'Delete':
        case 'Backspace':
          if (sel) {
            e.preventDefault();
            u.openDialog({
              kind: 'confirm',
              title: `Delete T-${sel.seq}?`,
              body: `“${sel.title}” will be removed.`,
              confirmLabel: 'Delete task',
              danger: true,
              onConfirm: () => {
                s.deleteTask(sel.id);
                u.select(null);
              },
            });
          }
          break;
        default:
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Browsers only allow their own "Leave site?" prompt here, so that is what shows up. */
function useLeaveGuard() {
  const { session, dirty } = useStore();
  const armed = !!session && dirty.count > 0;
  useEffect(() => {
    if (!armed) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [armed]);
}

export default function App() {
  const { session, prefs, table, dirty, sync } = useStore();
  const ui = useUi();
  useTheme();
  useShortcuts();
  useLeaveGuard();

  // tab title shows unsaved state
  useEffect(() => {
    document.title = `${session && dirty.count ? '● ' : ''}${table.name} · Railbook`;
  }, [session, dirty.count, table.name]);

  // offline notice → lets people know edits are safe
  useEffect(() => {
    const on = () => ui.showToast('Back online');
    const off = () => ui.showToast('Offline. Changes stay on this device.');
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!session && !prefs.localOnly) return <LoginScreen />;

  const task = table.tasks.find((t) => t.id === ui.selectedId) ?? null;

  return (
    <div className={`app${ui.detailOpen ? ' detail-open' : ''}${ui.drawerOpen ? ' drawer-open' : ''}${ui.view === 'nodes' ? ' no-detail' : ''}`}>
      <header className="topbar">
        <button className="icon-btn" aria-label="Open menu" onClick={() => ui.setDrawerOpen(true)}>
          <IconMenu />
        </button>
        <TableMenu />
        <span className="grow" />
        <SyncChip compact />
      </header>

      <div className="scrim" onClick={() => ui.setDrawerOpen(false)} />
      <Sidebar />

      <main className="main">
        {sync.error && (
          <div className="banner err" role="alert">
            {sync.error}
          </div>
        )}
        {ui.view === 'nodes' ? <NodesView /> : <TaskList />}
        {ui.view !== 'nodes' && <CaptureBar />}
      </main>

      {ui.view !== 'nodes' && (
        <aside className="detail-pane" aria-label="Task details">
          {task && ui.detailOpen ? (
            <TaskDetail task={task} />
          ) : (
            <div className="detail-empty">
              <p>Select a task to see its description, dependencies and GitHub links.</p>
              <p className="muted small">
                Press <kbd>c</kbd> to capture · <kbd>?</kbd> for shortcuts
              </p>
            </div>
          )}
        </aside>
      )}

      <nav className="tabbar" aria-label="Views">
        {NAV.filter((n) => ['today', 'upcoming', 'backlog', 'nodes'].includes(n.id)).map(({ id, label, Icon }) => (
          <button key={id} className={ui.view === id ? 'on' : ''} aria-current={ui.view === id ? 'page' : undefined} onClick={() => ui.setView(id)}>
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      {ui.view !== 'nodes' && !ui.captureOpen && (
        <button className="fab" aria-label="Capture a task" onClick={ui.focusCapture}>
          <IconPlus width={22} height={22} strokeWidth={2} />
        </button>
      )}

      {ui.toast && (
        <div className="toast" role="status">
          {ui.toast}
        </div>
      )}
      <Dialogs />
    </div>
  );
}
