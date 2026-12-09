import { useSyncExternalStore } from 'react';
import { cleanQuarkCode } from './quarkCode';
import { areLocalSavesBlocked, blockLocalSaves, RESUME_STORAGE_KEY } from './storage';

/**
 * Optional cloud save. The game is fully offline by default; this only activates when the
 * build has VITE_CLOUD_API set (https URL of the separate cubora-backend) AND the player
 * chooses "Cloud save" in Settings. No email or password: an anonymous account plus a
 * recovery code the player keeps (see cubora-backend/README.md).
 *
 * Safety rules: the cloud copy is never applied automatically over local progress, and
 * auto-sync stops (conflict) whenever the two disagree until the player picks a side.
 */

export interface CloudSummary {
  playerLevel: number;
  gems: number;
  best: number;
  games: number;
  level: number;
}

export type CloudConflict = 'remote-newer' | 'local-reset' | null;

interface Link {
  token: string;
  recoveryCode: string;
  /** Server version this device last synced with. */
  version: number;
  lastSyncAt: number;
  conflict: CloudConflict;
  remoteSummary: CloudSummary | null;
}

export interface CloudStatus {
  enabled: boolean;
  connected: boolean;
  lastSyncAt: number;
  conflict: CloudConflict;
  remoteSummary: CloudSummary | null;
  recoveryCode: string;
  /** Backend has QUARK Network rewards configured (server-to-server; the app never sees any secret). */
  quarkEnabled: boolean;
  quarkLinked: boolean;
}

export type CloudErrorCode =
  | `quark_${string}`
  | 'offline'
  | 'unauthorized'
  | 'invalid_code'
  | 'rate_limited'
  | 'conflict'
  | 'server';

export class CloudError extends Error {
  constructor(
    readonly code: CloudErrorCode,
    readonly save?: { version: number; summary: CloudSummary } | null
  ) {
    super(code);
  }
}

const RAW_BASE = ((import.meta.env.VITE_CLOUD_API as string | undefined) ?? '').trim().replace(/\/+$/, '');
const BASE = /^https:\/\/[^\s]+$/.test(RAW_BASE) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(RAW_BASE)
  ? RAW_BASE
  : '';

export const CLOUD_ENABLED = BASE !== '';

const LINK_KEY = 'cubora.cloud';
const DATA_KEYS = ['cb2', 'qbp', 'qbrv', 'qbc'] as const;
const REQUEST_TIMEOUT_MS = 15000;
const MIN_AUTO_GAP_MS = 30_000;
const AUTO_INTERVAL_MS = 5 * 60_000;

// ---------- link persistence + status store ----------

function readLink(): Link | null {
  try {
    const raw = localStorage.getItem(LINK_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<Link>;
    if (!o || typeof o.token !== 'string' || !o.token) return null;
    return {
      token: o.token,
      recoveryCode: typeof o.recoveryCode === 'string' ? o.recoveryCode : '',
      version: Number.isInteger(o.version) ? (o.version as number) : 0,
      lastSyncAt: typeof o.lastSyncAt === 'number' ? o.lastSyncAt : 0,
      conflict: o.conflict === 'remote-newer' || o.conflict === 'local-reset' ? o.conflict : null,
      remoteSummary: o.remoteSummary && typeof o.remoteSummary === 'object' ? o.remoteSummary : null,
    };
  } catch {
    return null;
  }
}

let link: Link | null = CLOUD_ENABLED ? readLink() : null;
let quarkInfo = { enabled: false, linked: false };
const listeners = new Set<() => void>();

function computeStatus(): CloudStatus {
  return {
    enabled: CLOUD_ENABLED,
    connected: link !== null,
    lastSyncAt: link?.lastSyncAt ?? 0,
    conflict: link?.conflict ?? null,
    remoteSummary: link?.remoteSummary ?? null,
    recoveryCode: link?.recoveryCode ?? '',
    quarkEnabled: quarkInfo.enabled,
    quarkLinked: link !== null && quarkInfo.linked,
  };
}

let status: CloudStatus = computeStatus();

function setLink(next: Link | null): void {
  link = next;
  try {
    if (next) localStorage.setItem(LINK_KEY, JSON.stringify(next));
    else localStorage.removeItem(LINK_KEY);
  } catch {
    // storage unavailable: keep the in-memory link for this session
  }
  if (!next) quarkInfo = { ...quarkInfo, linked: false };
  status = computeStatus();
  listeners.forEach((l) => l());
}

function setQuark(next: { enabled: boolean; linked: boolean }): void {
  if (next.enabled === quarkInfo.enabled && next.linked === quarkInfo.linked) return;
  quarkInfo = next;
  status = computeStatus();
  listeners.forEach((l) => l());
}

export function useCloudStatus(): CloudStatus {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => status,
    () => status
  );
}

// ---------- local snapshot helpers ----------

let flushLocal: () => void = () => {};
/** App registers a function that writes the in-memory state to localStorage immediately. */
export function registerCloudFlush(fn: () => void): void {
  flushLocal = fn;
}

function readLocalData(): Record<string, string> {
  const data: Record<string, string> = {};
  for (const k of DATA_KEYS) {
    try {
      const v = localStorage.getItem(k);
      if (v !== null) data[k] = v;
    } catch {
      // ignore
    }
  }
  return data;
}

function parseObj(text: string | undefined): Record<string, unknown> {
  try {
    const v = text ? JSON.parse(text) : null;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);

export function summarizeLocal(data: Record<string, string> = readLocalData()): CloudSummary {
  const cb = parseObj(data.cb2);
  const st = (cb.st && typeof cb.st === 'object' ? cb.st : {}) as Record<string, unknown>;
  const prog = parseObj(data.qbp);
  return {
    playerLevel: Math.max(1, n(cb.playerLevel)),
    gems: n(cb.gems),
    best: Math.max(n(st.best), n(Number(data.qbc))),
    games: n(st.games),
    level: Math.max(1, n(prog.u)),
  };
}

/** A brand-new install: nothing worth protecting or uploading. */
export function isLocalEmpty(s: CloudSummary = summarizeLocal()): boolean {
  return s.games === 0 && s.level <= 1 && s.gems === 0 && s.best === 0;
}

// ---------- HTTP ----------

async function api<T>(
  path: string,
  opts: { method?: string; token?: string; body?: unknown; keepalive?: boolean } = {}
): Promise<T> {
  const ctl = new AbortController();
  const timer = window.setTimeout(() => ctl.abort(), REQUEST_TIMEOUT_MS);
  const payload = opts.body === undefined ? undefined : JSON.stringify(opts.body);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: opts.method ?? 'GET',
      headers: {
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
        ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: payload,
      signal: ctl.signal,
      keepalive: !!opts.keepalive && (payload?.length ?? 0) < 60000,
    });
  } catch {
    throw new CloudError('offline');
  } finally {
    window.clearTimeout(timer);
  }

  let json: { error?: string; save?: { version: number; summary: CloudSummary } | null } | null = null;
  try {
    json = res.status === 204 ? null : await res.json();
  } catch {
    json = null;
  }
  if (res.ok) return json as T;
  if (typeof json?.error === 'string' && json.error.startsWith('quark_')) {
    throw new CloudError(json.error as CloudErrorCode);
  }
  if (res.status === 409) throw new CloudError('conflict', json?.save ?? null);
  if (res.status === 401) throw new CloudError(json?.error === 'invalid_code' ? 'invalid_code' : 'unauthorized');
  if (res.status === 429) throw new CloudError('rate_limited');
  throw new CloudError('server');
}

interface RemoteSave {
  version: number;
  updatedAt: number;
  summary: CloudSummary;
  data: Record<string, string>;
}

function requireLink(): Link {
  if (!link) throw new CloudError('unauthorized');
  return link;
}

/** A 401 means the account/token no longer exists on the server: drop the dead link. */
function dropLinkIfUnauthorized(err: unknown): void {
  if (err instanceof CloudError && err.code === 'unauthorized') setLink(null);
}

// ---------- operations ----------

/** Rewrite local storage from a cloud copy and reload. Never returns normally. */
function applyRemote(save: RemoteSave): void {
  blockLocalSaves();
  const cur = requireLink();
  try {
    for (const k of DATA_KEYS) {
      const v = save.data[k];
      if (typeof v === 'string') localStorage.setItem(k, v);
      else localStorage.removeItem(k);
    }
    localStorage.setItem('bc_tut_seen', '1');
    localStorage.removeItem(RESUME_STORAGE_KEY);
  } catch {
    // If this fails the reload below simply shows the old data; the conflict flag stays set.
  }
  setLink({ ...cur, version: save.version, lastSyncAt: Date.now(), conflict: null, remoteSummary: null });
  window.location.reload();
}

async function push(opts: { force?: boolean; keepalive?: boolean } = {}): Promise<void> {
  const cur = requireLink();
  flushLocal();
  const data = readLocalData();
  try {
    const res = await api<{ save: { version: number } }>('/v1/save', {
      method: 'PUT',
      token: cur.token,
      keepalive: opts.keepalive,
      body: { baseVersion: cur.version, data, ...(opts.force ? { force: true } : {}) },
    });
    setLink({ ...requireLink(), version: res.save.version, lastSyncAt: Date.now(), conflict: null, remoteSummary: null });
  } catch (err) {
    if (err instanceof CloudError && err.code === 'conflict') {
      setLink({
        ...requireLink(),
        conflict: 'remote-newer',
        remoteSummary: err.save?.summary ?? null,
      });
    }
    dropLinkIfUnauthorized(err);
    throw err;
  }
}

/** Creates an anonymous account on this device and uploads the current progress. */
export async function createCloudAccount(): Promise<string> {
  if (!CLOUD_ENABLED) throw new CloudError('server');
  const res = await api<{ token: string; recoveryCode: string }>('/v1/accounts', { method: 'POST' });
  setLink({
    token: res.token,
    recoveryCode: res.recoveryCode,
    version: 0,
    lastSyncAt: 0,
    conflict: null,
    remoteSummary: null,
  });
  try {
    await push();
  } catch (err) {
    // The account exists; the first sync can be retried with "Sync now".
    if (!(err instanceof CloudError) || err.code === 'unauthorized') throw err;
  }
  return res.recoveryCode;
}

export type RestoreOutcome = 'applied' | 'uploaded' | 'needs-choice';

/**
 * Signs this device in with a recovery code. Cloud progress replaces an empty local game
 * automatically; if both sides have progress the player is asked (conflict state).
 */
export async function connectWithRecoveryCode(code: string): Promise<RestoreOutcome> {
  if (!CLOUD_ENABLED) throw new CloudError('server');
  const session = await api<{ token: string }>('/v1/sessions', { method: 'POST', body: { recoveryCode: code } });
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})(?=.)/g, '$1-');
  setLink({
    token: session.token,
    recoveryCode: normalized,
    version: 0,
    lastSyncAt: 0,
    conflict: null,
    remoteSummary: null,
  });

  const { save } = await api<{ save: RemoteSave | null }>('/v1/save', { token: session.token });
  flushLocal();
  if (!save) {
    if (!isLocalEmpty()) await push();
    return 'uploaded';
  }
  if (isLocalEmpty()) {
    applyRemote(save);
    return 'applied';
  }
  setLink({ ...requireLink(), version: save.version, conflict: 'remote-newer', remoteSummary: save.summary });
  return 'needs-choice';
}

/** Manual or automatic upload. Returns false when skipped (conflict, nothing to save). */
export async function syncNow(opts: { keepalive?: boolean } = {}): Promise<boolean> {
  const cur = requireLink();
  if (cur.conflict) return false;
  flushLocal();
  if (isLocalEmpty()) return false;
  await push(opts);
  return true;
}

/** Conflict choice A: replace this device's progress with the cloud copy (reloads the app). */
export async function applyCloudCopy(): Promise<void> {
  const cur = requireLink();
  try {
    const { save } = await api<{ save: RemoteSave | null }>('/v1/save', { token: cur.token });
    if (!save) {
      setLink({ ...cur, conflict: null, remoteSummary: null });
      return;
    }
    applyRemote(save);
  } catch (err) {
    dropLinkIfUnauthorized(err);
    throw err;
  }
}

/** Conflict choice B: overwrite the cloud copy with this device's progress. */
export async function keepThisDevice(): Promise<void> {
  requireLink();
  await push({ force: true });
}

/** Sign this device out. The cloud copy stays; the recovery code can bring it back. */
export function disconnectCloud(): void {
  setLink(null);
}

/** Permanently deletes the account and its cloud data, then signs out. */
export async function deleteCloudData(): Promise<void> {
  const cur = requireLink();
  try {
    await api<null>('/v1/account', { method: 'DELETE', token: cur.token });
  } catch (err) {
    if (!(err instanceof CloudError) || err.code !== 'unauthorized') throw err;
  }
  setLink(null);
}

/** Call right after "Reset all data": stops auto-sync from uploading the blank game over the cloud copy. */
export function markLocalReset(): void {
  if (link) setLink({ ...link, conflict: 'local-reset', remoteSummary: null });
}

// ---------- QUARK Network (optional rewards; all secrets live on the backend) ----------

/** Learns whether the backend offers QUARK and whether this player is already linked. Never throws. */
export async function refreshQuark(): Promise<void> {
  if (!CLOUD_ENABLED) return;
  try {
    const cfg = await api<{ quark?: boolean }>('/v1/config');
    const enabled = cfg?.quark === true;
    let linked = false;
    if (enabled && link) {
      try {
        const me = await api<{ quarkLinked?: boolean }>('/v1/me', { token: link.token });
        linked = me?.quarkLinked === true;
      } catch (err) {
        dropLinkIfUnauthorized(err);
      }
    }
    setQuark({ enabled, linked });
  } catch {
    // offline: keep whatever we knew
  }
}

export interface QuarkCampaignInfo {
  /** Hours between reaching a level and the reward unlocking (set by QUARK admin). */
  holdHours: number;
}

/**
 * Reads the active campaign's waiting period from the backend (`GET /v1/quark/campaign`).
 * Fails soft: any problem (offline, not linked, older backend without the route, `campaign: null`,
 * malformed data) returns null and the UI shows its text without a number.
 */
export async function fetchQuarkCampaign(): Promise<QuarkCampaignInfo | null> {
  if (!CLOUD_ENABLED || !link) return null;
  try {
    const res = await api<{ campaign?: { holdHours?: unknown } | null; unavailable?: boolean }>('/v1/quark/campaign', {
      token: link.token,
    });
    const hours = res?.campaign?.holdHours;
    if (typeof hours !== 'number' || !Number.isFinite(hours) || hours < 0 || hours > 24 * 365) return null;
    return { holdHours: hours };
  } catch {
    return null;
  }
}

/** Links this game account to a QUARK account using the 8-character code from the QUARK app. */
export async function connectQuark(code: string): Promise<void> {
  const cur = requireLink();
  // Make sure the server has this device's latest progress before it vouches for a level.
  try {
    await syncNow();
  } catch (err) {
    if (err instanceof CloudError && err.code === 'unauthorized') throw err;
  }
  try {
    await api<{ success: boolean }>('/v1/quark/connect', { method: 'POST', token: cur.token, body: { code: cleanQuarkCode(code) } });
  } catch (err) {
    dropLinkIfUnauthorized(err);
    throw err;
  }
  setQuark({ enabled: true, linked: true });
}

// ---------- auto sync ----------

/** Pushes progress when the app goes to the background and every few minutes while open. */
export function installCloudAutoSync(): () => void {
  if (!CLOUD_ENABLED) return () => {};
  let lastAttempt = 0;
  let running = false;

  const attempt = (keepalive: boolean) => {
    if (!link || link.conflict || running || areLocalSavesBlocked()) return;
    const nowMs = Date.now();
    if (nowMs - lastAttempt < MIN_AUTO_GAP_MS) return;
    lastAttempt = nowMs;
    running = true;
    syncNow({ keepalive })
      .catch(() => {
        // offline / server down: try again next time, never bother the player
      })
      .finally(() => {
        running = false;
      });
  };

  const onVisibility = () => {
    if (document.hidden) attempt(true);
  };
  const onPageHide = () => attempt(true);
  const timer = window.setInterval(() => {
    if (!document.hidden) attempt(false);
  }, AUTO_INTERVAL_MS);

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onPageHide);
  };
}
