import { createElement, useEffect, useMemo, useState } from 'react';
import { branchNameFor, commitPrefixFor, linkLabel, linkUrl, newLink, parseGhInput, sameLink, type LinkStatus, type Suggestion } from '../lib/github';
import { peekStatus, scanCached, useLinkStatus, useStatusTick } from '../lib/useGh';
import { useStore } from '../store';
import { useUi } from '../ui';
import type { GhLink, Task } from '../types';
import { IconBranch, IconCommit, IconCopy, IconExternal, IconIssue, IconPR, IconRefresh, IconX } from './Icons';

const KIND_ICON = { pr: IconPR, issue: IconIssue, commit: IconCommit, branch: IconBranch } as const;

export function StateBadge({ status }: { status?: LinkStatus }) {
  if (!status) return null;
  const label = { open: 'Open', draft: 'Draft', merged: 'Merged', closed: 'Closed', ok: '', missing: 'Not found', error: 'Error' }[status.state];
  return (
    <>
      {label && <span className={`badge st-${status.state}`}>{label}</span>}
      {status.ci !== 'none' && (
        <span className={`badge ci-${status.ci}`} title={`Checks: ${status.ci}`}>
          {status.ci === 'success' ? 'Checks pass' : status.ci === 'failure' ? 'Checks fail' : 'Checks running'}
        </span>
      )}
    </>
  );
}

function LinkRow({ task, link }: { task: Task; link: GhLink }) {
  const { session, removeGhLink, resolveGhKind } = useStore();
  const { status, loading, refresh } = useLinkStatus(session?.token, link);
  const Icon = KIND_ICON[link.kind];

  useEffect(() => {
    if (status?.kind && status.kind !== link.kind) resolveGhKind(task.id, link.id, status.kind);
  }, [status?.kind, link.kind, link.id, task.id, resolveGhKind]);

  return (
    <li className="gh-row">
      <span className={`gh-icon st-${status?.state ?? 'none'}`}>
        <Icon />
      </span>
      <div className="gh-main">
        <a href={linkUrl(link)} target="_blank" rel="noopener noreferrer" className="gh-label">
          {linkLabel(link)} <IconExternal width={11} height={11} />
        </a>
        <div className="gh-title">{status ? status.title : loading ? 'Loading…' : session ? '' : 'Sign in to see live status'}</div>
        <div className="gh-meta">
          <StateBadge status={status} />
          {status?.detail && <span className="muted">{status.detail}</span>}
        </div>
      </div>
      <div className="gh-actions">
        {session && (
          <button className="icon-btn" aria-label="Refresh status" onClick={() => refresh(true)} disabled={loading}>
            <IconRefresh className={loading ? 'spin' : ''} />
          </button>
        )}
        <button className="icon-btn" aria-label={`Remove ${linkLabel(link)}`} onClick={() => removeGhLink(task.id, link.id)}>
          <IconX />
        </button>
      </div>
    </li>
  );
}

export function GitPanel({ task }: { task: Task }) {
  const { table, session, addGhLink, setStatus } = useStore();
  const { showToast } = useUi();
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<Suggestion[]>([]);
  const [scanning, setScanning] = useState(false);
  const repos = table.codeRepos;

  const add = (raw: string) => {
    const parsed = parseGhInput(raw, repos[0]);
    if (!parsed) {
      setError(repos.length ? 'Paste a GitHub URL, owner/repo#12, #12, a commit SHA, or branch:name.' : 'Paste a full GitHub URL. To use short forms like #12, add a code repository in the table settings first.');
      return;
    }
    if (task.gh.some((l) => sameLink(l, parsed))) {
      setError('Already linked.');
      return;
    }
    addGhLink(task.id, newLink(parsed));
    setInput('');
    setError(null);
  };

  const scan = (force: boolean) => {
    if (!session || repos.length === 0) return;
    setScanning(true);
    Promise.all(repos.map((r) => scanCached(session.token, r, force)))
      .then((all) => setFound(all.flat().filter((s) => s.seq === task.seq)))
      .catch(() => setFound([]))
      .finally(() => setScanning(false));
  };

  useEffect(() => {
    setFound([]);
    scan(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id, task.seq, session?.token, repos.join(',')]);

  const suggestions = useMemo(() => {
    const seen: Suggestion[] = [];
    for (const s of found) {
      if (task.gh.some((l) => sameLink(l, s.link))) continue;
      if (seen.some((x) => sameLink(x.link, s.link))) continue;
      seen.push(s);
    }
    return seen;
  }, [found, task.gh]);

  useStatusTick();
  const merged = task.gh.some((l) => peekStatus(l)?.state === 'merged') && task.status !== 'done';

  const copy = (text: string, what: string) => {
    void navigator.clipboard?.writeText(text).then(() => showToast(`Copied ${what}`));
  };
  const branch = branchNameFor(task.seq, task.title);

  return (
    <section className="panel" aria-labelledby="gh-h">
      <h3 id="gh-h">GitHub</h3>
      {merged && (
        <div className="callout ok">
          <span>A linked pull request is merged.</span>
          <button className="btn small" onClick={() => setStatus(task.id, 'done')}>
            Mark done
          </button>
        </div>
      )}
      {task.gh.length > 0 && (
        <ul className="gh-list">
          {task.gh.map((l) => (
            <LinkRow key={l.id} task={task} link={l} />
          ))}
        </ul>
      )}
      {suggestions.length > 0 && (
        <div className="suggest">
          <div className="suggest-h">Found in {repos.length > 1 ? 'your repos' : repos[0]} by T-{task.seq}</div>
          {suggestions.slice(0, 6).map((s) => (
            <button
              key={`${s.link.kind}${s.link.ref}`}
              className="suggest-row"
              onClick={() => addGhLink(task.id, newLink(s.link))}
              title="Link this to the task"
            >
              <span className="gh-icon">{createElement(KIND_ICON[s.link.kind])}</span>
              <span className="suggest-t">{s.title}</span>
              <span className="muted">{linkLabel({ id: '', ...s.link })}</span>
              <span className="btn small ghost">Link</span>
            </button>
          ))}
        </div>
      )}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          add(input);
        }}
      >
        <input
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setError(null);
          }}
          placeholder="Paste a PR, issue, commit or branch link"
          aria-label="Add GitHub link"
          aria-invalid={!!error}
        />
        <button className="btn" type="submit" disabled={!input.trim()}>
          Add
        </button>
      </form>
      {error && <p className="field-error">{error}</p>}
      <div className="chips-row">
        <button className="chip-btn" onClick={() => copy(branch, 'branch name')} title={branch}>
          <IconBranch width={13} height={13} /> Copy branch name
        </button>
        <button className="chip-btn" onClick={() => copy(commitPrefixFor(task.seq), 'commit prefix')}>
          <IconCopy width={13} height={13} /> Copy “{commitPrefixFor(task.seq).trim()}”
        </button>
        {session && repos.length > 0 && (
          <button className="chip-btn" onClick={() => scan(true)} disabled={scanning}>
            <IconRefresh width={13} height={13} className={scanning ? 'spin' : ''} /> Scan repos
          </button>
        )}
      </div>
      {repos.length === 0 && (
        <p className="muted small">Add a code repository in the table settings and Railbook will find branches, commits and PRs that mention T-{task.seq}.</p>
      )}
    </section>
  );
}
