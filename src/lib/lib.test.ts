import { describe, expect, it } from 'vitest';
import type { Table, Task } from '../types';
import { parseBulk, parseCapture } from './capture';
import { addDays, dueAt, parseDateWord } from './dates';
import { applyBulk, applyCapture, repeatTask, repeatTitle, resetChecklist, stripNumber } from './create';
import { parseGhInput, findSeqs, sameLink } from './github';
import { chainRows, searchTable, selectView, wouldCycle, isBlocked, taskMap, taskProgress } from './graph';
import { checklistCounts, toggleChecklistItem } from './md';
import { mergeTable, mergeWorkspace } from './merge';
import { commitMessage } from './sync';
import { canon } from './util';

const T0 = 1_700_000_000_000;

function task(over: Partial<Task> & { id: string; seq: number }): Task {
  return {
    title: `task ${over.seq}`,
    body: '',
    status: 'todo',
    nodeIds: [],
    due: null,
    blockedBy: [],
    gh: [],
    notes: [],
    createdAt: T0 + over.seq,
    updatedAt: T0,
    doneAt: null,
    ...over,
  };
}

function table(over: Partial<Table> = {}): Table {
  return { id: 't1', name: 'P', codeRepos: [], nextSeq: 1, nodes: [], tasks: [], tombstones: {}, createdAt: T0, updatedAt: T0, ...over };
}

describe('dates', () => {
  const today = '2026-12-18'; // a Friday
  it('parses quick words', () => {
    expect(parseDateWord('today', today)).toBe('2026-12-18');
    expect(parseDateWord('tomorrow', today)).toBe('2026-12-19');
    expect(parseDateWord('+3d', today)).toBe('2026-12-21');
    expect(parseDateWord('+2w', today)).toBe('2027-01-01');
    expect(parseDateWord('mon', today)).toBe('2026-12-21');
    expect(parseDateWord('friday', today)).toBe('2026-12-25');
    expect(parseDateWord('12-24', today)).toBe('2026-12-24');
    expect(parseDateWord('01-05', today)).toBe('2027-01-05');
    expect(parseDateWord('2026-02-30', today)).toBeNull();
    expect(parseDateWord('soon', today)).toBeNull();
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('capture', () => {
  const today = '2026-12-18';
  it('extracts nodes, date, blockers and doing', () => {
    const c = parseCapture('Fix login redirect #auth #web @tomorrow ^T-12 !', today);
    expect(c).toEqual({ title: 'Fix login redirect', nodes: ['auth', 'web'], due: '2026-12-19', blockedBy: [12], afterPrev: false, doing: true, repeat: 1, cadence: 'none' });
  });
  it('keeps unparseable tokens in the title', () => {
    const c = parseCapture('email @bob about #1 priority @whenever', today);
    expect(c.title).toBe('email @bob about #1 priority @whenever');
    expect(c.nodes).toEqual([]);
    expect(c.due).toBeNull();
  });
});

describe('markdown checklists', () => {
  const md = '- [x] a\n- [ ] b\n\n```\n- [ ] not real\n```\n\n1. [ ] c';
  it('counts items outside code fences', () => {
    expect(checklistCounts(md)).toEqual({ done: 1, total: 3 });
  });
  it('toggles the nth item in the source', () => {
    expect(toggleChecklistItem(md, 1)).toContain('- [x] b');
    expect(toggleChecklistItem(md, 2)).toContain('1. [x] c');
    expect(toggleChecklistItem(md, 0)).toContain('- [ ] a');
    expect(toggleChecklistItem(md, 1)).toContain('- [ ] not real');
  });
});

describe('dependencies and views', () => {
  const a = task({ id: 'a', seq: 1 });
  const b = task({ id: 'b', seq: 2, blockedBy: ['a'] });
  const c = task({ id: 'c', seq: 3, blockedBy: ['b'] });
  it('detects cycles', () => {
    expect(wouldCycle([a, b, c], 'a', 'c')).toBe(true);
    expect(wouldCycle([a, b, c], 'c', 'a')).toBe(false);
    expect(wouldCycle([a, b, c], 'a', 'a')).toBe(true);
  });
  it('blocked until the blocker is done', () => {
    const t = table({ tasks: [a, b] });
    expect(isBlocked(b, taskMap(t))).toBe(true);
    const t2 = table({ tasks: [{ ...a, status: 'done' }, b] });
    expect(isBlocked(b, taskMap(t2))).toBe(false);
  });
  it('sorts tasks into today / upcoming / backlog', () => {
    const today = '2026-12-18';
    const t = table({
      tasks: [
        task({ id: '1', seq: 1, due: '2026-12-17' }),
        task({ id: '2', seq: 2, due: today }),
        task({ id: '3', seq: 3, due: '2026-12-20' }),
        task({ id: '4', seq: 4 }),
        task({ id: '5', seq: 5, status: 'doing' }),
        task({ id: '6', seq: 6, status: 'done', due: today, doneAt: T0 }),
      ],
    });
    const o = { nodeFilter: null, includeConnected: false, search: '', today };
    expect(selectView(t, 'today', o).map((x) => x.id)).toEqual(['5', '1', '2']);
    expect(selectView(t, 'upcoming', o).map((x) => x.id)).toEqual(['3']);
    expect(selectView(t, 'backlog', o).map((x) => x.id)).toEqual(['4']);
    expect(selectView(t, 'done', o).map((x) => x.id)).toEqual(['6']);
  });
  it('uses checklist progress when present', () => {
    expect(taskProgress(task({ id: 'x', seq: 1, body: '- [x] a\n- [ ] b' })).ratio).toBe(0.5);
    expect(taskProgress(task({ id: 'x', seq: 1, status: 'done' })).ratio).toBe(1);
  });
});

describe('github links', () => {
  it('parses URLs and short forms', () => {
    expect(parseGhInput('https://github.com/acme/app/pull/12/files', undefined)).toEqual({ kind: 'pr', repo: 'acme/app', ref: '12' });
    expect(parseGhInput('https://github.com/acme/app/commit/ABCDEF1234', undefined)).toEqual({ kind: 'commit', repo: 'acme/app', ref: 'abcdef1234' });
    expect(parseGhInput('https://github.com/acme/app/tree/feature/t-4-login', undefined)).toEqual({ kind: 'branch', repo: 'acme/app', ref: 'feature/t-4-login' });
    expect(parseGhInput('#7', 'acme/app')).toEqual({ kind: 'issue', repo: 'acme/app', ref: '7' });
    expect(parseGhInput('#7', undefined)).toBeNull();
    expect(parseGhInput('branch:fix/x', 'acme/app')).toEqual({ kind: 'branch', repo: 'acme/app', ref: 'fix/x' });
    expect(parseGhInput('nonsense', 'acme/app')).toBeNull();
  });
  it('finds T-numbers in refs and messages', () => {
    expect(findSeqs('t-42-fix-login')).toEqual([42]);
    expect(findSeqs('feature/T7 and T-9: done')).toEqual([7, 9]);
    expect(findSeqs('hot-shirt 5')).toEqual([]);
  });
  it('treats pr and issue refs as the same thing', () => {
    expect(sameLink({ kind: 'pr', repo: 'a/b', ref: '1' }, { kind: 'issue', repo: 'A/B', ref: '1' })).toBe(true);
    expect(sameLink({ kind: 'commit', repo: 'a/b', ref: 'abcdef1' }, { kind: 'commit', repo: 'a/b', ref: 'abcdef1234' })).toBe(true);
  });
});

describe('merge', () => {
  it('keeps the newer copy of a task and unions the rest', () => {
    const l = table({ tasks: [task({ id: 'a', seq: 1, title: 'local', updatedAt: T0 + 10 }), task({ id: 'l', seq: 2 })], nextSeq: 3 });
    const r = table({ tasks: [task({ id: 'a', seq: 1, title: 'remote', updatedAt: T0 + 5 }), task({ id: 'r', seq: 3 })], nextSeq: 4 });
    const m = mergeTable(l, r);
    expect(m.tasks.map((t) => [t.id, t.title])).toEqual([
      ['a', 'local'],
      ['l', 'task 2'],
      ['r', 'task 3'],
    ]);
    expect(m.nextSeq).toBe(4);
  });
  it('renumbers colliding T-numbers', () => {
    const l = table({ tasks: [task({ id: 'x', seq: 5, createdAt: T0 + 1 })], nextSeq: 6 });
    const r = table({ tasks: [task({ id: 'y', seq: 5, createdAt: T0 + 2 })], nextSeq: 6 });
    const m = mergeTable(l, r);
    expect(new Set(m.tasks.map((t) => t.seq)).size).toBe(2);
    expect(m.tasks.find((t) => t.id === 'x')!.seq).toBe(5);
    expect(m.nextSeq).toBeGreaterThan(6);
  });
  it('honours deletions made after the last edit, and cleans references', () => {
    const l = table({ tasks: [task({ id: 'b', seq: 2, blockedBy: ['a'], updatedAt: T0 })], tombstones: { a: T0 + 50 } });
    const r = table({ tasks: [task({ id: 'a', seq: 1, updatedAt: T0 + 10 })] });
    const m = mergeTable(l, r);
    expect(m.tasks.map((t) => t.id)).toEqual(['b']);
    expect(m.tasks[0].blockedBy).toEqual([]);
  });
  it('an edit after a deletion resurrects the task', () => {
    const l = table({ tombstones: { a: T0 + 5 } });
    const r = table({ tasks: [task({ id: 'a', seq: 1, updatedAt: T0 + 9 })] });
    expect(mergeTable(l, r).tasks).toHaveLength(1);
  });
  it('drops a locally deleted table only if the remote did not change', () => {
    const remote = table({ id: 'gone' });
    const saved = { gone: canon(remote) };
    expect(mergeWorkspace({ local: [], remote: [remote], saved })).toHaveLength(0);
    const changed = { ...remote, name: 'edited elsewhere' };
    expect(mergeWorkspace({ local: [], remote: [changed], saved })).toHaveLength(1);
    // a table that is new on the remote is added
    expect(mergeWorkspace({ local: [], remote: [table({ id: 'new' })], saved })).toHaveLength(1);
  });
});

describe('commit message', () => {
  it('summarises what changed', () => {
    const prev = table({ tasks: [task({ id: 'a', seq: 1 }), task({ id: 'b', seq: 2 })] });
    const next = table({
      tasks: [task({ id: 'a', seq: 1, status: 'done', updatedAt: T0 + 1 }), task({ id: 'b', seq: 2, title: 'changed', updatedAt: T0 + 1 }), task({ id: 'c', seq: 3 })],
    });
    expect(commitMessage([{ name: 'P', prev, next }], [])).toBe('railbook: P: +1 task, 1 done, 1 edited');
  });
});

describe('repeat dates', () => {
  it('steps daily, weekly, weekdays and monthly', () => {
    expect(dueAt('2026-12-30', 'daily', 3)).toBe('2027-01-02');
    expect(dueAt('2026-12-18', 'weekly', 2)).toBe('2027-01-01');
    expect(dueAt(null, 'daily', 2)).toBeNull();
    expect(dueAt('2026-12-18', 'none', 5)).toBe('2026-12-18');
    // Fri 18 Dec: next weekdays are Mon 21, Tue 22 ...
    expect(dueAt('2026-12-18', 'weekdays', 0)).toBe('2026-12-18');
    expect(dueAt('2026-12-18', 'weekdays', 1)).toBe('2026-12-21');
    expect(dueAt('2026-12-18', 'weekdays', 6)).toBe('2026-12-28');
    // a weekend start moves to Monday
    expect(dueAt('2026-12-19', 'weekdays', 0)).toBe('2026-12-21');
    // month ends do not drift
    expect(dueAt('2027-01-31', 'monthly', 1)).toBe('2027-02-28');
    expect(dueAt('2027-01-31', 'monthly', 2)).toBe('2027-03-31');
  });
});

describe('repeat capture', () => {
  const today = '2026-12-18';
  it('parses *N, ~cadence and ^^', () => {
    const c = parseCapture('Daily review *30 ~daily @today ^^', today);
    expect(c).toMatchObject({ title: 'Daily review', repeat: 30, cadence: 'daily', due: today, afterPrev: true });
    expect(parseCapture('cost is *3x or ~soon', today).title).toBe('cost is *3x or ~soon');
    expect(parseCapture('x *9999', today).repeat).toBe(200);
  });
  it('titles the copies', () => {
    expect(repeatTitle('Daily review', 3, 30)).toBe('Daily review (3/30)');
    expect(repeatTitle('Day {n} of {total}', 3, 30)).toBe('Day 3 of 30');
    expect(repeatTitle('Copy', 2, null)).toBe('Copy (2)');
    expect(resetChecklist('- [x] a\n  1. [X] b\n- [ ] c\n`[x]` stays')).toBe('- [ ] a\n  1. [ ] b\n- [ ] c\n`[x]` stays');
  });
  it('does not stack numbers when repeating a numbered copy', () => {
    expect(stripNumber('Daily review (3/30)')).toBe('Daily review');
    expect(stripNumber('Stretch (2)')).toBe('Stretch');
    expect(stripNumber('Plan (draft)')).toBe('Plan (draft)');
    expect(stripNumber('(5)')).toBe('(5)');
    const src = task({ id: 's', seq: 1, title: 'Daily review (1/30)' });
    const r = repeatTask(table({ nextSeq: 2, tasks: [src] }), 's', { count: 2, cadence: 'none', start: null, numbered: true, lock: false }, T0)!;
    expect(r.created.map((x) => x.title)).toEqual(['Daily review (2)', 'Daily review (3)']);
  });
  it('creates 30 daily copies with bumped numbers and dates', () => {
    const t = table({ nextSeq: 4, tasks: [task({ id: 'a', seq: 3 })] });
    const r = applyCapture(t, 'Daily review #ops *30 ~daily @2026-12-18', {}, '- [ ] check inbox', T0)!;
    expect(r.created).toHaveLength(30);
    expect(r.created[0]).toMatchObject({ seq: 4, title: 'Daily review (1/30)', due: '2026-12-18', body: '- [ ] check inbox' });
    expect(r.created[29]).toMatchObject({ seq: 33, title: 'Daily review (30/30)', due: '2027-01-16' });
    expect(r.table.nextSeq).toBe(34);
    expect(r.table.nodes.map((n) => n.name)).toEqual(['ops']);
    expect(r.created.every((x) => x.blockedBy.length === 0)).toBe(true);
  });
  it('^^ locks each copy behind the one before, the first behind the latest task', () => {
    const t = table({ nextSeq: 4, tasks: [task({ id: 'a', seq: 3 })] });
    const r = applyCapture(t, 'Step {n} *3 ^^', {}, '', T0)!;
    expect(r.created[0].blockedBy).toEqual(['a']);
    expect(r.created[1].blockedBy).toEqual([r.created[0].id]);
    expect(r.created[2].blockedBy).toEqual([r.created[1].id]);
    expect(r.created.map((x) => x.title)).toEqual(['Step 1', 'Step 2', 'Step 3']);
  });
  it('repeats an existing task, with its description reset and an optional lock', () => {
    const src = task({ id: 's', seq: 1, title: 'Stretch', body: '- [x] neck\n- [x] back', nodeIds: ['n1'], due: '2026-12-18' });
    const t = table({ nextSeq: 2, tasks: [src] });
    const r = repeatTask(t, 's', { count: 3, cadence: 'daily', start: '2026-12-19', numbered: true, lock: true }, T0)!;
    expect(r.created.map((x) => [x.seq, x.title, x.due])).toEqual([
      [2, 'Stretch (2)', '2026-12-19'],
      [3, 'Stretch (3)', '2026-12-20'],
      [4, 'Stretch (4)', '2026-12-21'],
    ]);
    expect(r.created[0].body).toBe('- [ ] neck\n- [ ] back');
    expect(r.created[0].nodeIds).toEqual(['n1']);
    expect(r.created[0].blockedBy).toEqual(['s']);
    expect(r.created[2].blockedBy).toEqual([r.created[1].id]);
    const free = repeatTask(t, 's', { count: 2, cadence: 'none', start: null, numbered: false, lock: false }, T0)!;
    expect(free.created.every((x) => x.blockedBy.length === 0 && x.title === 'Stretch' && x.due === null)).toBe(true);
  });
});

describe('bulk add', () => {
  const text = `# Release plan
- Write changelog #docs @tomorrow
  - [ ] list features
  - [ ] list fixes

  Remember the breaking change.
2. Tag the release ^^ !
- [ ] Announce #docs ^^

Backups *3 ~weekly @2026-12-21`;
  it('splits lines and attaches indented lines as the description', () => {
    const rows = parseBulk(text);
    expect(rows.map((r) => r.line)).toEqual(['Write changelog #docs @tomorrow', 'Tag the release ^^ !', 'Announce #docs ^^', 'Backups *3 ~weekly @2026-12-21']);
    expect(rows[0].body).toBe('- [ ] list features\n- [ ] list fixes\n\nRemember the breaking change.');
    expect(rows[1].body).toBe('');
  });
  it('lets later lines refer to earlier ones', () => {
    const r = applyBulk(table(), text, {}, T0);
    expect(r.created.map((t) => [t.seq, t.title])).toEqual([
      [1, 'Write changelog'],
      [2, 'Tag the release'],
      [3, 'Announce'],
      [4, 'Backups (1/3)'],
      [5, 'Backups (2/3)'],
      [6, 'Backups (3/3)'],
    ]);
    expect(r.created[1].blockedBy).toEqual([r.created[0].id]);
    expect(r.created[1].status).toBe('doing');
    expect(r.created[2].blockedBy).toEqual([r.created[1].id]);
    expect(r.created[5].due).toBe('2027-01-04');
    expect(r.table.nodes.map((n) => n.name)).toEqual(['docs']);
  });
});

describe('All open ordering', () => {
  const today = '2026-12-18';
  it('sorts by due date and keeps a blocked task under its blocker', () => {
    const t = table({
      tasks: [
        task({ id: 'a', seq: 1, due: '2026-12-25' }),
        task({ id: 'b', seq: 2, due: '2026-12-20' }),
        task({ id: 'c', seq: 3, due: '2026-12-19', blockedBy: ['a'] }), // due early but waits for a
        task({ id: 'd', seq: 4 }),
        task({ id: 'e', seq: 5, blockedBy: ['c'] }),
        task({ id: 'f', seq: 6, due: '2026-12-10' }),
      ],
    });
    const rows = chainRows(t.tasks, taskMap(t), today);
    // the a -> c -> e chain sorts by its earliest date (19th), so before b (20th)
    expect(rows.map((r) => r.task.id)).toEqual(['f', 'a', 'c', 'e', 'b', 'd']);
    expect(rows.map((r) => r.group)).toEqual(['overdue', 'week', 'week', 'week', 'week', 'none']);
    const flags = Object.fromEntries(rows.map((r) => [r.task.id, [r.joinUp, r.joinDown]]));
    expect(flags).toMatchObject({ a: [false, true], c: [true, true], e: [true, false], b: [false, false] });
  });
  it('ignores finished blockers and blockers that are not in the list', () => {
    const t = table({
      tasks: [task({ id: 'a', seq: 1, status: 'done' }), task({ id: 'b', seq: 2, blockedBy: ['a'], due: '2026-12-19' }), task({ id: 'c', seq: 3, blockedBy: ['zzz'] })],
    });
    const open = t.tasks.filter((x) => x.status !== 'done');
    const rows = chainRows(open, taskMap(t), today);
    expect(rows.every((r) => !r.joinUp && !r.branch)).toBe(true);
  });
  it('puts a second child of a branch slightly apart', () => {
    const t = table({ tasks: [task({ id: 'a', seq: 1 }), task({ id: 'b', seq: 2, blockedBy: ['a'] }), task({ id: 'c', seq: 3, blockedBy: ['a'] })] });
    const rows = chainRows(t.tasks, taskMap(t), today);
    expect(rows.map((r) => [r.task.id, r.joinUp, r.branch])).toEqual([
      ['a', false, false],
      ['b', true, false],
      ['c', false, true],
    ]);
  });
});

describe('search', () => {
  const t = table({
    nodes: [{ id: 'n1', name: 'payments', color: 0, links: [], updatedAt: T0 }],
    tasks: [
      task({ id: 'a', seq: 1, title: 'Refund flow', nodeIds: ['n1'], status: 'done', doneAt: T0 }),
      task({ id: 'b', seq: 2, title: 'Invoice PDF', body: 'uses the refund template' }),
      task({ id: 'c', seq: 3, title: 'Unrelated', due: '2027-02-01' }),
      task({ id: 'd', seq: 4, title: 'Notes', notes: [{ id: 'x', text: 'ask finance', at: T0 }] }),
    ],
  });
  it('finds done tasks, bodies, notes, node names and ids; open first', () => {
    expect(searchTable(t, 'refund').map((x) => x.id)).toEqual(['b', 'a']);
    expect(searchTable(t, 'payments').map((x) => x.id)).toEqual(['a']);
    expect(searchTable(t, 'finance').map((x) => x.id)).toEqual(['d']);
    expect(searchTable(t, 't-3').map((x) => x.id)).toEqual(['c']);
    expect(searchTable(t, '2027-02').map((x) => x.id)).toEqual(['c']);
    expect(searchTable(t, 'refund template').map((x) => x.id)).toEqual(['b']);
    expect(searchTable(t, '   ')).toEqual([]);
  });
  it('ignores the current view and node filter', () => {
    const o = { nodeFilter: 'n1', includeConnected: false, search: 'invoice', today: '2026-12-18' };
    expect(selectView(t, 'today', o).map((x) => x.id)).toEqual(['b']);
    expect(selectView(t, 'done', o).map((x) => x.id)).toEqual(['b']);
  });
});
