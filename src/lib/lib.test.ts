import { describe, expect, it } from 'vitest';
import type { Table, Task } from '../types';
import { parseCapture } from './capture';
import { addDays, parseDateWord } from './dates';
import { parseGhInput, findSeqs, sameLink } from './github';
import { selectView, wouldCycle, isBlocked, taskMap, taskProgress } from './graph';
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
    expect(c).toEqual({ title: 'Fix login redirect', nodes: ['auth', 'web'], due: '2026-12-19', blockedBy: [12], doing: true });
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
