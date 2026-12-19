import { useState } from 'react';
import { useStore } from '../store';
import { IconExternal } from './Icons';

export function LoginForm({ onDone, submitLabel = 'Connect' }: { onDone?: () => void; submitLabel?: string }) {
  const { signIn } = useStore();
  const [token, setToken] = useState('');
  const [repo, setRepo] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="login-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await signIn(token, repo.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, ''), remember);
          setToken('');
          onDone?.();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not connect.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        <span>Data repository</span>
        <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/private-repo" autoCapitalize="off" autoCorrect="off" spellCheck={false} required />
      </label>
      <label>
        <span>Fine-grained token</span>
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="github_pat_…"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          required
        />
      </label>
      <label className="check">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Stay signed in on this device
      </label>
      {!remember && <p className="muted small">The token is dropped when you close this tab.</p>}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <button className="btn primary wide" type="submit" disabled={busy || !token || !repo}>
        {busy ? 'Connecting…' : submitLabel}
      </button>
    </form>
  );
}

export function TokenHelp() {
  return (
    <details className="help-box">
      <summary>How do I make the token?</summary>
      <ol>
        <li>
          Create a <b>private</b> repository for your data (an empty one is fine).
        </li>
        <li>
          Open{' '}
          <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">
            Fine-grained tokens <IconExternal width={11} height={11} />
          </a>
          .
        </li>
        <li>
          Under <b>Repository access</b> choose <b>Only select repositories</b> and pick the data repo (and any code repos you want to link).
        </li>
        <li>
          Under <b>Permissions → Repository</b> set <b>Contents: Read and write</b> for the data repo. For live PR status on code repos also add{' '}
          <b>Pull requests</b>, <b>Issues</b>, <b>Commit statuses</b> and <b>Checks</b> as <b>Read-only</b>.
        </li>
        <li>Paste the token above. It is only ever sent to api.github.com.</li>
      </ol>
    </details>
  );
}

export function LoginScreen() {
  const { prefs, setPrefs } = useStoreLogin();
  return (
    <main className="login">
      <div className="login-card">
        <div className="brand big">
          <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden>
            <path d="M8 4v16" stroke="var(--lane-a)" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M8 10c0 6 8 2 8 8" stroke="var(--lane-b)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
            <circle cx="8" cy="4" r="2.6" fill="var(--bg)" stroke="var(--lane-a)" strokeWidth="2" />
            <circle cx="8" cy="20" r="2.6" fill="var(--lane-a)" />
            <circle cx="16" cy="18" r="2.6" fill="var(--lane-b)" />
          </svg>
          Railbook
        </div>
        <h1>Your task list, committed to a private repo.</h1>
        <p className="muted">Everything works offline. When you press Save, one commit goes to your repo.</p>
        <LoginForm />
        <TokenHelp />
        <button className="link-btn" onClick={() => setPrefs({ localOnly: true })} disabled={prefs.localOnly}>
          Use on this device only for now
        </button>
      </div>
    </main>
  );
}

function useStoreLogin() {
  const { prefs, setPrefs } = useStore();
  return { prefs, setPrefs };
}
