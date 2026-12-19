const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayISO(now = new Date()): string {
  return toISO(now);
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return toISO(new Date(y, m - 1, d + n));
}

function dayDiff(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/**
 * Parses the date words used in quick capture: today, tomorrow, mon..sun,
 * +3d, +2w, 12-24, 2026-12-24. Returns null if the word is not a date.
 */
export function parseDateWord(word: string, today = todayISO()): string | null {
  const w = word.toLowerCase();
  if (w === 'today' || w === 'tod') return today;
  if (w === 'tomorrow' || w === 'tmr' || w === 'tom') return addDays(today, 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(w)) {
    const [y, m, d] = w.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? w : null;
  }
  let mt = /^\+(\d{1,3})([dw])$/.exec(w);
  if (mt) return addDays(today, Number(mt[1]) * (mt[2] === 'w' ? 7 : 1));
  mt = /^(\d{1,2})-(\d{1,2})$/.exec(w);
  if (mt) {
    const [ty] = today.split('-').map(Number);
    const month = Number(mt[1]);
    const day = Number(mt[2]);
    let cand = new Date(ty, month - 1, day);
    if (cand.getMonth() !== month - 1) return null;
    if (toISO(cand) < today) cand = new Date(ty + 1, month - 1, day);
    return toISO(cand);
  }
  const idx = DAYS.indexOf(w.slice(0, 3));
  if (idx >= 0 && (w.length === 3 || fullDay(idx) === w)) {
    const [y, m, d] = today.split('-').map(Number);
    const cur = new Date(y, m - 1, d).getDay();
    const delta = ((idx - cur + 7) % 7) || 7;
    return addDays(today, delta);
  }
  return null;
}

function fullDay(i: number): string {
  return ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][i];
}

export function formatDue(iso: string, today = todayISO()): { label: string; tone: 'overdue' | 'today' | 'soon' | 'later' } {
  const diff = dayDiff(today, iso);
  if (diff < 0) return { label: diff === -1 ? 'yesterday' : `${-diff} d overdue`, tone: 'overdue' };
  if (diff === 0) return { label: 'today', tone: 'today' };
  if (diff === 1) return { label: 'tomorrow', tone: 'soon' };
  if (diff < 7) {
    const [y, m, d] = iso.split('-').map(Number);
    return { label: new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' }), tone: 'soon' };
  }
  const [y, m, d] = iso.split('-').map(Number);
  return { label: new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), tone: 'later' };
}

export type Cadence = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';

export const CADENCES: { id: Cadence; label: string }[] = [
  { id: 'none', label: 'Same date for every copy' },
  { id: 'daily', label: 'Every day' },
  { id: 'weekdays', label: 'Every weekday (Mon to Fri)' },
  { id: 'weekly', label: 'Every week' },
  { id: 'monthly', label: 'Every month' },
];

function isWeekend(iso: string): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return dow === 0 || dow === 6;
}

function addMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(y, m - 1 + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return toISO(new Date(first.getFullYear(), first.getMonth(), Math.min(d, last)));
}

/**
 * Due date of the i-th copy (0-based) when copies start at `start`.
 * Monthly keeps the day of month (Jan 31 gives Feb 28, then Mar 31). Weekdays skip Sat/Sun.
 */
export function dueAt(start: string | null, cadence: Cadence, i: number): string | null {
  if (!start) return null;
  switch (cadence) {
    case 'none':
      return start;
    case 'daily':
      return addDays(start, i);
    case 'weekly':
      return addDays(start, 7 * i);
    case 'monthly':
      return addMonths(start, i);
    case 'weekdays': {
      let cur = start;
      while (isWeekend(cur)) cur = addDays(cur, 1);
      for (let k = 0; k < i; k++) {
        cur = addDays(cur, 1);
        while (isWeekend(cur)) cur = addDays(cur, 1);
      }
      return cur;
    }
  }
}

export function parseCadence(word: string): Cadence | null {
  const w = word.toLowerCase();
  return (['daily', 'weekdays', 'weekly', 'monthly'] as const).find((c) => c === w) ?? null;
}
