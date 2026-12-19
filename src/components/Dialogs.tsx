import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../store';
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
  }
}
