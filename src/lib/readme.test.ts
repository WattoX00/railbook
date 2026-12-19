import { describe, expect, it } from 'vitest';
import readme from '../../README.md?raw';
import { AI_GUIDE } from './aiGuide';

describe('README', () => {
  it('contains the chatbot guide exactly as the app copies it', () => {
    expect(readme).toContain('```text\n' + AI_GUIDE + '\n```');
  });
});

import { applyBulk } from './create';
import { normalizeTable, serializeTable } from './sync';
import type { Table } from '../types';

const empty: Table = { id: 't', name: 'P', codeRepos: [], nextSeq: 1, nodes: [], tasks: [], tombstones: {}, createdAt: 0, updatedAt: 0 };

describe('chatbot guide example', () => {
  it('turns into the tasks the guide promises', () => {
    const example = AI_GUIDE.split('Example:\n')[1].split('\n\nMy project:')[0];
    const { created, table } = applyBulk(empty, example, {}, 1_700_000_000_000);
    expect(created).toHaveLength(2 + 14);
    expect(created[0]).toMatchObject({ title: 'Set up CI', status: 'doing', body: '- [ ] pick a runner\n- [ ] cache dependencies' });
    expect(created[1].blockedBy).toEqual([created[0].id]); // ^^
    expect(created[2]).toMatchObject({ title: 'Daily review (1/14)' });
    expect(created[2].body).toBe('- [ ] check inbox\n- [ ] plan the day');
    // 14 weekday due dates: none falls on a weekend
    const days = created.slice(2).map((t) => new Date(t.due + 'T12:00:00').getDay());
    expect(days.every((d) => d !== 0 && d !== 6)).toBe(true);
    expect(table.nodes.map((n) => n.name)).toEqual(['infra', 'app', 'ops']);
  });
});

describe('node positions in the saved file', () => {
  it('round-trip and absent positions stay absent', () => {
    const t: Table = {
      ...empty,
      nodes: [
        { id: 'a', name: 'a', color: 0, links: [], x: 120, y: 80, updatedAt: 1 },
        { id: 'b', name: 'b', color: 1, links: [], updatedAt: 1 },
      ],
    };
    const back = normalizeTable(JSON.parse(serializeTable(t)));
    expect(back.nodes[0]).toMatchObject({ x: 120, y: 80 });
    expect(back.nodes[1].x).toBeUndefined();
    expect(serializeTable(t)).not.toMatch(/"x": null/);
  });
});
