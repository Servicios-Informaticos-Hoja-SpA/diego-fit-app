import { collection, getDocs, query, where } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { ExerciseDoc } from "@/types/exercise";
import type { TemplateDoc } from "@/types/routine";

interface CacheEntry<T> {
  data: T;
  savedAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
const STORAGE_PREFIX = "df_swr_";

export function getCached<T>(key: string, maxAgeMs = 120_000): T | null {
  const now = Date.now();
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem && now - mem.savedAt <= maxAgeMs) {
    return mem.data;
  }

  if (typeof window !== "undefined") {
    try {
      const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CacheEntry<T>;
        if (parsed && now - parsed.savedAt <= maxAgeMs) {
          memoryCache.set(key, parsed);
          return parsed.data;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return null;
}

/**
 * Returns cached data even if stale (for instant Stale-While-Revalidate UI),
 * along with whether a background refresh is recommended.
 */
export function getSwrCached<T>(
  key: string,
  freshMs = 60_000,
  maxStaleMs = 10 * 60_000
): { data: T; isStale: boolean } | null {
  const now = Date.now();
  let entry = memoryCache.get(key) as CacheEntry<T> | undefined;

  if (!entry && typeof window !== "undefined") {
    try {
      const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${key}`);
      if (raw) {
        entry = JSON.parse(raw) as CacheEntry<T>;
        if (entry) memoryCache.set(key, entry);
      }
    } catch {
      // Ignore
    }
  }

  if (!entry || now - entry.savedAt > maxStaleMs) {
    return null;
  }
  return {
    data: entry.data,
    isStale: now - entry.savedAt > freshMs,
  };
}

export function setCached<T>(
  key: string,
  data: T,
  persistSession = true
): void {
  const entry: CacheEntry<T> = { data, savedAt: Date.now() };
  memoryCache.set(key, entry);
  if (persistSession && typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(
        `${STORAGE_PREFIX}${key}`,
        JSON.stringify(entry)
      );
    } catch {
      // Ignore quota errors (memory cache still works)
    }
  }
}

export function invalidateCache(key: string): void {
  memoryCache.delete(key);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`);
    } catch {
      // Ignore
    }
  }
}

export function invalidateCachePrefix(prefix: string): void {
  for (const k of Array.from(memoryCache.keys())) {
    if (k.startsWith(prefix)) memoryCache.delete(k);
  }
  if (typeof window !== "undefined") {
    try {
      const fullPrefix = `${STORAGE_PREFIX}${prefix}`;
      const toRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && k.startsWith(fullPrefix)) toRemove.push(k);
      }
      for (const k of toRemove) window.sessionStorage.removeItem(k);
    } catch {
      // Ignore
    }
  }
}

export function clearAllClientCache(): void {
  memoryCache.clear();
  inflight.clear();
  if (typeof window !== "undefined") {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) toRemove.push(k);
      }
      for (const k of toRemove) window.sessionStorage.removeItem(k);
    } catch {
      // Ignore
    }
  }
}

async function dedupe<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const p = loader().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/**
 * Shared exercise library loader (global + personal) cached across
 * /coach/biblioteca, /coach/plantillas, and /coach/alumnos/[clientId].
 */
export async function loadCoachExercisesCached(
  coachUid: string,
  options?: { force?: boolean; maxAgeMs?: number }
): Promise<ExerciseDoc[]> {
  const key = `exercises:${coachUid}`;
  const maxAgeMs = options?.maxAgeMs ?? 10 * 60_000;
  if (!options?.force) {
    const hit = getCached<ExerciseDoc[]>(key, maxAgeMs);
    if (hit) return hit;
  }

  return dedupe(key, async () => {
    const db = getFirebaseDb();
    const [globalSnap, ownSnap] = await Promise.all([
      getDocs(query(collection(db, "exercises"), where("scope", "==", "global"))),
      getDocs(
        query(collection(db, "exercises"), where("ownerCoachId", "==", coachUid))
      ),
    ]);
    const byId = new Map<string, ExerciseDoc>();
    for (const snap of [globalSnap, ownSnap]) {
      for (const d of snap.docs) {
        const raw = d.data() as Omit<ExerciseDoc, "id">;
        if (!raw.archived) byId.set(d.id, { ...raw, id: d.id });
      }
    }
    const sorted = Array.from(byId.values()).sort((a, b) => {
      const aHasMedia = Boolean(a.youtubeVideoId || a.fallbackMediaUrl) ? 1 : 0;
      const bHasMedia = Boolean(b.youtubeVideoId || b.fallbackMediaUrl) ? 1 : 0;
      if (aHasMedia !== bHasMedia) return bHasMedia - aHasMedia;
      return a.name.localeCompare(b.name, "es");
    });
    setCached(key, sorted);
    return sorted;
  });
}

/**
 * Shared coach templates loader cached across /coach/plantillas,
 * /coach/agenda, and /coach/alumnos/[clientId].
 */
export async function loadCoachTemplatesCached(
  coachUid: string,
  options?: { force?: boolean; maxAgeMs?: number }
): Promise<TemplateDoc[]> {
  const key = `templates:${coachUid}`;
  const maxAgeMs = options?.maxAgeMs ?? 5 * 60_000;
  if (!options?.force) {
    const hit = getCached<TemplateDoc[]>(key, maxAgeMs);
    if (hit) return hit;
  }

  return dedupe(key, async () => {
    const db = getFirebaseDb();
    const snap = await getDocs(
      query(collection(db, "templates"), where("coachId", "==", coachUid))
    );
    const list = snap.docs
      .map((d) => ({ ...(d.data() as TemplateDoc), id: d.id }))
      .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    setCached(key, list);
    return list;
  });
}
