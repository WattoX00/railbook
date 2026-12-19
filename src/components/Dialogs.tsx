import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AI_GUIDE } from '../lib/aiGuide';
import { MAX_REPEAT, parseBulk } from '../lib/capture';
import { applyBulk, repeatTask, type RepeatOptions } from '../lib/create';
import { CADENCES, dueAt, formatDue, todayISO, type Cadence } from '../lib/dates';
import { useStore } from '../store';
import { describeCreated } from './CaptureBar';
import { useUi, type Dialog } from '../ui';
import { IconDownload, IconMoon, IconSignOut, IconSun } from './Icons';
import { LoginForm, TokenHelp } from './Login';

function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal${wide ? ' wide' : ''}`}
      aria-labelledby="modal-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-card">
        <h2 id="modal-title">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

function Confirm({ d, onClose }: { d: Extract<Dialog, { kind: 'confirm' }>; onClose: () => void }) {
  return (
    <Modal title={d.title} onClose={onClose}>
      <p>{d.body}</p>
      <div className="modal-actions">
        <button className="btn" onClick={onClose} autoFocus>
          Cancel
        </button>
        <button
          className={`btn ${d.danger ? 'danger' : 'primary'}`}
          onClick={() => {
            d.onConfirm();
            onClose();
          }}
        >
          {d.confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

function Prompt({ d, onClose }: { d: Extract<Dialog, { kind: 'prompt' }>; onClose: () => void }) {
  const [v, setV] = useState(d.initial ?? '');
  return (
    <Modal title={d.title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!v.trim()) return;
          d.onSubmit(v.trim());
          onClose();
        }}
      >
        <label className="field">
          <span>{d.label}</span>
          <input value={v} onChange={(e) => setV(e.target.value)} autoFocus />
        </label>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!v.trim()}>
            {d.confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

const SHORTCUTS: [string, string][] = [
  ['c  or  q', 'Capture a task'],
  ['/', 'Search'],
  ['g then t u b l a d n', 'Go to Today, Upcoming, Backlog, Blocked (locked), All, Done, Nodes'],
  ['j  k  or  ↓ ↑', 'Move through the list'],
  ['Enter  or  o', 'Open the selected task'],
  ['x', 'Complete or reopen'],
  ['s', 'Cycle status: to do, doing, done'],
  ['e', 'Edit the description'],
  ['r', 'Repeat: make copies of the task'],
  ['t  m  w  0', 'Due today, tomorrow, next week, none'],
  ['Delete', 'Delete the selected task'],
  ['Esc', 'Close panel or dialog'],
  ['Ctrl/⌘ S', 'Save to GitHub (one commit)'],
  ['?', 'This list'],
];

function Help({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} wide>
      <dl className="keys">
        {SHORTCUTS.map(([k, d]) => (
          <div key={k}>
            <dt>
              {k.split('  ').map((part, i) => (
                <kbd key={i}>{part}</kbd>
              ))}
            </dt>
            <dd>{d}</dd>
          </div>
        ))}
      </dl>
      <h3>Quick capture</h3>
      <p className="mono-block">
        Fix login redirect #auth @tomorrow ^T-12 !
      </p>
      <ul className="plain">
        <li>
          <code>#name</code> puts it in a node (created if new)
        </li>
        <li>
          <code>@tomorrow</code> <code>@mon</code> <code>@+3d</code> <code>@12-24</code> set the due date
        </li>
        <li>
          <code>^T-12</code> means it waits for task 12
        </li>
        <li>
          <code>!</code> starts it right away (Doing)
        </li>
        <li>
          <code>^^</code> means it waits for the task created just before it
        </li>
        <li>
          <code>*30</code> makes 30 copies, <code>~daily</code> (or <code>~weekdays</code> <code>~weekly</code> <code>~monthly</code>) gives them consecutive due dates, and{' '}
          <code>{'{n}'}</code> in the title becomes the copy number
        </li>
      </ul>
      <div className="modal-actions">
        <button className="btn primary" onClick={onClose} autoFocus>
          Done
        </button>
      </div>
    </Modal>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Settings({ onClose }: { onClose: () => void }) {
  const { session, prefs, setPrefs, tables, pull, save, dirty, sync } = useStore();
  const { openDialog } = useUi();
  return (
    <Modal title="Settings" onClose={onClose} wide>
      <section className="settings-sec">
        <h3>GitHub</h3>
        {session ? (
          <>
            <p>
              Signed in as <b>{session.login}</b>. Saving commits to <b>{session.repo}</b> on <code>{session.branch}</code>.
            </p>
            {sync.error && <p className="field-error">{sync.error}</p>}
            <div className="row wrap">
              <button className="btn" onClick={() => void pull()} disabled={!!sync.busy}>
                Pull now
              </button>
              <button className="btn" onClick={() => void save()} disabled={!!sync.busy || dirty.count === 0}>
                Save now
              </button>
              <button
                className="btn"
                onClick={() => {
                  onClose();
                  openDialog({ kind: 'signOut' });
                }}
              >
                <IconSignOut /> Sign out
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="muted">Your tasks are stored on this device. Connect a private repo to back them up and use them anywhere. Existing local tasks are merged in.</p>
            <LoginForm onDone={onClose} />
            <TokenHelp />
          </>
        )}
      </section>

      <section className="settings-sec">
        <h3>Appearance</h3>
        <div className="seg" role="radiogroup" aria-label="Theme">
          {(['auto', 'light', 'dark'] as const).map((t) => (
            <button key={t} role="radio" aria-checked={prefs.theme === t} className={prefs.theme === t ? 'on' : ''} onClick={() => setPrefs({ theme: t })}>
              {t === 'light' && <IconSun />} {t === 'dark' && <IconMoon />} {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-sec">
        <h3>Backup</h3>
        <p className="muted small">A JSON copy of everything on this device.</p>
        <button className="btn" onClick={() => download(`railbook-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ version: 1, tables }, null, 2))}>
          <IconDownload /> Export JSON
        </button>
      </section>

      <div className="modal-actions">
        <button className="btn primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}

function TableSettings({ onClose }: { onClose: () => void }) {
  const { table, renameTable, setCodeRepos } = useStore();
  const [name, setName] = useState(table.name);
  const [repos, setRepos] = useState(table.codeRepos.join('\n'));
  const lines = repos
    .split('\n')
    .map((l) => l.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, ''))
    .filter(Boolean);
  const bad = lines.filter((l) => !/^[\w.-]+\/[\w.-]+$/.test(l));

  return (
    <Modal title="Table settings" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (bad.length) return;
          renameTable(name);
          setCodeRepos([...new Set(lines)]);
          onClose();
        }}
      >
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Code repositories</span>
          <textarea value={repos} onChange={(e) => setRepos(e.target.value)} rows={3} placeholder={'owner/app\nowner/api'} spellCheck={false} />
          <small className="muted">
            One per line. Railbook looks for branches, commits and PRs mentioning a task’s ID (like T-12) and suggests them. The first repo is used for short links such as #42.
          </small>
        </label>
        {bad.length > 0 && <p className="field-error">Use the form owner/name: {bad.join(', ')}</p>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={bad.length > 0 || !name.trim()}>
            Save settings
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SignOut({ onClose }: { onClose: () => void }) {
  const { dirty, save, signOut } = useStore();
  const [wipe, setWipe] = useState(false);
  const [busy, setBusy] = useState(false);
  const has = dirty.count > 0;
  return (
    <Modal title={has ? 'Save before you sign out?' : 'Sign out?'} onClose={onClose}>
      {has ? (
        <p>You have changes that are not in GitHub yet. If you sign out without saving them, they stay on this device only.</p>
      ) : (
        <p>Everything is saved. Your tasks stay on this device unless you remove them below.</p>
      )}
      <label className="check">
        <input type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} />
        Also remove the local copy from this device
      </label>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        {has && (
          <button
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await save();
              setBusy(false);
              if (ok) {
                signOut(wipe);
                onClose();
              }
            }}
          >
            {busy ? 'Saving…' : 'Save and sign out'}
          </button>
        )}
        <button
          className={`btn ${has ? 'danger' : 'primary'}`}
          onClick={() => {
            signOut(wipe);
            onClose();
          }}
        >
          {has ? 'Sign out without saving' : 'Sign out'}
        </button>
      </div>
    </Modal>
  );
}

function Repeat({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const { table, repeat } = useStore();
  const { showToast, openDetail } = useUi();
  const src = table.tasks.find((t) => t.id === taskId);
  const today = todayISO();
  const defaultStart = (c: Cadence): string => (c === 'none' ? (src?.due ?? '') : (dueAt(src?.due ?? today, c, src?.due ? 1 : 0) ?? ''));
  const [count, setCount] = useState(5);
  const [cadence, setCadence] = useState<Cadence>(src?.due ? 'daily' : 'none');
  const [start, setStart] = useState(() => defaultStart(src?.due ? 'daily' : 'none'));
  const [touched, setTouched] = useState(false);
  const [numbered, setNumbered] = useState(true);
  const [lock, setLock] = useState(false);

  const opts: RepeatOptions = { count: Math.max(1, Math.min(MAX_REPEAT, count || 1)), cadence, start: start || null, numbered, lock };
  const preview = useMemo(() => (src ? repeatTask(table, src.id, opts)?.created ?? [] : []), [table, src, count, cadence, start, numbered, lock]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!src) return null;
  const shown = preview.length > 4 ? [...preview.slice(0, 3), null, preview[preview.length - 1]] : preview;

  return (
    <Modal title={`Repeat T-${src.seq}`} onClose={onClose} wide>
      <p className="muted">
        Makes copies of “{src.title}” with the same description and nodes. Checklists start unticked, comments and GitHub links are not copied.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const created = repeat(src.id, opts);
          if (!created.length) return;
          showToast(describeCreated(created));
          onClose();
          openDetail(created[0].id);
        }}
      >
        <div className="grid2">
          <label className="field">
            <span>Number of copies</span>
            <input type="number" min={1} max={MAX_REPEAT} value={count} onChange={(e) => setCount(Number(e.target.value))} inputMode="numeric" />
          </label>
          <label className="field">
            <span>Due dates</span>
            <select
              value={cadence}
              onChange={(e) => {
                const c = e.target.value as Cadence;
                setCadence(c);
                if (!touched) setStart(defaultStart(c));
              }}
            >
              {CADENCES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>First copy is due</span>
          <input
            type="date"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              setTouched(true);
            }}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={numbered} onChange={(e) => setNumbered(e.target.checked)} />
          Number the titles: {src.title} (2), (3), …
        </label>
        <label className="check">
          <input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} />
          Lock them in order: the first waits for T-{src.seq}, each next one waits for the copy before it
        </label>
        <div className="preview-list" aria-live="polite">
          {shown.map((t, i) =>
            t ? (
              <div key={t.id}>
                <span className="tid">T-{t.seq}</span> <span className="grow ellipsis">{t.title}</span>
                {t.due && <span className={`due due-${formatDue(t.due, today).tone}`}>{formatDue(t.due, today).label}</span>}
                {t.blockedBy.length > 0 && <span className="muted small">waits for T-{table.tasks.find((x) => x.id === t.blockedBy[0])?.seq ?? preview.find((x) => x.id === t.blockedBy[0])?.seq}</span>}
              </div>
            ) : (
              <div key={`gap${i}`} className="muted small">
                …
              </div>
            ),
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!preview.length}>
            Add {preview.length} {preview.length === 1 ? 'copy' : 'copies'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Bulk({ onClose }: { onClose: () => void }) {
  const { table, bulkAdd } = useStore();
  const { showToast, setView } = useUi();
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const lines = useMemo(() => parseBulk(text).length, [text]);
  const total = useMemo(() => (text.trim() ? applyBulk(table, text).created.length : 0), [table, text]);

  return (
    <Modal title="Bulk add" onClose={onClose} wide>
      <p className="muted">
        One task per line, in the same syntax as quick capture. Indent lines under a task to give it a description. Each line can refer to the lines above it with <code>^^</code>.
      </p>
      <textarea
        className="bulk-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={12}
        spellCheck={false}
        autoFocus
        placeholder={'Set up CI #infra @tomorrow !\n  - [ ] pick a runner\n  - [ ] cache dependencies\nShip the login page #app ^^\nDaily review *14 ~weekdays @monday'}
      />
      <div className="row wrap bulk-foot">
        <button
          type="button"
          className="btn small"
          onClick={() => {
            void navigator.clipboard?.writeText(AI_GUIDE).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            });
          }}
          title="Paste this into an AI chatbot, then describe your project. Its answer goes into the box above."
        >
          {copied ? 'Copied' : 'Copy instructions for a chatbot'}
        </button>
        <span className="grow" />
        <span className="muted small">
          {lines === 0 ? 'Nothing to add yet' : total === lines ? `${lines} tasks` : `${lines} lines, ${total} tasks with repeats`}
        </span>
      </div>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          disabled={!total}
          onClick={() => {
            const created = bulkAdd(text);
            if (!created.length) return;
            showToast(describeCreated(created));
            setView('all');
            onClose();
          }}
        >
          Add {total || ''} {total === 1 ? 'task' : 'tasks'}
        </button>
      </div>
    </Modal>
  );
}

export function Dialogs() {
  const { dialog, closeDialog } = useUi();
  if (!dialog) return null;
  switch (dialog.kind) {
    case 'help':
      return <Help onClose={closeDialog} />;
    case 'settings':
      return <Settings onClose={closeDialog} />;
    case 'tableSettings':
      return <TableSettings onClose={closeDialog} />;
    case 'confirm':
      return <Confirm d={dialog} onClose={closeDialog} />;
    case 'prompt':
      return <Prompt d={dialog} onClose={closeDialog} />;
    case 'signOut':
      return <SignOut onClose={closeDialog} />;
    case 'repeat':
      return <Repeat taskId={dialog.taskId} onClose={closeDialog} />;
    case 'bulk':
      return <Bulk onClose={closeDialog} />;
  }
}
