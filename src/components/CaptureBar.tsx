import { useMemo, useState } from 'react';
import { parseCapture } from '../lib/capture';
import { formatDue, todayISO } from '../lib/dates';
import { useStore } from '../store';
import { useUi } from '../ui';
import { LANE_COLORS } from '../types';
import { IconPlus, IconX } from './Icons';

export function CaptureBar() {
  const { table, capture } = useStore();
  const { captureRef, view, nodeFilter, setCaptureOpen, captureOpen, openDetail, showToast } = useUi();
  const [text, setText] = useState('');
  const parsed = useMemo(() => parseCapture(text), [text]);

  const defaults = useMemo(() => {
    // Capture where you are: in Today a task gets today's date, inside a node filter it joins that node.
    const due = view === 'today' ? todayISO() : null;
    return { due, nodeId: nodeFilter };
  }, [view, nodeFilter]);

  const submit = (keepOpen: boolean) => {
    const task = capture(text, defaults);
    if (!task) return;
    setText('');
    showToast(`Added T-${task.seq}`);
    if (!keepOpen) setCaptureOpen(false);
  };

  const known = (name: string) => table.nodes.find((n) => n.name.toLowerCase() === name.toLowerCase());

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
          placeholder="Capture a task  ·  #node  @tomorrow  ^T-3  !"
          aria-label="Quick capture"
          enterKeyHint="done"
          autoComplete="off"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setText('');
              setCaptureOpen(false);
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              const t = capture(text, defaults);
              if (t) {
                setText('');
                openDetail(t.id);
              }
            }
          }}
          onBlur={() => !text && setCaptureOpen(false)}
        />
        <button type="submit" className="btn primary" disabled={!parsed.title}>
          Add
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
          {parsed.blockedBy.map((n) => {
            const t = table.tasks.find((x) => x.seq === n);
            return (
              <span key={n} className={`mini-chip${t ? '' : ' warn'}`}>
                after T-{n}
                {!t && <em> not found</em>}
              </span>
            );
          })}
          {parsed.doing && <span className="mini-chip">doing</span>}
          {!parsed.title && <span className="muted small">Add a title to save</span>}
          {parsed.title && <span className="muted small hide-narrow">Enter to add · Ctrl+Enter to add and open</span>}
        </div>
      )}
    </div>
  );
}
