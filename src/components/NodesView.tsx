import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { nodeProgress, selectView } from '../lib/graph';
import { clamp } from '../lib/util';
import { useStore } from '../store';
import { useUi } from '../ui';
import { LANE_COLORS, type NodeItem } from '../types';
import { IconPlus, IconTrash } from './Icons';

const W = 640;
const H = 420;
const PAD_X = 40;
const PAD_TOP = 40;
const PAD_BOTTOM = 52; // room for the label under a node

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
  const { table, addNode, updateNode, toggleNodeLink, deleteNode, setNodePositions, resetNodeLayout } = useStore();
  const { openDialog, setNodeFilter, setView, openDetail } = useUi();
  const [selId, setSelId] = useState<string | null>(null);
  const [name, setName] = useState('');

  const nodes = table.nodes;
  const sel = nodes.find((n) => n.id === selId) ?? null;
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const dragRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const gesture = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);

  const auto = useMemo(() => layout(nodes), [nodes]);
  // a node uses its saved spot, or the automatic circle slot until it is first moved
  const pos = useMemo(() => {
    const m = new Map<string, { x: number; y: number }>();
    for (const n of nodes) {
      const a = auto.get(n.id)!;
      m.set(n.id, drag?.id === n.id ? { x: drag.x, y: drag.y } : { x: n.x ?? a.x, y: n.y ?? a.y });
    }
    return m;
  }, [nodes, auto, drag]);
  const customLayout = nodes.some((n) => n.x !== undefined);

  const place = (x: number, y: number) => ({ x: clamp(x, PAD_X, W - PAD_X), y: clamp(y, PAD_TOP, H - PAD_BOTTOM) });

  /** Saves a new spot for one node. The other nodes are pinned where they are, so adding a node later does not reshuffle them. */
  const commit = (id: string, x: number, y: number) => {
    const all: Record<string, { x: number; y: number }> = {};
    for (const n of nodes) {
      if (n.id === id) all[id] = { x, y };
      else if (n.x === undefined) all[n.id] = auto.get(n.id)!;
    }
    setNodePositions(all);
  };

  const toSvg = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM()!.inverse());
  };

  const onDown = (e: PointerEvent<SVGGElement>, id: string) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toSvg(e);
    const cur = pos.get(id)!;
    gesture.current = { id, sx: e.clientX, sy: e.clientY, ox: cur.x - p.x, oy: cur.y - p.y, moved: false };
  };
  const onMove = (e: PointerEvent<SVGGElement>) => {
    const g = gesture.current;
    if (!g) return;
    if (!g.moved) {
      if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 5) return; // a tap, not a drag
      g.moved = true;
      setSelId(g.id);
    }
    const p = toSvg(e);
    const next = { id: g.id, ...place(p.x + g.ox, p.y + g.oy) };
    dragRef.current = next;
    setDrag(next);
  };
  const onUp = (id: string) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.moved && dragRef.current) commit(id, dragRef.current.x, dragRef.current.y);
    else setSelId((cur) => (cur === id ? null : id));
    dragRef.current = null;
    setDrag(null);
  };
  const onKey = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelId((cur) => (cur === id ? null : id));
      return;
    }
    const step = e.shiftKey ? 40 : 12;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    const cur = pos.get(id)!;
    const next = place(cur.x + d[0], cur.y + d[1]);
    commit(id, next.x, next.y);
  };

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
        {customLayout && (
          <button className="btn small ghost" onClick={resetNodeLayout} title="Put the nodes back in an even circle">
            Reset layout
          </button>
        )}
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
            <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Graph of ${nodes.length} nodes and how they connect`}>
              {edges.map(([a, b]) => {
                const p = pos.get(a)!;
                const q = pos.get(b)!;
                const hot = sel && (sel.id === a || sel.id === b);
                return <line key={a + b} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={`edge${hot ? ' hot' : ''}`} />;
              })}
              {[...nodes]
                .sort((a, b) => Number(a.id === (drag?.id ?? sel?.id)) - Number(b.id === (drag?.id ?? sel?.id)))
                .map((n) => {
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
                    className={`gnode${isSel ? ' sel' : ''}${drag?.id === n.id ? ' dragging' : ''}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${n.name}: ${prog.done} of ${prog.total} tasks done. Arrow keys move it.`}
                    aria-pressed={isSel}
                    onPointerDown={(e) => onDown(e, n.id)}
                    onPointerMove={onMove}
                    onPointerUp={() => onUp(n.id)}
                    onPointerCancel={() => {
                      gesture.current = null;
                      dragRef.current = null;
                      setDrag(null);
                    }}
                    onKeyDown={(e) => onKey(e, n.id)}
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
            <figcaption className="muted small">
              Drag a node to move it, or focus it and use the arrow keys (Shift for bigger steps). The ring shows how many of its tasks are done. Select a node to rename it or connect it to others.
            </figcaption>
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
