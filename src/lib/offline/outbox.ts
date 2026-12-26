import type { ExerciseDoc } from "@/types/exercise";
import type { ScheduledSessionDoc } from "@/types/routine";
import type { WorkoutLogDoc } from "@/types/workout";

export interface OfflineWeekSnapshot {
  savedAt: string;
  sessions: ScheduledSessionDoc[];
  exercises: ExerciseDoc[];
}

export type OfflineOutboxItem =
  | {
      id: string;
      kind: "workout_complete";
      createdAt: string;
      sessionId: string;
      logDoc: WorkoutLogDoc;
      runningPayload?: {
        clientId: string;
        date: string;
        title: string;
        distanceKm: number;
        movingTimeSec: number;
        avgHr?: number | null;
        elevationGainM?: number | null;
        notes?: string;
      } | null;
    }
  | {
      id: string;
      kind: "running_log";
      createdAt: string;
      payload: {
        clientId: string;
        date: string;
        title: string;
        distanceKm: number;
        movingTimeSec: number;
        avgHr?: number | null;
        elevationGainM?: number | null;
        notes?: string;
      };
    };

const WEEK_CACHE_PREFIX = "df_offline_week_";
const OUTBOX_PREFIX = "df_offline_outbox_";

export function saveOfflineWeekSnapshot(
  uid: string,
  sessions: ScheduledSessionDoc[],
  exercises: ExerciseDoc[]
) {
  try {
    const snap: OfflineWeekSnapshot = {
      savedAt: new Date().toISOString(),
      sessions,
      exercises,
    };
    window.localStorage.setItem(
      `${WEEK_CACHE_PREFIX}${uid}`,
      JSON.stringify(snap)
    );
  } catch {
    // ignore storage quota errors
  }
}

export function loadOfflineWeekSnapshot(uid: string): OfflineWeekSnapshot | null {
  try {
    const raw = window.localStorage.getItem(`${WEEK_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    return JSON.parse(raw) as OfflineWeekSnapshot;
  } catch {
    return null;
  }
}

export function markOfflineSessionCompleted(uid: string, sessionId: string) {
  const snap = loadOfflineWeekSnapshot(uid);
  if (!snap) return;
  snap.sessions = snap.sessions.map((s) =>
    s.id === sessionId ? { ...s, status: "completed" } : s
  );
  saveOfflineWeekSnapshot(uid, snap.sessions, snap.exercises);
}

export function getOfflineOutbox(uid: string): OfflineOutboxItem[] {
  try {
    const raw = window.localStorage.getItem(`${OUTBOX_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineOutboxItem[]) : [];
  } catch {
    return [];
  }
}

export function setOfflineOutbox(uid: string, items: OfflineOutboxItem[]) {
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(`${OUTBOX_PREFIX}${uid}`);
    } else {
      window.localStorage.setItem(
        `${OUTBOX_PREFIX}${uid}`,
        JSON.stringify(items)
      );
    }
  } catch {
    // ignore
  }
}

export function enqueueOfflineItem(uid: string, item: OfflineOutboxItem) {
  const current = getOfflineOutbox(uid);
  setOfflineOutbox(uid, [...current, item]);
}
