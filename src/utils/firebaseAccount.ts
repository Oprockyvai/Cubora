import type { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { LevelProgress, SaveState } from '../types/game';
import { migrateSaveStatePayload } from './storage';

export interface CloudAccountBackup {
  playerLevel: number;
  unlockedLevel: number;
  bestScore: number;
  gold: number;
  gems: number;
  classicBest: number;
  cb: SaveState;
  prog: LevelProgress;
  updatedAtMs: number;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

/**
 * Recursively strip undefined properties because Firestore rejects undefined values inside maps.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeLevelProgress(prog: LevelProgress): { u: number; s: Record<string, number> } {
  const safeU = clampInt(prog?.u, 1, 10000, 1);
  const safeStars: Record<string, number> = {};
  if (prog?.s && typeof prog.s === 'object') {
    const entries = Object.entries(prog.s).slice(0, 500);
    for (const [lvl, stars] of entries) {
      const nLvl = Number(lvl);
      if (Number.isInteger(nLvl) && nLvl >= 1) {
        safeStars[String(nLvl)] = clampInt(stars, 0, 3, 0);
      }
    }
  }
  return { u: safeU, s: safeStars };
}

function hydrateLevelProgress(raw: unknown): LevelProgress {
  if (!raw || typeof raw !== 'object') return { u: 1, s: {} };
  const obj = raw as { u?: unknown; s?: Record<string, unknown> };
  const u = clampInt(obj.u, 1, 10000, 1);
  const s: Record<number, number> = {};
  if (obj.s && typeof obj.s === 'object') {
    for (const [k, v] of Object.entries(obj.s)) {
      const lvl = Number(k);
      if (Number.isInteger(lvl) && lvl >= 1 && typeof v === 'number' && Number.isFinite(v)) {
        s[lvl] = clampInt(v, 0, 3, 0);
      }
    }
  }
  return { u, s };
}

function extractStatsSummary(cb: SaveState, prog: LevelProgress, classicBest: number) {
  return {
    playerLevel: clampInt(cb.playerLevel, 1, 10000, 1),
    unlockedLevel: clampInt(prog.u, 1, 10000, 1),
    bestScore: clampInt(Math.max(cb.st?.best || 0, classicBest || 0), 0, 1000000000, 0),
    gold: clampInt(cb.gold, 0, 1000000000, 0),
    gems: clampInt(cb.gems, 0, 1000000000, 0),
  };
}

function toTimestampMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export async function syncUserAccountProfile(
  user: User,
  cb: SaveState,
  prog: LevelProgress,
  classicBest: number
): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const email = (user.email || '').trim().slice(0, 320);
  if (!email) return;

  const displayName = (user.displayName || '').trim().slice(0, 100);
  const photoURL = (user.photoURL || '').trim().slice(0, 1024);
  const summary = extractStatsSummary(cb, prog, classicBest);

  let existsSnap = false;
  try {
    const snap = await getDoc(ref);
    existsSnap = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existsSnap) {
    try {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        photoURL,
        ...summary,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, {
        email,
        displayName,
        photoURL,
        ...summary,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function fetchCloudAccountBackup(uid: string): Promise<CloudAccountBackup | null> {
  const path = `users/${uid}/cloudSave/primary`;
  const ref = doc(db, 'users', uid, 'cloudSave', 'primary');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      playerLevel: clampInt(data.playerLevel, 1, 10000, 1),
      unlockedLevel: clampInt(data.unlockedLevel, 1, 10000, 1),
      bestScore: clampInt(data.bestScore, 0, 1000000000, 0),
      gold: clampInt(data.gold, 0, 1000000000, 0),
      gems: clampInt(data.gems, 0, 1000000000, 0),
      classicBest: clampInt(data.classicBest, 0, 1000000000, 0),
      cb: migrateSaveStatePayload(data.cb),
      prog: hydrateLevelProgress(data.prog),
      updatedAtMs: toTimestampMs(data.updatedAt) || Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveProgressToCloudAccount(
  user: User,
  cb: SaveState,
  prog: LevelProgress,
  classicBest: number
): Promise<CloudAccountBackup> {
  await syncUserAccountProfile(user, cb, prog, classicBest);

  const path = `users/${user.uid}/cloudSave/primary`;
  const ref = doc(db, 'users', user.uid, 'cloudSave', 'primary');
  const summary = extractStatsSummary(cb, prog, classicBest);
  const safeClassicBest = clampInt(classicBest, 0, 1000000000, 0);
  const cleanCb = stripUndefined(cb);
  const cleanProg = sanitizeLevelProgress(prog);

  let existsSnap = false;
  try {
    const snap = await getDoc(ref);
    existsSnap = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existsSnap) {
    try {
      await setDoc(ref, {
        uid: user.uid,
        ...summary,
        classicBest: safeClassicBest,
        cb: cleanCb,
        prog: cleanProg,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, {
        ...summary,
        classicBest: safeClassicBest,
        cb: cleanCb,
        prog: cleanProg,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return {
    ...summary,
    classicBest: safeClassicBest,
    cb: migrateSaveStatePayload(cleanCb),
    prog: hydrateLevelProgress(cleanProg),
    updatedAtMs: Date.now(),
  };
}
