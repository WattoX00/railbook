import { useCallback, useEffect, useState } from 'react';
import type { GhLink } from '../types';
import { fetchStatus, scanRepo, type LinkStatus, type Suggestion } from './github';

const STATUS_TTL = 3 * 60_000;
const SCAN_TTL = 2 * 60_000;

const statusCache = new Map<string, LinkStatus>();
const inflight = new Map<string, Promise<LinkStatus>>();
const listeners = new Set<() => void>();
const scanCache = new Map<string, { at: number; items: Suggestion[] }>();

const key = (l: GhLink) => `${l.kind === 'pr' ? 'issue' : l.kind}|${l.repo.toLowerCase()}|${l.ref}`;
const notify = () => listeners.forEach((fn) => fn());

// Small queue so opening a task with many links does not fire a burst of requests.
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 4) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

export function peekStatus(link: GhLink): LinkStatus | undefined {
  return statusCache.get(key(link));
}

export function loadStatus(token: string, link: GhLink, force = false): Promise<LinkStatus> {
  const k = key(link);
  const hit = statusCache.get(k);
  if (hit && !force && Date.now() - hit.fetchedAt < STATUS_TTL) return Promise.resolve(hit);
  const running = inflight.get(k);
  if (running) return running;
  const p = slot(() => fetchStatus(token, link))
    .then((s) => {
      statusCache.set(k, s);
      notify();
      return s;
    })
    .finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}

/** Re-renders when any cached status changes. */
export function useStatusTick(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const fn = () => setN((x) => x + 1);
    listeners.add(fn);
    return () => void listeners.delete(fn);
  }, []);
  return n;
}

export function useLinkStatus(token: string | undefined, link: GhLink) {
  useStatusTick();
  const [loading, setLoading] = useState(false);
  const refresh = useCallback(
    (force = true) => {
      if (!token) return;
      setLoading(true);
      void loadStatus(token, link, force).finally(() => setLoading(false));
    },
    [token, link],
  );
  useEffect(() => {
    refresh(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, link.kind, link.repo, link.ref]);
  return { status: peekStatus(link), loading, refresh };
}

export async function scanCached(token: string, repo: string, force = false): Promise<Suggestion[]> {
  const hit = scanCache.get(repo);
  if (hit && !force && Date.now() - hit.at < SCAN_TTL) return hit.items;
  const items = await scanRepo(token, repo);
  scanCache.set(repo, { at: Date.now(), items });
  return items;
}
