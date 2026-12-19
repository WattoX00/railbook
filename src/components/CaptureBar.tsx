import { useMemo, useState } from 'react';
import { parseBulk, parseCapture } from '../lib/capture';
import { CADENCES, formatDue, todayISO } from '../lib/dates';
import { useStore } from '../store';
import { useUi } from '../ui';
import { LANE_COLORS, type Task } from '../types';
import { IconLock, IconPlus, IconX } from './Icons';

export function describeCreated(created: Task[]): string {
  if (created.length === 1) return `Added T-${created[0].seq}`;
  const first = created[0].seq;
  const last = created[created.length - 1].seq;
  return `Added ${created.length} tasks (T-${first} to T-${last})`;
}

export function CaptureBar() {
  const { table, capture, bulkAdd } = useStore();
  const { captureRef, view, nodeFilter, setCaptureOpen, captureOpen, openDetail, openDialog, showToast } = useUi();
  const [text, setText] = useState('');
  const parsed = useMemo(() => parseCapture(text), [text]);

  const defaults = useMemo(() => {
    // Capture where you are: in Today a task gets today's date, inside a node filter it joins that node.
    const due = view === 'today' ? todayISO() : null;
    return { due, nodeId: nodeFilter };
  }, [view, nodeFilter]);

  const submit = (keepOpen: boolean, openFirst = false) => {
    const created = capture(text, defaults);
    if (!created.length) return;
    setText('');
    showToast(describeCreated(created));
    if (openFirst) openDetail(created[0].id);
    else if (!keepOpen) setCaptureOpen(false);
  };

  const known = (name: string) => table.nodes.find((n) => n.name.toLowerCase() === name.toLowerCase());
  const cadence = CADENCES.find((c) => c.id === parsed.cadence);

  return (
    <div className={`capture${captureOpen ? ' open' : ''}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(true);
        }}
      >
        <span className="capture-plus">
          <IconPlus />
        </span>
        <input
          ref={captureRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Capture a task  ·  #node  @tomorrow  ^T-3  *5  !"
          aria-label="Quick capture"
          enterKeyHint="done"
          autoComplete="off"
          onPaste={(e) => {
            // Several pasted lines (for example from a chatbot) become one task per line.
            const pasted = e.clipboardData.getData('text');
            if (parseBulk(pasted).length < 2) return;
            e.preventDefault();
            const created = bulkAdd(pasted, defaults);
            if (created.length) showToast(describeCreated(created));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setText('');
              setCaptureOpen(false);
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              submit(true, true);
            }
          }}
          onBlur={() => !text && setCaptureOpen(false)}
        />
        <button type="button" className="btn small ghost hide-narrow" onClick={() => openDialog({ kind: 'bulk' })} title="Add many tasks from a list">
          Bulk add
        </button>
        <button type="submit" className="btn primary" disabled={!parsed.title}>
          {parsed.repeat > 1 ? `Add ${parsed.repeat}` : 'Add'}
        </button>
        <button type="button" className="icon-btn only-narrow" aria-label="Close capture" onClick={() => setCaptureOpen(false)}>
          <IconX />
        </button>
      </form>
      {text.trim() && (
        <div className="capture-preview" aria-live="polite">
          {parsed.nodes.map((n) => {
            const k = known(n);
            return (
              <span key={n} className="mini-chip">
                <span className="dot" style={{ background: k ? LANE_COLORS[k.color % LANE_COLORS.length] : 'var(--muted)' }} />
                {n}
                {!k && <em> new</em>}
              </span>
            );
          })}
          {parsed.due && <span className="due due-soon">{formatDue(parsed.due).label}</span>}
          {parsed.repeat > 1 && (
            <span className="mini-chip">
              {parsed.repeat} copies{parsed.cadence !== 'none' && cadence ? `, ${cadence.label.toLowerCase()}` : ''}
              {parsed.cadence !== 'none' && !parsed.due && !defaults.due ? <em> add @date to set the first day</em> : null}
            </span>
          )}
          {parsed.blockedBy.map((n) => {
            const t = table.tasks.find((x) => x.seq === n);
            return (
              <span key={n} className={`mini-chip${t ? '' : ' warn'}`}>
                after T-{n}
                {!t && <em> not found</em>}
              </span>
            );
          })}
          {parsed.afterPrev && (
            <span className="mini-chip">
              <IconLock width={11} height={11} /> {parsed.repeat > 1 ? 'each waits for the one before' : 'waits for the latest task'}
            </span>
          )}
          {parsed.doing && <span className="mini-chip">doing</span>}
          {!parsed.title && <span className="muted small">Add a title to save</span>}
          {parsed.title && <span className="muted small hide-narrow">Enter to add · Ctrl+Enter to add and open</span>}
        </div>
      )}
    </div>
  );
}
