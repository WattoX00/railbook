const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+\[( |x|X)\](?:\s|$)/;
const FENCE = /^\s*(```|~~~)/;

/** Walks the source and yields each task-list item line (outside fenced code). */
function* checklistLines(md: string): Generator<{ index: number; checked: boolean }> {
  const lines = md.split('\n');
  let fence: string | null = null;
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    const f = FENCE.exec(lines[i]);
    if (f) {
      if (!fence) fence = f[1];
      else if (f[1] === fence) fence = null;
      continue;
    }
    if (fence) continue;
    const m = ITEM.exec(lines[i]);
    if (m) yield { index: n++, checked: m[1] !== ' ' };
  }
}

export function checklistCounts(md: string): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const it of checklistLines(md)) {
    total++;
    if (it.checked) done++;
  }
  return { done, total };
}

/** Flips the nth checkbox in the markdown source. */
export function toggleChecklistItem(md: string, nth: number): string {
  const lines = md.split('\n');
  let fence: string | null = null;
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    const f = FENCE.exec(lines[i]);
    if (f) {
      if (!fence) fence = f[1];
      else if (f[1] === fence) fence = null;
      continue;
    }
    if (fence) continue;
    if (ITEM.test(lines[i])) {
      if (n === nth) {
        lines[i] = lines[i].replace(/\[( |x|X)\]/, (_m, c: string) => (c === ' ' ? '[x]' : '[ ]'));
        return lines.join('\n');
      }
      n++;
    }
  }
  return md;
}
