import { parseDateWord, todayISO } from './dates';

export interface Capture {
  title: string;
  /** node names as typed (without #), in order */
  nodes: string[];
  due: string | null;
  /** task numbers from ^T-3 / ^3 */
  blockedBy: number[];
  /** `!` at the end of a word starts the task right away */
  doing: boolean;
}

/**
 * Quick capture syntax:
 *   Fix login redirect #auth #web @tomorrow ^T-12 !
 *   #node   attach to a node (created if it does not exist); #12 stays in the title
 *   @date   today, tomorrow, mon, +3d, +2w, 12-24, 2026-12-24
 *   ^T-12   blocked by task 12 (also ^12)
 *   !       status = doing
 * Anything that does not parse stays part of the title.
 */
export function parseCapture(input: string, today = todayISO()): Capture {
  const out: Capture = { title: '', nodes: [], due: null, blockedBy: [], doing: false };
  const keep: string[] = [];
  for (const word of input.trim().split(/\s+/)) {
    if (!word) continue;
    let m: RegExpExecArray | null;
    if ((m = /^#([\p{L}_][\p{L}\p{N}_\-./]*)$/u.exec(word))) {
      if (!out.nodes.some((n) => n.toLowerCase() === m![1].toLowerCase())) out.nodes.push(m[1]);
    } else if ((m = /^@(\S+)$/.exec(word)) && parseDateWord(m[1], today)) {
      out.due = parseDateWord(m[1], today);
    } else if ((m = /^\^(?:[tT]-?)?(\d+)$/.exec(word))) {
      const n = Number(m[1]);
      if (!out.blockedBy.includes(n)) out.blockedBy.push(n);
    } else if (word === '!') {
      out.doing = true;
    } else {
      keep.push(word);
    }
  }
  out.title = keep.join(' ').trim();
  return out;
}
