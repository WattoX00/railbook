import { parseCadence, parseDateWord, todayISO, type Cadence } from './dates';

export const MAX_REPEAT = 200;

export interface Capture {
  title: string;
  /** node names as typed (without #), in order */
  nodes: string[];
  due: string | null;
  /** task numbers from ^T-3 / ^3 */
  blockedBy: number[];
  /** `^^`: wait for the task right before this one */
  afterPrev: boolean;
  /** `!` starts the task right away */
  doing: boolean;
  /** `*30`: how many copies to create */
  repeat: number;
  /** `~daily`: how the due date moves from copy to copy */
  cadence: Cadence;
}

/**
 * Quick capture syntax. Every prefix is optional and can go anywhere in the line.
 *   #node    attach to a node (created if it does not exist); #12 stays in the title
 *   @date    today, tomorrow, mon, +3d, +2w, 12-24, 2026-12-24
 *   ^T-12    blocked by task 12 (also ^12)
 *   ^^       blocked by the task created just before this one
 *   !        status = doing
 *   *30      create 30 copies (max 200)
 *   ~daily   copies get consecutive due dates: daily, weekdays, weekly, monthly
 * "{n}" in the title becomes the copy number; otherwise copies get " (n/total)".
 * Anything that does not parse stays part of the title.
 */
export function parseCapture(input: string, today = todayISO()): Capture {
  const out: Capture = { title: '', nodes: [], due: null, blockedBy: [], afterPrev: false, doing: false, repeat: 1, cadence: 'none' };
  const keep: string[] = [];
  for (const word of input.trim().split(/\s+/)) {
    if (!word) continue;
    let m: RegExpExecArray | null;
    if ((m = /^#([\p{L}_][\p{L}\p{N}_\-./]*)$/u.exec(word))) {
      if (!out.nodes.some((n) => n.toLowerCase() === m![1].toLowerCase())) out.nodes.push(m[1]);
    } else if ((m = /^@(\S+)$/.exec(word)) && parseDateWord(m[1], today)) {
      out.due = parseDateWord(m[1], today);
    } else if (word === '^^') {
      out.afterPrev = true;
    } else if ((m = /^\^(?:[tT]-?)?(\d+)$/.exec(word))) {
      const n = Number(m[1]);
      if (!out.blockedBy.includes(n)) out.blockedBy.push(n);
    } else if ((m = /^\*(\d{1,6})$/.exec(word)) && Number(m[1]) >= 1) {
      out.repeat = Math.min(MAX_REPEAT, Number(m[1]));
    } else if ((m = /^~([a-z]+)$/i.exec(word)) && parseCadence(m[1])) {
      out.cadence = parseCadence(m[1])!;
    } else if (word === '!') {
      out.doing = true;
    } else {
      keep.push(word);
    }
  }
  out.title = keep.join(' ').trim();
  return out;
}

/**
 * Bulk text: one task per line in capture syntax. A line that starts with spaces or a tab
 * belongs to the task above it as its Markdown description. List markers ("- ", "1. ",
 * "- [ ] ") in front of a task line are ignored. Blank lines and Markdown headings ("## Phase 1") are skipped.
 */
export function parseBulk(text: string): { line: string; body: string }[] {
  const out: { line: string; body: string[] }[] = [];
  let pendingBlank = 0;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (!raw.trim()) {
      pendingBlank++;
      continue;
    }
    const indented = /^(\s{2,}|\t)/.test(raw);
    if (indented && out.length) {
      const cur = out[out.length - 1];
      if (cur.body.length && pendingBlank) cur.body.push('');
      cur.body.push(raw.replace(/^(?: {2}|\t)/, '').trimEnd());
      pendingBlank = 0;
      continue;
    }
    pendingBlank = 0;
    const line = raw
      .trim()
      .replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '')
      .trim();
    if (!line || /^#{1,6}(\s|$)/.test(line)) continue;
    out.push({ line, body: [] });
  }
  return out.map((o) => ({ line: o.line, body: o.body.join('\n').replace(/\s+$/, '') }));
}
