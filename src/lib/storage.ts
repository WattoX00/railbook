import type { Session, Table } from '../types';

export interface Data {
  tables: Table[];
  order: string[];
  /** canonical JSON of each table as of the last sync, by id */
  saved: Record<string, string>;
  baseCommit: string | null;
  /** true while the only content is the untouched starter project */
  pristine: boolean;
}

const DATA_KEY = 'railbook:data:v1';
const SESSION_KEY = 'railbook:session:v1';
const PREFS_KEY = 'railbook:prefs:v1';

export interface Prefs {
  theme: 'auto' | 'light' | 'dark';
  activeTable: string | null;
  includeConnected: boolean;
  /** chose to use the app without a GitHub repo */
  localOnly: boolean;
}

export const defaultPrefs: Prefs = { theme: 'auto', activeTable: null, includeConnected: true, localOnly: false };

function read<T>(store: Storage, key: string): T | null {
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(store: Storage, key: string, value: unknown): boolean {
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const loadData = (): Data | null => read<Data>(localStorage, DATA_KEY);
export const saveData = (d: Data): boolean => write(localStorage, DATA_KEY, d);

export const loadPrefs = (): Prefs => ({ ...defaultPrefs, ...(read<Partial<Prefs>>(localStorage, PREFS_KEY) ?? {}) });
export const savePrefs = (p: Prefs) => write(localStorage, PREFS_KEY, p);

/** The token lives in localStorage only if the person asked to stay signed in. */
export function loadSession(): Session | null {
  return read<Session>(localStorage, SESSION_KEY) ?? read<Session>(sessionStorage, SESSION_KEY);
}

export function saveSession(s: Session, remember: boolean) {
  clearSession();
  write(remember ? localStorage : sessionStorage, SESSION_KEY, s);
}

export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function wipeLocalData() {
  try {
    localStorage.removeItem(DATA_KEY);
  } catch {
    /* ignore */
  }
}
