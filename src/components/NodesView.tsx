import { useMemo, useState } from 'react';
import { nodeProgress, selectView } from '../lib/graph';
import { useStore } from '../store';
import { useUi } from '../ui';
import { LANE_COLORS, type NodeItem } from '../types';
import { IconPlus, IconTrash } from './Icons';

const W = 640;
const H = 420;

function layout(nodes: NodeItem[]): Map<string, { x: number; y: number }> {
  const pos = new Map<string, { x: number; y: number }>();
  const n = nodes.length;
  if (n === 1) pos.set(nodes[0].id, { x: W / 2, y: H / 2 });
  else {
    const rx = W / 2 - 90;
    const ry = H / 2 - 70;
    nodes.forEach((node, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      pos.set(node.id, { x: W / 2 + Math.cos(a) * rx, y: H / 2 + Math.sin(a) * ry });
    });
  }
  return pos;
}

export function NodesView() {
  const { table, addNode, updateNode, toggleNodeLink, deleteNode } = useStore();
  const { openDialog, setNodeFilter, setView, openDetail } = useUi();
  const [selId, setSelId] = useState<string | null>(null);
  const [name, setName] = useState('');

  const nodes = table.nodes;
  const sel = nodes.find((n) => n.id === selId) ?? null;
  const pos = useMemo(() => layout(nodes), [nodes]);
  const edges = useMemo(() => {
    const out: [string, string][] = [];
    for (const n of nodes) for (const l of n.links) if (n.id < l && pos.has(l)) out.push([n.id, l]);
    return out;
  }, [nodes, pos]);

  const selTasks = sel ? selectView(table, 'all', { nodeFilter: sel.id, includeConnected: false, search: '' }) : [];
  const selDone = sel ? table.tasks.filter((t) => t.status === 'done' && t.nodeIds.includes(sel.id)).length : 0;

  return (
    <section className="list-pane nodes-pane" aria-label="Nodes">
      <div className="list-head">
        <h1>
          Nodes <span className="count">{nodes.length}</span>
        </h1>
        <span className="grow" />
        <form
          className="row inline"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            setSelId(addNode(name));
            setName('');
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New node" aria-label="New node name" />
          <button className="btn" type="submit" disabled={!name.trim()}>
            <IconPlus /> Add
          </button>
        </form>
      </div>

      {nodes.length === 0 ? (
        <div className="empty">
          <h2>No nodes yet</h2>
          <p>Nodes group tasks, like areas of a project. Connect the ones that depend on each other. You can also type #name when you capture a task.</p>
        </div>
      ) : (
        <>
          <figure className="graph">
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Graph of ${nodes.length} nodes and how they connect`}>
              {edges.map(([a, b]) => {
                const p = pos.get(a)!;
                const q = pos.get(b)!;
                const hot = sel && (sel.id === a || sel.id === b);
                return <line key={a + b} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={`edge${hot ? ' hot' : ''}`} />;
              })}
              {nodes.map((n) => {
                const p = pos.get(n.id)!;
                const prog = nodeProgress(n, table);
                const r = 24 + Math.min(14, prog.total * 2);
                const color = LANE_COLORS[n.color % LANE_COLORS.length];
                const C = 2 * Math.PI * (r + 5);
                const isSel = sel?.id === n.id;
                return (
                  <g
                    key={n.id}
                    transform={`translate(${p.x} ${p.y})`}
                    className={`gnode${isSel ? ' sel' : ''}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${n.name}: ${prog.done} of ${prog.total} tasks done`}
                    aria-pressed={isSel}
                    onClick={() => setSelId(isSel ? null : n.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelId(isSel ? null : n.id);
                      }
                    }}
                  >
                    <circle r={r + 5} className="ring-track" />
                    <circle r={r + 5} className="ring" stroke={color} strokeDasharray={`${C * prog.ratio} ${C}`} transform="rotate(-90)" />
                    <circle r={r} fill={color} className="disc" />
                    <text className="gcount" textAnchor="middle" dy=".35em">
                      {prog.total ? `${prog.done}/${prog.total}` : '·'}
                    </text>
                    <text className="glabel" textAnchor="middle" y={r + 22}>
                      {n.name.length > 18 ? n.name.slice(0, 17) + '…' : n.name}
                    </text>
                  </g>
                );
              })}
            </svg>
            <figcaption className="muted small">Ring = share of done tasks. Select a node to rename it or connect it to others.</figcaption>
          </figure>

          {sel ? (
            <div className="inspector">
              <div className="row wrap">
                <input
                  className="name-input"
                  value={sel.name}
                  aria-label="Node name"
                  onChange={(e) => updateNode(sel.id, { name: e.target.value })}
                  onBlur={(e) => !e.target.value.trim() && updateNode(sel.id, { name: 'node' })}
                />
                <div className="swatches" role="radiogroup" aria-label="Color">
                  {LANE_COLORS.map((c, i) => (
                    <button
                      key={c}
                      role="radio"
                      aria-checked={sel.color % LANE_COLORS.length === i}
                      aria-label={`Color ${i + 1}`}
                      className={sel.color % LANE_COLORS.length === i ? 'on' : ''}
                      style={{ background: c }}
                      onClick={() => updateNode(sel.id, { color: i })}
                    />
                  ))}
                </div>
                <button
                  className="icon-btn danger"
                  aria-label="Delete node"
                  onClick={() =>
                    openDialog({
                      kind: 'confirm',
                      title: `Delete node “${sel.name}”?`,
                      body: 'Tasks keep existing, they just lose this node.',
                      confirmLabel: 'Delete node',
                      danger: true,
                      onConfirm: () => {
                        deleteNode(sel.id);
                        setSelId(null);
                      },
                    })
                  }
                >
                  <IconTrash />
                </button>
              </div>

              <h3>Connected to</h3>
              {nodes.length < 2 ? (
                <p className="muted small">Add another node to connect them.</p>
              ) : (
                <div className="chips-row">
                  {nodes
                    .filter((n) => n.id !== sel.id)
                    .map((n) => {
                      const on = sel.links.includes(n.id);
                      return (
                        <button key={n.id} className={`toggle-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggleNodeLink(sel.id, n.id)}>
                          <span className="dot" style={{ background: LANE_COLORS[n.color % LANE_COLORS.length] }} />
                          {n.name}
                        </button>
                      );
                    })}
                </div>
              )}

              <div className="panel-h">
                <h3>
                  Tasks <span className="count">{selTasks.length} open</span>
                  {selDone > 0 && <span className="count">{selDone} done</span>}
                </h3>
                <button
                  className="btn small ghost"
                  onClick={() => {
                    setNodeFilter(sel.id);
                    setView('all');
                  }}
                >
                  Open as list
                </button>
              </div>
              {selTasks.length === 0 ? (
                <p className="muted small">No open tasks here. Capture one with #{sel.name.replace(/\s+/g, '-')}.</p>
              ) : (
                <ul className="mini-tasks">
                  {selTasks.map((t) => (
                    <li key={t.id}>
                      <button
                        onClick={() => {
                          setView('all');
                          openDetail(t.id);
                        }}
                      >
                        <span className="tid">T-{t.seq}</span> {t.title}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
