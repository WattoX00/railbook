import { useEffect, useMemo, useState } from 'react';
import { addDays, formatDue, todayISO } from '../lib/dates';
import { blocking, isBlocked, taskMap, taskProgress, wouldCycle } from '../lib/graph';
import { relTime } from '../lib/util';
import { useStore } from '../store';
import { useUi } from '../ui';
import { LANE_COLORS, type Status, type Task } from '../types';
import { GitPanel } from './GitPanel';
import { IconBack, IconCopy, IconLock, IconNote, IconTrash, IconX } from './Icons';
import { MarkdownEditor, MarkdownView } from './Markdown';
import { Picker } from './Picker';
import { StatusDot } from './TaskList';

const STATUSES: { id: Status; label: string }[] = [
  { id: 'todo', label: 'To do' },
  { id: 'doing', label: 'Doing' },
  { id: 'done', label: 'Done' },
];

export function TaskDetail({ task }: { task: Task }) {
  const { table, updateTask, setStatus, deleteTask, toggleBlocker, addNode, addNote, deleteNote } = useStore();
  const { closeDetail, openDetail, openDialog, descRef, showToast, select } = useUi();
  const [editing, setEditing] = useState(task.body.trim() === '');
  const [note, setNote] = useState('');
  const byId = useMemo(() => taskMap(table), [table]);
  const blocked = isBlocked(task, byId);
  const prog = taskProgress(task);
  const today = todayISO();
  const blockers = task.blockedBy.map((id) => byId.get(id)).filter((t): t is Task => !!t);
  const dependents = blocking(task, table);

  useEffect(() => {
    setEditing(task.body.trim() === '');
    setNote('');
    // only when switching tasks, not on every keystroke
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  const setDue = (due: string | null) => updateTask(task.id, { due });

  const blockerOptions = table.tasks
    .filter((t) => t.id !== task.id && !task.blockedBy.includes(t.id))
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || b.seq - a.seq)
    .map((t) => {
      const cycle = wouldCycle(table.tasks, task.id, t.id);
      return {
        id: t.id,
        label: `T-${t.seq}  ${t.title}`,
        hint: cycle ? 'would loop back' : t.status === 'done' ? 'done' : undefined,
        disabled: cycle,
      };
    });

  const nodeOptions = table.nodes
    .filter((n) => !task.nodeIds.includes(n.id))
    .map((n) => ({ id: n.id, label: n.name, lead: <span className="dot" style={{ background: LANE_COLORS[n.color % LANE_COLORS.length] }} /> }));

  return (
    <div className="detail" role="region" aria-label={`Task T-${task.seq}`}>
      <header className="detail-head">
        <button className="icon-btn only-narrow" onClick={closeDetail} aria-label="Back to list">
          <IconBack />
        </button>
        <span className="tid">T-{task.seq}</span>
        {blocked && (
          <span className="badge st-blocked">
            <IconLock width={11} height={11} /> Blocked
          </span>
        )}
        <span className="grow" />
        <button className="btn small ghost" onClick={() => openDialog({ kind: 'repeat', taskId: task.id })} title="Make copies of this task (r)">
          <IconCopy width={14} height={14} /> Repeat
        </button>
        <button
          className="icon-btn danger"
          aria-label="Delete task"
          onClick={() =>
            openDialog({
              kind: 'confirm',
              title: `Delete T-${task.seq}?`,
              body: `“${task.title}” and its notes will be removed. This can be undone only by not saving to GitHub.`,
              confirmLabel: 'Delete task',
              danger: true,
              onConfirm: () => {
                deleteTask(task.id);
                select(null);
                closeDetail();
              },
            })
          }
        >
          <IconTrash />
        </button>
        <button className="icon-btn only-wide" onClick={closeDetail} aria-label="Close panel">
          <IconX />
        </button>
      </header>

      <div className="detail-body">
        <textarea
          className="title-input"
          value={task.title}
          rows={1}
          aria-label="Title"
          onChange={(e) => updateTask(task.id, { title: e.target.value.replace(/\n/g, ' ') })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              (e.target as HTMLTextAreaElement).blur();
            }
          }}
          ref={(el) => {
            if (el) {
              el.style.height = 'auto';
              el.style.height = `${el.scrollHeight}px`;
            }
          }}
        />

        <div className="seg" role="radiogroup" aria-label="Status">
          {STATUSES.map((s) => (
            <button key={s.id} role="radio" aria-checked={task.status === s.id} className={task.status === s.id ? 'on' : ''} onClick={() => setStatus(task.id, s.id)}>
              {s.label}
            </button>
          ))}
        </div>

        <div className="progress" aria-label={`Progress ${Math.round(prog.ratio * 100)}%`}>
          <div className="bar">
            <span style={{ width: `${prog.ratio * 100}%` }} />
          </div>
          <span className="muted small">{prog.total > 1 ? `${prog.done} of ${prog.total} checklist items` : `${Math.round(prog.ratio * 100)}%`}</span>
        </div>

        <section className="panel">
          <h3>Due</h3>
          <div className="row wrap">
            <input type="date" value={task.due ?? ''} onChange={(e) => setDue(e.target.value || null)} aria-label="Due date" />
            <button className="chip-btn" onClick={() => setDue(today)}>
              Today
            </button>
            <button className="chip-btn" onClick={() => setDue(addDays(today, 1))}>
              Tomorrow
            </button>
            <button className="chip-btn" onClick={() => setDue(addDays(today, 7))}>
              Next week
            </button>
            {task.due && (
              <>
                <span className={`due due-${formatDue(task.due, today).tone}`}>{formatDue(task.due, today).label}</span>
                <button className="chip-btn" onClick={() => setDue(null)}>
                  Clear
                </button>
              </>
            )}
          </div>
        </section>

        <section className="panel">
          <h3>Nodes</h3>
          <div className="chips-row">
            {task.nodeIds.map((id) => {
              const n = table.nodes.find((x) => x.id === id);
              if (!n) return null;
              return (
                <span key={id} className="node-chip">
                  <span className="dot" style={{ background: LANE_COLORS[n.color % LANE_COLORS.length] }} />
                  {n.name}
                  <button aria-label={`Remove ${n.name}`} onClick={() => updateTask(task.id, { nodeIds: task.nodeIds.filter((x) => x !== id) })}>
                    <IconX width={11} height={11} />
                  </button>
                </span>
              );
            })}
          </div>
          <Picker
            ariaLabel="Add node"
            placeholder={table.nodes.length ? 'Add to a node…' : 'Name a node to create it'}
            options={nodeOptions}
            onPick={(id) => updateTask(task.id, { nodeIds: [...task.nodeIds, id] })}
            onCreate={(name) => {
              const id = addNode(name);
              updateTask(task.id, { nodeIds: [...task.nodeIds, id] });
            }}
            createLabel={(t) => `Create node “${t}”`}
          />
        </section>

        <section className="panel">
          <div className="panel-h">
            <h3>Description</h3>
            <button className="btn small ghost" onClick={() => setEditing((e) => !e)}>
              {editing ? 'Preview' : 'Edit'}
            </button>
          </div>
          {editing ? (
            <MarkdownEditor
              ref={descRef}
              value={task.body}
              onChange={(v) => updateTask(task.id, { body: v })}
              onDone={() => setEditing(false)}
              placeholder={'Notes, a checklist, a code snippet…\n\n- [ ] first step\n- [ ] second step'}
            />
          ) : task.body.trim() ? (
            <div onDoubleClick={() => setEditing(true)}>
              <MarkdownView source={task.body} onChange={(v) => updateTask(task.id, { body: v })} />
            </div>
          ) : (
            <button className="empty-inline" onClick={() => setEditing(true)}>
              Add a description
            </button>
          )}
        </section>

        <section className="panel">
          <h3>Dependencies</h3>
          <div className="dep-group">
            <div className="muted small">Blocked by</div>
            {blockers.length === 0 && <div className="muted small">Nothing. This task can start now.</div>}
            <ul className="dep-list">
              {blockers.map((b) => (
                <li key={b.id}>
                  <button className="dep-link" onClick={() => openDetail(b.id)}>
                    <StatusDot task={b} blocked={false} small />
                    <span className="tid">T-{b.seq}</span>
                    <span className={b.status === 'done' ? 'done-text' : ''}>{b.title}</span>
                  </button>
                  <button className="icon-btn" aria-label={`Remove blocker T-${b.seq}`} onClick={() => toggleBlocker(task.id, b.id)}>
                    <IconX />
                  </button>
                </li>
              ))}
            </ul>
            <Picker
              ariaLabel="Add blocker"
              placeholder="Add a task that must finish first…"
              options={blockerOptions}
              onPick={(id) => {
                if (!toggleBlocker(task.id, id)) showToast('That would create a loop.');
              }}
            />
          </div>
          {dependents.length > 0 && (
            <div className="dep-group">
              <div className="muted small">Blocking</div>
              <ul className="dep-list">
                {dependents.map((d) => (
                  <li key={d.id}>
                    <button className="dep-link" onClick={() => openDetail(d.id)}>
                      <StatusDot task={d} blocked={false} small />
                      <span className="tid">T-{d.seq}</span>
                      <span className={d.status === 'done' ? 'done-text' : ''}>{d.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <GitPanel task={task} />

        <section className="panel">
          <h3>
            <IconNote width={14} height={14} /> Quick notes
          </h3>
          <ul className="notes">
            {task.notes.map((n) => (
              <li key={n.id}>
                <p>{n.text}</p>
                <div className="note-meta">
                  <time title={new Date(n.at).toLocaleString()}>{relTime(n.at)}</time>
                  <button className="link-btn" onClick={() => deleteNote(task.id, n.id)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              addNote(task.id, note);
              setNote('');
            }}
          >
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Jot something down, press Enter" aria-label="Add a note" />
            <button className="btn" type="submit" disabled={!note.trim()}>
              Add
            </button>
          </form>
        </section>

        <footer className="detail-foot muted small">
          Created {new Date(task.createdAt).toLocaleDateString()} · Edited {relTime(task.updatedAt)}
          {task.doneAt ? ` · Done ${relTime(task.doneAt)}` : ''}
        </footer>
      </div>
    </div>
  );
}
