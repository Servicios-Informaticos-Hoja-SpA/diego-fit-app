"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize2,
  Play,
  Target,
  RefreshCw,
  Timer,
  Video,
  WifiOff,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  BrandMediaPlaceholder,
  extractInstagramEmbedUrl,
  isDirectVideoUrl,
  YouTubeFacade,
} from "@/components/media/YouTubeFacade";
import { TacticalBoardCanvas } from "@/components/tactical/TacticalBoardCanvas";
import { TacticalBoardViewerModal } from "@/components/tactical/TacticalBoardViewerModal";
import { BackButton } from "@/components/ui/BackButton";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/ToastProvider";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  enqueueOfflineItem,
  loadOfflineWeekSnapshot,
  markOfflineSessionCompleted,
} from "@/lib/offline/outbox";
import { getYouTubeThumbnailUrl } from "@/lib/media/youtube";
import { parseGpxFile } from "@/lib/running/gpx";
import {
  computeRunningStagesTimeline,
  formatOffsetClock,
  formatWallClock,
} from "@/lib/running/stages";
import { formatPaceSecPerKm } from "@/types/running";
import type { ExerciseDoc } from "@/types/exercise";
import {
  BLOCK_FORMAT_LABELS,
  flattenSessionBlocks,
  PHASE_LABELS,
  type ScheduledSessionDoc,
  type SessionItem,
} from "@/types/routine";
import type { TacticalBoardDoc } from "@/types/tactical";
import type { UserDoc } from "@/types/user";
import type {
  LoggedExerciseEntry,
  LoggedSet,
  WorkoutLogDoc,
} from "@/types/workout";

interface WorkoutRunnerProps {
  sessionId: string;
  mode: "client" | "coach";
}

interface FlatItemMeta {
  item: SessionItem;
  phaseLabel: string;
  blockName: string;
  blockFormat: string;
  blockTimeCapSec?: number | null;
}

const FEEDBACK_CHIPS = [
  "Esfuerzo percibido (RPE)",
  "Sensaciones físicas",
  "Molestia o fatiga",
  "Cargas cómodas / pesadas",
];

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(safe / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function playBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
    if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
  } catch {
    // Ignore audio restrictions
  }
}

export function WorkoutRunner({ sessionId, mode }: WorkoutRunnerProps) {
  const { profile, loading: authLoading, getIdToken } = useAuth();
  const toast = useToast();
  const router = useRouter();

  const [session, setSession] = useState<ScheduledSessionDoc | null>(null);
  const [clientDoc, setClientDoc] = useState<UserDoc | null>(null);
  const [exercisesMap, setExercisesMap] = useState<Map<string, ExerciseDoc>>(
    new Map()
  );
  const [boardsMap, setBoardsMap] = useState<Map<string, TacticalBoardDoc>>(
    new Map()
  );
  const [lastLoads, setLastLoads] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lockBlockedMessage, setLockBlockedMessage] = useState<string | null>(
    null
  );
  const [isOffline, setIsOffline] = useState(false);

  // Runner workflow stage: preview -> active -> review
  const [stage, setStage] = useState<"preview" | "active" | "review">("preview");
  const [viewMode, setViewMode] = useState<"focus" | "full">("focus");
  const [activeIndex, setActiveIndex] = useState(0);

  // Live workout state
  const [entries, setEntries] = useState<LoggedExerciseEntry[]>([]);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [restRemainingSec, setRestRemainingSec] = useState(0);
  const [exerciseTimerSec, setExerciseTimerSec] = useState(0);
  const [exerciseTimerRunning, setExerciseTimerRunning] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Running session actuals (Prescripto vs. Real)
  const [runDistKm, setRunDistKm] = useState("");
  const [runDurMin, setRunDurMin] = useState("");
  const [runAvgHr, setRunAvgHr] = useState("");
  const [runElevM, setRunElevM] = useState("");
  const [runStartTime, setRunStartTime] = useState("07:30");

  // Modals (video in full-routine view, fullscreen tactical board, exercise substitution)
  const [videoModalExercise, setVideoModalExercise] =
    useState<ExerciseDoc | null>(null);
  const [fullscreenBoard, setFullscreenBoard] =
    useState<TacticalBoardDoc | null>(null);
  const [substituteEntryIdx, setSubstituteEntryIdx] = useState<number | null>(
    null
  );

  const lockHeldRef = useRef(false);
  const draftKey = `df_workout_draft_${sessionId}`;

  // Monitor online/offline state
  useEffect(() => {
    const syncOnline = () => setIsOffline(!navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  // Redirect cleanly if unauthenticated once AuthProvider settles
  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
    }
  }, [authLoading, profile, router]);

  // Load session, exercises, tactical boards, last real loads, and any saved draft
  useEffect(() => {
    if (authLoading || !profile || !sessionId) return;
    let cancelled = false;

    async function load() {
      try {
        const db = getFirebaseDb();
        let sess: ScheduledSessionDoc | null = null;
        try {
          const sessSnap = await getDoc(doc(db, "scheduledSessions", sessionId));
          if (sessSnap.exists()) {
            sess = {
              ...(sessSnap.data() as ScheduledSessionDoc),
              id: sessSnap.id,
            };
          }
        } catch {
          // Offline fallback below
        }

        const offlineSnap = loadOfflineWeekSnapshot(profile!.uid);
        if (!sess && offlineSnap) {
          sess = offlineSnap.sessions.find((s) => s.id === sessionId) ?? null;
        }

        if (!sess || cancelled) {
          setLoading(false);
          return;
        }
        setSession(sess);

        // Check active lock held by another role/user
        if (
          sess.activeLock &&
          sess.activeLock.lockedByUid !== profile!.uid &&
          Date.now() - Date.parse(sess.activeLock.heartbeatAt) < 15 * 60 * 1000
        ) {
          setLockBlockedMessage(
            sess.activeLock.lockedByRole === "client"
              ? "El alumno está registrando esta sesión en vivo en este momento."
              : "Tu entrenador está dirigiendo y registrando esta sesión en vivo."
          );
        }

        if (mode === "coach") {
          try {
            const cSnap = await getDoc(doc(db, "users", sess.clientId));
            if (cSnap.exists() && !cancelled) {
              setClientDoc(cSnap.data() as UserDoc);
            }
          } catch {
            // Non-blocking
          }
        }

        // Gather referenced exercise & tactical board IDs
        const exIds = new Set<string>();
        const boardIds = new Set<string>();
        for (const ph of sess.phases ?? []) {
          for (const blk of ph.blocks ?? []) {
            for (const it of blk.items ?? []) {
              if (it.exerciseId) exIds.add(it.exerciseId);
              if (it.tacticalBoardId) boardIds.add(it.tacticalBoardId);
            }
          }
        }

        const nextExMap = new Map<string, ExerciseDoc>();
        if (offlineSnap) {
          for (const ex of offlineSnap.exercises) {
            nextExMap.set(ex.id, ex);
          }
        }
        await Promise.all(
          Array.from(exIds).map(async (id) => {
            try {
              const snap = await getDoc(doc(db, "exercises", id));
              if (snap.exists()) {
                const ex = { ...(snap.data() as ExerciseDoc), id: snap.id };
                nextExMap.set(id, ex);
                for (const altId of ex.alternativeExerciseIds ?? []) {
                  if (!nextExMap.has(altId)) {
                    try {
                      const altSnap = await getDoc(doc(db, "exercises", altId));
                      if (altSnap.exists()) {
                        nextExMap.set(altId, {
                          ...(altSnap.data() as ExerciseDoc),
                          id: altSnap.id,
                        });
                      }
                    } catch {
                      // Non-blocking
                    }
                  }
                }
              }
            } catch {
              // Non-blocking
            }
          })
        );

        const nextBoardsMap = new Map<string, TacticalBoardDoc>();
        await Promise.all(
          Array.from(boardIds).map(async (id) => {
            try {
              const snap = await getDoc(doc(db, "tacticalBoards", id));
              if (snap.exists()) {
                nextBoardsMap.set(id, {
                  ...(snap.data() as TacticalBoardDoc),
                  id: snap.id,
                });
              }
            } catch {
              // Non-blocking
            }
          })
        );

        // Load client's previous workoutLogs to compute subtle "Last time" hint (non-blocking)
        const prevLoadMap: Record<string, string> = {};
        const prevNumericWeight: Record<string, number> = {};
        try {
          const logsSnap = await getDocs(
            query(
              collection(db, "workoutLogs"),
              where("clientId", "==", sess.clientId)
            )
          );
          const logs = logsSnap.docs
            .map((d) => d.data() as WorkoutLogDoc)
            .sort((a, b) => b.completedAt.localeCompare(a.completedAt));

          for (const log of logs) {
            for (const entry of log.entries ?? []) {
              if (!entry.exerciseId || prevLoadMap[entry.exerciseId]) continue;
              const doneSet = entry.sets.find((s) => s.completed);
              if (doneSet) {
                const parts = [];
                if (doneSet.actualWeight) {
                  parts.push(`${doneSet.actualWeight} kg`);
                  prevNumericWeight[entry.exerciseId] = doneSet.actualWeight;
                }
                if (doneSet.actualReps) parts.push(`× ${doneSet.actualReps}`);
                if (doneSet.actualTimeSec) parts.push(`${doneSet.actualTimeSec}s`);
                if (parts.length > 0) {
                  prevLoadMap[entry.exerciseId] = parts.join(" ");
                }
              }
            }
          }
        } catch {
          // Non-blocking if offline or no logs yet
        }

        if (!cancelled) {
          setExercisesMap(nextExMap);
          setBoardsMap(nextBoardsMap);
          setLastLoads(prevLoadMap);

          // Check localStorage draft for mid-workout resume
          let restored = false;
          try {
            const rawDraft = window.localStorage.getItem(draftKey);
            if (rawDraft) {
              const parsed = JSON.parse(rawDraft) as {
                entries: LoggedExerciseEntry[];
                elapsedSec: number;
              };
              if (Array.isArray(parsed.entries) && parsed.entries.length > 0) {
                setEntries(parsed.entries);
                setElapsedSec(parsed.elapsedSec || 0);
                restored = true;
              }
            }
          } catch {
            // Ignore draft parse errors
          }

          if (!restored) {
            const initialEntries: LoggedExerciseEntry[] = [];
            for (const ph of sess.phases ?? []) {
              for (const blk of ph.blocks ?? []) {
                for (const it of blk.items ?? []) {
                  const fallbackW =
                    it.exerciseId && prevNumericWeight[it.exerciseId]
                      ? prevNumericWeight[it.exerciseId]
                      : null;
                  initialEntries.push({
                    itemId: it.id,
                    itemType: it.itemType,
                    exerciseId: it.exerciseId,
                    exerciseNameSnapshot: it.exerciseNameSnapshot,
                    substitutedFromName: null,
                    tacticalBoardId: it.tacticalBoardId,
                    notes: it.notes ?? "",
                    sets: it.sets.map((s) => ({
                      setNumber: s.setNumber,
                      prescribedReps: s.targetReps ?? "",
                      prescribedWeight: s.targetWeight ?? null,
                      actualReps: s.targetReps ?? "",
                      actualWeight: s.targetWeight ?? fallbackW,
                      actualTimeSec: s.targetTimeSec ?? null,
                      actualDistanceM: s.targetDistanceM ?? null,
                      actualRpe: s.targetRpe ?? null,
                      completed: false,
                    })),
                  });
                }
              }
            }
            setEntries(initialEntries);
          }
        }
      } catch (err) {
        console.error("[WorkoutRunner] Load failed:", err);
        if (!cancelled) {
          setLoadError(
            "No se pudo cargar la sesión. Verifica tu conexión o permisos."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [authLoading, profile, sessionId, mode, draftKey]);

  const flatMeta: FlatItemMeta[] = useMemo(() => {
    if (!session) return [];
    const list: FlatItemMeta[] = [];
    for (const ph of session.phases) {
      for (const blk of ph.blocks) {
        for (const it of blk.items) {
          list.push({
            item: it,
            phaseLabel: PHASE_LABELS[ph.phase],
            blockName: blk.name,
            blockFormat: BLOCK_FORMAT_LABELS[blk.format],
            blockTimeCapSec: blk.timeCapSec,
          });
        }
      }
    }
    return list;
  }, [session]);

  // Autosave workout draft in localStorage during active stage
  useEffect(() => {
    if (stage !== "active" || entries.length === 0) return;
    try {
      window.localStorage.setItem(
        draftKey,
        JSON.stringify({ entries, elapsedSec })
      );
    } catch {
      // Ignore quota errors
    }
  }, [stage, entries, elapsedSec, draftKey]);

  // Main workout stopwatch
  useEffect(() => {
    if (stage !== "active") return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [stage]);

  // Rest countdown timer
  useEffect(() => {
    if (restRemainingSec <= 0) return;
    const id = window.setInterval(() => {
      setRestRemainingSec((prev) => {
        if (prev <= 1) {
          playBeep();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [restRemainingSec]);

  // Exercise / Interval countdown timer
  useEffect(() => {
    if (!exerciseTimerRunning || exerciseTimerSec <= 0) return;
    const id = window.setInterval(() => {
      setExerciseTimerSec((prev) => {
        if (prev <= 1) {
          playBeep();
          setExerciseTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [exerciseTimerRunning, exerciseTimerSec]);

  const releaseLock = useCallback(async () => {
    if (!lockHeldRef.current) return;
    lockHeldRef.current = false;
    try {
      const token = await getIdToken();
      if (!token) return;
      await fetch(`/api/sessions/${sessionId}/lock`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Offline — lock expires naturally via TTL
    }
  }, [getIdToken, sessionId]);

  // Release lock cleanly on unmount if still held
  useEffect(() => {
    return () => {
      void releaseLock();
    };
  }, [releaseLock]);

  async function handleStartSession() {
    setLockBlockedMessage(null);
    if (navigator.onLine) {
      try {
        const token = await getIdToken();
        if (token) {
          const res = await fetch(`/api/sessions/${sessionId}/lock`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.status === 409) {
            const data = await res.json();
            setLockBlockedMessage(
              data.error || "Sesión bloqueada temporalmente por otro usuario."
            );
            return;
          }
          if (res.ok) {
            lockHeldRef.current = true;
          }
        }
      } catch {
        // Proceed offline using local persistence
      }
    }
    setStage("active");
  }

  function updateLoggedSet(
    entryIdx: number,
    setIdx: number,
    patch: Partial<LoggedSet>,
    autoStartRestSec?: number | null
  ) {
    setEntries((prev) =>
      prev.map((ent, eIdx) => {
        if (eIdx !== entryIdx) return ent;
        return {
          ...ent,
          sets: ent.sets.map((s, sIdx) =>
            sIdx === setIdx ? { ...s, ...patch } : s
          ),
        };
      })
    );

    if (patch.completed && autoStartRestSec && autoStartRestSec > 0) {
      setRestRemainingSec(autoStartRestSec);
    }
  }

  function handleSubstituteExercise(entryIdx: number, altEx: ExerciseDoc) {
    setEntries((prev) =>
      prev.map((ent, idx) =>
        idx === entryIdx
          ? {
              ...ent,
              substitutedFromName:
                ent.substitutedFromName || ent.exerciseNameSnapshot,
              exerciseId: altEx.id,
              exerciseNameSnapshot: altEx.name,
            }
          : ent
      )
    );
    setSubstituteEntryIdx(null);
  }

  const summaryStats = useMemo(() => {
    let completedSets = 0;
    let totalSets = 0;
    let totalVolumeKg = 0;

    const parseRepsCount = (raw?: string | null): number => {
      if (!raw) return 0;
      const matches = String(raw).match(/\d+(?:\.\d+)?/g);
      if (!matches || matches.length === 0) return 0;
      if (matches.length >= 2) {
        // Range like "8-10" -> use average (9)
        return (Number(matches[0]) + Number(matches[1])) / 2;
      }
      return Number(matches[0]) || 0;
    };

    for (const ent of entries) {
      if (ent.itemType === "tactical_board") continue;
      for (const s of ent.sets) {
        totalSets += 1;
        if (s.completed) {
          completedSets += 1;
          const repsNum = parseRepsCount(s.actualReps || s.prescribedReps);
          const weightNum = Number(s.actualWeight ?? s.prescribedWeight ?? 0);
          if (repsNum > 0 && Number.isFinite(weightNum) && weightNum > 0) {
            totalVolumeKg += repsNum * weightNum;
          }
        }
      }
    }

    return {
      completedSets,
      totalSets,
      totalVolumeKg: Math.round(totalVolumeKg),
    };
  }, [entries]);

  async function handleConfirmFinish() {
    if (!session || !profile) return;
    setSubmitting(true);
    try {
      const db = getFirebaseDb();
      const nowIso = new Date().toISOString();
      const logRef = doc(collection(db, "workoutLogs"));

      const logDoc: WorkoutLogDoc = {
        id: logRef.id,
        sessionId: session.id,
        clientId: session.clientId,
        coachId: session.coachId,
        scheduledDate: session.date,
        completedAt: nowIso,
        completedByUid: profile.uid,
        completedByRole: profile.role,
        durationSec: elapsedSec,
        totalVolumeKg: summaryStats.totalVolumeKg,
        entries,
        clientFeedback: feedback.trim() || null,
        postNotes: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const runningPayload =
        session.type === "running" &&
        Number(runDistKm) > 0 &&
        Number(runDurMin) > 0
          ? {
              clientId: session.clientId,
              date: session.date,
              title: session.title,
              distanceKm: Number(runDistKm),
              movingTimeSec: Math.round(Number(runDurMin) * 60),
              avgHr: runAvgHr ? Number(runAvgHr) : null,
              elevationGainM: runElevM ? Number(runElevM) : null,
              notes: feedback.trim(),
            }
          : null;

      if (!navigator.onLine && mode === "client") {
        enqueueOfflineItem(profile.uid, {
          id: `off_${Date.now()}`,
          kind: "workout_complete",
          createdAt: nowIso,
          sessionId: session.id,
          logDoc,
          runningPayload,
        });
        markOfflineSessionCompleted(profile.uid, session.id);
        try {
          window.localStorage.removeItem(draftKey);
        } catch {
          // Ignore
        }
        toast.success("Guardado en tu teléfono · Se subirá al volver la señal.");
        router.replace(
          profile.role === "client" ? "/hoy" : "/coach/mi-entreno"
        );
        return;
      }

      const cleanLog = JSON.parse(JSON.stringify(logDoc));
      await setDoc(logRef, cleanLog);

      if (runningPayload) {
        try {
          const token = await getIdToken();
          if (token) {
            await fetch("/api/running/logs", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify(runningPayload),
            });
          }
        } catch {
          // Non-blocking: workoutLog + session completion already succeeded
        }
      }

      await updateDoc(doc(db, "scheduledSessions", session.id), {
        status: "completed",
        activeLock: null,
        updatedAt: nowIso,
      });

      lockHeldRef.current = false;
      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // Ignore
      }

      router.replace(
        mode === "coach"
          ? `/coach/alumnos/${session.clientId}`
          : profile.role === "client"
          ? "/hoy"
          : "/coach/mi-entreno"
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex flex-col animate-pulse">
        <header
          className="sticky top-0 z-30 border-b border-border bg-background/95 px-4 pb-3"
          style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}
        >
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
            <div className="h-8 w-20 rounded-full bg-secondary" />
            <div className="h-5 w-16 rounded bg-secondary/70" />
          </div>
        </header>
        <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 pt-5 space-y-5">
          <div className="space-y-2 border-b border-border pb-5">
            <div className="h-3 w-40 rounded bg-secondary/70" />
            <div className="h-9 w-64 max-w-full rounded bg-secondary" />
          </div>
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl border border-border bg-card p-4 space-y-3"
            >
              <div className="h-4 w-36 rounded bg-secondary" />
              <div className="h-12 w-full rounded-xl bg-secondary/60" />
              <div className="h-12 w-full rounded-xl bg-secondary/60" />
            </div>
          ))}
          {isOffline && (
            <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground pt-2">
              <WifiOff className="h-3.5 w-3.5 text-destructive" />
              Sin conexión · buscando copia guardada en tu dispositivo...
            </div>
          )}
        </main>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 bg-background text-center">
        <p className="text-sm text-muted-foreground">
          {loadError || "Sesión no encontrada."}
        </p>
        <BackButton label="Volver" onClick={() => router.back()} />
      </div>
    );
  }

  const currentMeta = flatMeta[activeIndex];
  const currentEntry = entries[activeIndex];
  const currentExercise = currentEntry?.exerciseId
    ? exercisesMap.get(currentEntry.exerciseId)
    : undefined;
  const currentBoard = currentEntry?.tacticalBoardId
    ? boardsMap.get(currentEntry.tacticalBoardId)
    : undefined;

  const isZeroScrollFocus =
    !lockBlockedMessage &&
    stage === "active" &&
    viewMode === "focus" &&
    entries.length > 0 &&
    session.type !== "running";

  return (
    <div
      className={`min-h-screen bg-background text-foreground flex flex-col overflow-x-hidden ${
        isZeroScrollFocus
          ? "mobile-landscape:h-[100dvh] mobile-landscape:min-h-0 mobile-landscape:overflow-hidden"
          : ""
      }`}
    >
      {/* Calm Minimal Top Bar (solid opaque to avoid iOS PWA top blur + ultra-slim landscape mode) */}
      <header
        className="sticky top-0 z-30 border-b border-border bg-background px-4 pb-3 mobile-landscape:pb-1.5 pwa-landscape-safe-x"
        style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.5rem)" }}
      >
        <div className="max-w-3xl landscape-wide:max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {mode === "coach" && (
                <>
                  <BackButton
                    label="Salir"
                    onClick={async () => {
                      await releaseLock();
                      router.back();
                    }}
                    className="h-8 px-3 mobile-landscape:h-7 mobile-landscape:px-2.5"
                  />
                  <span className="h-2 w-2 rounded-full bg-brand-accent shrink-0" />
                  <span className="truncate">
                    {clientDoc
                      ? `${clientDoc.firstName} ${clientDoc.lastName}`
                      : "En vivo"}
                  </span>
                </>
              )}
              {mode === "client" && (
                <BackButton
                  label="Salir"
                  onClick={async () => {
                    await releaseLock();
                    router.push(
                      profile?.role === "client" ? "/hoy" : "/coach/mi-entreno"
                    );
                  }}
                  className="h-8 px-3 mobile-landscape:h-7 mobile-landscape:px-2.5"
                />
              )}
              {isOffline && (
                <span className="inline-flex items-center gap-1 text-destructive shrink-0">
                  <WifiOff className="h-3.5 w-3.5" /> Offline
                </span>
              )}
            </div>
            {mode === "coach" && stage === "active" && (
              <div className="text-[11px] text-muted-foreground mt-0.5 truncate mobile-landscape:hidden">
                Perfil del alumno bloqueado (sin colisión)
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Compact Enfoque/Lista switcher in mobile-landscape header to save vertical space */}
            {stage === "active" && entries.length > 0 && (
              <div className="hidden mobile-landscape:inline-flex items-center p-0.5 rounded-lg bg-secondary border border-border">
                <button
                  type="button"
                  onClick={() => setViewMode("focus")}
                  className="px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                  style={{
                    backgroundColor:
                      viewMode === "focus" ? "var(--card)" : "transparent",
                    color:
                      viewMode === "focus"
                        ? "var(--foreground)"
                        : "var(--muted-foreground)",
                  }}
                >
                  <Target className="h-3 w-3" />
                  {activeIndex + 1}/{entries.length}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("full")}
                  className="px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                  style={{
                    backgroundColor:
                      viewMode === "full" ? "var(--card)" : "transparent",
                    color:
                      viewMode === "full"
                        ? "var(--foreground)"
                        : "var(--muted-foreground)",
                  }}
                >
                  <List className="h-3 w-3" />
                  Lista
                </button>
              </div>
            )}

            {stage === "active" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-bold tabular-metrics">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-accent animate-pulse" />
                {formatClock(elapsedSec)}
              </span>
            )}
            {stage === "active" && (
              <Button
                size="sm"
                onClick={() => setStage("review")}
                className="rounded-full text-xs font-bold uppercase tracking-wider h-8 mobile-landscape:h-7 px-3.5 mobile-landscape:px-3 whitespace-nowrap"
              >
                <span className="sm:hidden">Cerrar</span>
                <span className="hidden sm:inline">Revisar y cerrar</span>
              </Button>
            )}
          </div>
        </div>
        {/* Live session progress bar */}
        {stage === "active" && summaryStats.totalSets > 0 && (
          <div className="absolute bottom-0 inset-x-0 h-[2px] bg-secondary">
            <div
              className="h-full bg-brand-accent transition-all duration-300"
              style={{
                width: `${Math.round(
                  (summaryStats.completedSets / summaryStats.totalSets) * 100
                )}%`,
              }}
            />
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main
        className={`flex-1 max-w-3xl landscape-wide:max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pwa-landscape-safe-x ${
          isZeroScrollFocus
            ? "pb-36 landscape-wide:pb-8 mobile-landscape:min-h-0 mobile-landscape:overflow-hidden mobile-landscape:pt-2 mobile-landscape:pb-2 mobile-landscape:flex mobile-landscape:flex-col"
            : stage === "active" && viewMode === "focus"
            ? "pb-36 landscape-wide:pb-8 mobile-landscape:pt-3 space-y-5 mobile-landscape:space-y-3"
            : "pb-36 mobile-landscape:pt-3 mobile-landscape:pb-20 space-y-5 mobile-landscape:space-y-3"
        }`}
      >
        {lockBlockedMessage && (
          <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-3">
            <h1 className="font-display text-2xl font-extrabold uppercase tracking-tight">
              {session.title}
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {lockBlockedMessage}
            </p>
            <BackButton label="Volver" onClick={() => router.back()} />
          </div>
        )}

        {/* STAGE 1: PREVIEW (Modernized Hero + Block Cards) */}
        {!lockBlockedMessage && stage === "preview" && (() => {
          const previewBlocks = flattenSessionBlocks(session.phases).filter(
            (b) => b.items.length > 0
          );
          const totalItems = previewBlocks.reduce(
            (acc, b) => acc + b.items.length,
            0
          );
          return (
            <div className="space-y-4 sm:space-y-5 pb-6">
              <div className="rounded-2xl border border-border bg-card p-4 sm:p-6 space-y-3.5">
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none break-words">
                  {session.title}
                </h1>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  <span className="rounded-full border border-border bg-secondary/50 px-2.5 py-0.5 text-muted-foreground tabular-metrics">
                    {session.date}
                  </span>
                  {session.estimatedMinutes ? (
                    <span className="rounded-full border border-border bg-secondary/50 px-2.5 py-0.5 text-foreground tabular-metrics">
                      {session.estimatedMinutes} min
                    </span>
                  ) : null}
                  {totalItems > 0 && (
                    <span className="rounded-full border border-border bg-secondary/50 px-2.5 py-0.5 text-foreground tabular-metrics">
                      {previewBlocks.length} bloque(s) · {totalItems} ítem(s)
                    </span>
                  )}
                  {session.focusTags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-brand-accent/30 bg-brand-accent/10 px-2.5 py-0.5 text-brand-accent"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                {session.coachNotes && (
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed rounded-xl bg-secondary/35 border border-border px-3.5 py-2.5">
                    {session.coachNotes}
                  </p>
                )}

                <Button
                  onClick={handleStartSession}
                  className="w-full rounded-full h-11 text-xs font-extrabold uppercase tracking-widest gap-2"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {elapsedSec > 0
                    ? "Reanudar entrenamiento"
                    : mode === "coach"
                    ? "Iniciar registro presencial en vivo"
                    : "Iniciar entrenamiento"}
                </Button>
              </div>

              {/* Block Breakdown Preview */}
              {previewBlocks.length > 0 && (
                <div className="grid grid-cols-1 landscape-wide:grid-cols-2 gap-3.5">
                  {previewBlocks.map((blk) => (
                    <div
                      key={blk.id}
                      className="rounded-2xl border border-border bg-card overflow-hidden"
                    >
                      <div className="px-4 py-2.5 border-b border-border bg-secondary/20 flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-brand-accent truncate">
                          {blk.name}
                        </span>
                        <span className="text-[11px] font-medium text-muted-foreground shrink-0">
                          {BLOCK_FORMAT_LABELS[blk.format]}
                        </span>
                      </div>
                      <div className="divide-y divide-border px-4">
                        {blk.items.map((it) => {
                          const ex = it.exerciseId
                            ? exercisesMap.get(it.exerciseId)
                            : undefined;
                          const thumb = ex?.youtubeVideoId
                            ? getYouTubeThumbnailUrl(ex.youtubeVideoId)
                            : ex?.fallbackMediaUrl;
                          const s0 = it.sets[0];
                          return (
                            <div
                              key={it.id}
                              className="py-2.5 flex items-center gap-3"
                            >
                              {it.itemType === "exercise" && (
                                <div className="w-14 aspect-video rounded-lg overflow-hidden border border-border bg-secondary shrink-0">
                                  {thumb ? (
                                    extractInstagramEmbedUrl(thumb) ? (
                                      <div className="h-full w-full flex items-center justify-center bg-gradient-to-br from-fuchsia-600/30 via-rose-500/25 to-amber-400/25 text-foreground">
                                        <Play className="h-3.5 w-3.5 fill-current" />
                                      </div>
                                    ) : isDirectVideoUrl(thumb) ? (
                                      <video
                                        src={thumb}
                                        muted
                                        playsInline
                                        preload="metadata"
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      /* eslint-disable-next-line @next/next/no-img-element */
                                      <img
                                        src={thumb}
                                        alt={it.exerciseNameSnapshot}
                                        className="h-full w-full object-cover"
                                      />
                                    )
                                  ) : (
                                    <BrandMediaPlaceholder compact />
                                  )}
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-semibold truncate">
                                  {it.exerciseNameSnapshot}
                                </div>
                                <div className="text-xs text-muted-foreground tabular-metrics">
                                  {it.itemType === "tactical_board"
                                    ? "Pizarra táctica interactiva"
                                    : `${it.sets.length} series${
                                        s0?.targetReps
                                          ? ` × ${s0.targetReps}`
                                          : ""
                                      }${
                                        s0?.targetWeight
                                          ? ` · ${s0.targetWeight} kg`
                                          : ""
                                      }${
                                        s0?.targetTimeSec
                                          ? ` · ${s0.targetTimeSec}s`
                                          : ""
                                      }`}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* STAGE 2: RUNNING ACTUALS CARD (Prescripto vs. Real) */}
        {!lockBlockedMessage &&
          stage === "active" &&
          session.type === "running" && (
            <div className="rounded-2xl border border-brand-accent/30 bg-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-brand-accent">
                    <Activity className="h-3.5 w-3.5" />
                    Registro de corrida (Prescripto vs. Real)
                  </div>
                  {session.runningPlan && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Objetivo: {session.runningPlan.kind}
                      {session.runningPlan.targetDistanceKm
                        ? ` · ${session.runningPlan.targetDistanceKm} km`
                        : ""}
                      {session.runningPlan.targetDurationMin
                        ? ` · ${session.runningPlan.targetDurationMin} min`
                        : ""}
                      {session.runningPlan.targetPace
                        ? ` · ${session.runningPlan.targetPace} /km`
                        : ""}
                      {session.runningPlan.targetZone
                        ? ` · ${session.runningPlan.targetZone}`
                        : ""}
                    </p>
                  )}
                  {session.runningPlan?.intervalsDetail && (
                    <p className="text-xs text-foreground mt-1">
                      {session.runningPlan.intervalsDetail}
                    </p>
                  )}
                </div>
                <label className="cursor-pointer rounded-full border border-border bg-secondary px-3 py-1.5 text-xs font-semibold hover:border-brand-accent shrink-0">
                  Importar .GPX
                  <input
                    type="file"
                    accept=".gpx,application/gpx+xml"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const g = await parseGpxFile(f);
                      if (!g) return;
                      if (g.distanceKm) setRunDistKm(g.distanceKm);
                      if (g.durationMin) setRunDurMin(g.durationMin);
                      if (g.elevationGainM) setRunElevM(g.elevationGainM);
                    }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Distancia real (km)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={runDistKm}
                    onChange={(e) => setRunDistKm(e.target.value)}
                    placeholder={
                      session.runningPlan?.targetDistanceKm
                        ? String(session.runningPlan.targetDistanceKm)
                        : "8.0"
                    }
                    className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm tabular-metrics"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Tiempo real (min)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={runDurMin}
                    onChange={(e) => setRunDurMin(e.target.value)}
                    placeholder={
                      session.runningPlan?.targetDurationMin
                        ? String(session.runningPlan.targetDurationMin)
                        : "42"
                    }
                    className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm tabular-metrics"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    FC prom. (bpm)
                  </label>
                  <input
                    type="number"
                    min="40"
                    max="240"
                    value={runAvgHr}
                    onChange={(e) => setRunAvgHr(e.target.value)}
                    placeholder="152"
                    className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm tabular-metrics"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Desnivel + (m)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={runElevM}
                    onChange={(e) => setRunElevM(e.target.value)}
                    placeholder="90"
                    className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm tabular-metrics"
                  />
                </div>
              </div>

              {Number(runDistKm) > 0 && Number(runDurMin) > 0 && (
                <div className="text-xs font-semibold text-brand-accent tabular-metrics">
                  Ritmo real calculado:{" "}
                  {formatPaceSecPerKm(
                    (Number(runDurMin) * 60) / Number(runDistKm)
                  )}
                </div>
              )}

              {session.runningPlan?.stages &&
                session.runningPlan.stages.length > 0 && (() => {
                  const tl = computeRunningStagesTimeline(
                    session.runningPlan!.stages!
                  );
                  return (
                    <div className="rounded-xl border border-border bg-secondary/20 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                          Etapas y cambios de ritmo ({tl.totalDistanceKm} km ·{" "}
                          {Math.round(tl.totalDurationSec / 60)} min)
                        </span>
                        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span>Hora inicio:</span>
                          <input
                            type="time"
                            value={runStartTime}
                            onChange={(e) => setRunStartTime(e.target.value)}
                            className="rounded border border-input bg-card px-2 py-0.5 text-xs text-foreground tabular-metrics"
                          />
                        </label>
                      </div>
                      <div className="divide-y divide-border text-xs">
                        {tl.items.map((it) => {
                          const wallStart = formatWallClock(
                            runStartTime,
                            it.startSec
                          );
                          const wallEnd = formatWallClock(
                            runStartTime,
                            it.endSec
                          );
                          const reps = Math.max(1, it.stage.repeat ?? 1);
                          return (
                            <div
                              key={it.stage.id}
                              className="py-2 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div>
                                <span className="font-bold">
                                  {it.stage.label}
                                </span>
                                <span className="text-muted-foreground ml-2 tabular-metrics">
                                  {reps > 1 ? `${reps} × ` : ""}
                                  {it.stage.value}{" "}
                                  {it.stage.mode === "distance" ? "km" : "min"}
                                  {it.stage.targetPace
                                    ? ` @ ${it.stage.targetPace}/km`
                                    : ""}
                                  {it.stage.targetZone
                                    ? ` · ${it.stage.targetZone}`
                                    : ""}
                                </span>
                              </div>
                              <div className="tabular-metrics text-[11px] font-semibold text-brand-accent">
                                {formatOffsetClock(it.startSec)} →{" "}
                                {formatOffsetClock(it.endSec)}
                                {wallStart && wallEnd
                                  ? ` (${wallStart}–${wallEnd})`
                                  : ""}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

              {entries.length === 0 && (
                <Button
                  type="button"
                  onClick={() => setStage("review")}
                  className="w-full rounded-full font-bold uppercase tracking-wider h-11 text-xs"
                >
                  Revisar y completar corrida
                </Button>
              )}
            </div>
          )}

        {/* STAGE 2: ACTIVE WORKOUT (DUAL VIEW: FOCUS <-> FULL ROUTINE) */}
        {!lockBlockedMessage && stage === "active" && entries.length > 0 && (
          <div
            className={`space-y-4 mobile-landscape:space-y-2 ${
              isZeroScrollFocus
                ? "mobile-landscape:flex-1 mobile-landscape:min-h-0 mobile-landscape:flex mobile-landscape:flex-col"
                : ""
            }`}
          >
            {/* Dual View Switcher (hidden in mobile-landscape where it lives in the compact top bar) */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-secondary border border-border mobile-landscape:hidden">
              <button
                type="button"
                onClick={() => setViewMode("focus")}
                className="py-2 rounded-lg text-xs font-bold transition-colors"
                style={{
                  backgroundColor:
                    viewMode === "focus" ? "var(--card)" : "transparent",
                  color:
                    viewMode === "focus"
                      ? "var(--foreground)"
                      : "var(--muted-foreground)",
                }}
              >
                <span className="inline-flex items-center justify-center gap-1.5">
                  <Target className="h-3.5 w-3.5" />
                  Enfoque ({activeIndex + 1}/{entries.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("full")}
                className="py-2 rounded-lg text-xs font-bold transition-colors"
                style={{
                  backgroundColor:
                    viewMode === "full" ? "var(--card)" : "transparent",
                  color:
                    viewMode === "full"
                      ? "var(--foreground)"
                      : "var(--muted-foreground)",
                }}
              >
                <span className="inline-flex items-center justify-center gap-1.5">
                  <List className="h-3.5 w-3.5" />
                  Lista ({summaryStats.completedSets}/{summaryStats.totalSets})
                </span>
              </button>
            </div>

            {viewMode === "focus" && currentEntry && currentMeta ? (
              /* FOCUS VIEW — Zero-scroll 2-column cockpit in mobile-landscape (Left: Exercise + Media + Timers | Right: Quick Strip + Sets + Nav) */
              <div className="space-y-4 landscape-wide:grid landscape-wide:grid-cols-12 landscape-wide:gap-5 mobile-landscape:gap-3 landscape-wide:space-y-0 landscape-wide:items-start mobile-landscape:flex-1 mobile-landscape:min-h-0 mobile-landscape:items-stretch">
                {/* LEFT COLUMN: Exercise Info + Video/Board + Timers */}
                <div className="space-y-3.5 mobile-landscape:space-y-0 landscape-wide:col-span-5 landscape-wide:sticky landscape-wide:top-16 mobile-landscape:static mobile-landscape:h-full mobile-landscape:min-h-0 mobile-landscape:flex mobile-landscape:flex-col mobile-landscape:gap-2">
                  <div className="space-y-1 mobile-landscape:space-y-0.5 shrink-0">
                    <div className="flex items-center justify-between text-xs mobile-landscape:text-[10px] uppercase tracking-wider text-muted-foreground">
                      <span className="text-brand-accent font-semibold truncate">
                        {currentMeta.blockName} · {activeIndex + 1} de{" "}
                        {entries.length}
                      </span>
                      <span className="shrink-0">{currentMeta.blockFormat}</span>
                    </div>
                    <h2 className="font-display text-3xl mobile-landscape:text-lg font-extrabold uppercase tracking-tight leading-none truncate">
                      {currentEntry.exerciseNameSnapshot}
                    </h2>
                    {currentEntry.exerciseId &&
                      lastLoads[currentEntry.exerciseId] && (
                        <div className="text-xs mobile-landscape:text-[11px] text-muted-foreground tabular-metrics truncate">
                          Última marca: {lastLoads[currentEntry.exerciseId]}
                        </div>
                      )}
                    {currentEntry.notes && (
                      <p className="text-xs text-muted-foreground border-l-2 border-brand-accent pl-2.5 py-0.5 mt-1 mobile-landscape:hidden">
                        {currentEntry.notes}
                      </p>
                    )}
                  </div>

                  {/* Video Guide or Tactical Board (auto-fitted inside landscape height) */}
                  <div className="tactical-landscape-compact mobile-landscape:flex-1 mobile-landscape:min-h-0 mobile-landscape:overflow-hidden mobile-landscape:flex mobile-landscape:flex-col mobile-landscape:justify-center">
                    {currentEntry.itemType === "tactical_board" && currentBoard ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-end">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setFullscreenBoard(currentBoard)}
                            className="h-7 text-xs gap-1.5 rounded-full"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                            Pantalla completa
                          </Button>
                        </div>
                        <TacticalBoardCanvas
                          title={currentBoard.title}
                          sport={currentBoard.sport}
                          pitchType={currentBoard.pitchType}
                          steps={currentBoard.steps}
                          durationPerStepMs={currentBoard.durationPerStepMs}
                          editable={false}
                        />
                      </div>
                    ) : currentExercise ? (
                      <YouTubeFacade
                        videoId={currentExercise.youtubeVideoId}
                        title={currentExercise.name}
                        startSec={currentExercise.youtubeStartSec}
                        endSec={currentExercise.youtubeEndSec}
                        fallbackMediaUrl={currentExercise.fallbackMediaUrl}
                        autoPlayWhenVisible={
                          mode === "client" && (profile?.autoPlayVideos ?? true)
                        }
                        className="mobile-landscape:max-h-[calc(100dvh-10.5rem)] mobile-landscape:w-auto mobile-landscape:mx-auto"
                      />
                    ) : null}
                  </div>

                  {/* Optional Exercise / Interval Timer (for time-based sets or AMRAP/EMOM/Tabata) */}
                  {(currentEntry.sets[0]?.actualTimeSec ||
                    currentMeta.blockTimeCapSec) && (
                    <div className="rounded-xl border border-border bg-card px-3.5 py-2.5 mobile-landscape:px-2.5 mobile-landscape:py-1.5 flex items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-2">
                        <Timer className="h-4 w-4 text-brand-accent shrink-0" />
                        <div>
                          <div className="text-[11px] mobile-landscape:text-[9px] uppercase tracking-wider text-muted-foreground">
                            Cronómetro
                          </div>
                          <div className="text-lg mobile-landscape:text-sm font-black tabular-metrics leading-tight">
                            {formatClock(
                              exerciseTimerSec ||
                                currentEntry.sets[0]?.actualTimeSec ||
                                currentMeta.blockTimeCapSec ||
                                30
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            if (
                              !exerciseTimerRunning &&
                              exerciseTimerSec === 0
                            ) {
                              setExerciseTimerSec(
                                currentEntry.sets[0]?.actualTimeSec ||
                                  currentMeta.blockTimeCapSec ||
                                  30
                              );
                            }
                            setExerciseTimerRunning((r) => !r);
                          }}
                          className="rounded-full text-xs h-8 mobile-landscape:h-7 px-3"
                        >
                          {exerciseTimerRunning ? "Pausar" : "Iniciar"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setExerciseTimerRunning(false);
                            setExerciseTimerSec(0);
                          }}
                          className="text-xs h-8 mobile-landscape:h-7 px-2.5"
                        >
                          Saltar
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Inline Rest Timer Dock (Landscape-wide only — replaces fixed bottom bar so vertical space is maximized) */}
                  <div className="hidden landscape-wide:flex items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3.5 py-2.5 mobile-landscape:px-2.5 mobile-landscape:py-1.5 shrink-0">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        Descanso
                      </div>
                      <div
                        className="text-xl mobile-landscape:text-base font-black tabular-metrics leading-none mt-0.5"
                        style={{
                          color:
                            restRemainingSec > 0
                              ? "var(--brand-accent)"
                              : "var(--muted-foreground)",
                        }}
                      >
                        {formatClock(restRemainingSec)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setRestRemainingSec((s) => Math.max(0, s - 15))
                        }
                        className="text-xs h-8 mobile-landscape:h-7 px-2"
                      >
                        -15s
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setRestRemainingSec((s) => s + 15)}
                        className="text-xs h-8 mobile-landscape:h-7 px-2"
                      >
                        +15s
                      </Button>
                      {restRemainingSec > 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setRestRemainingSec(0)}
                          className="rounded-full text-xs font-bold h-8 mobile-landscape:h-7 px-3"
                        >
                          Saltar
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setRestRemainingSec(60)}
                          className="rounded-full text-xs h-8 mobile-landscape:h-7 px-2.5 gap-1"
                        >
                          <Play className="h-3 w-3" /> 60s
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: Quick Exercise Switcher + Live Sets Table + Navigation */}
                <div className="space-y-3.5 mobile-landscape:space-y-0 landscape-wide:col-span-7 mobile-landscape:h-full mobile-landscape:min-h-0 mobile-landscape:flex mobile-landscape:flex-col mobile-landscape:gap-2">
                  {/* Landscape Quick Exercise Switcher Strip */}
                  {entries.length > 1 && (
                    <div className="hidden landscape-wide:flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0">
                      {entries.map((ent, idx) => {
                        const allDone =
                          ent.sets.length > 0 &&
                          ent.sets.every((st) => st.completed);
                        const isCur = idx === activeIndex;
                        return (
                          <button
                            key={ent.itemId}
                            type="button"
                            onClick={() => setActiveIndex(idx)}
                            title={ent.exerciseNameSnapshot}
                            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors shrink-0 max-w-[160px]"
                            style={{
                              backgroundColor: isCur
                                ? "var(--brand-accent)"
                                : allDone
                                ? "var(--brand-accent-soft)"
                                : "var(--card)",
                              color: isCur
                                ? "var(--brand-accent-fg)"
                                : "var(--foreground)",
                              borderColor: isCur
                                ? "var(--brand-accent)"
                                : allDone
                                ? "var(--brand-accent-border)"
                                : "var(--border)",
                            }}
                          >
                            <span className="tabular-metrics font-bold">
                              {idx + 1}.
                            </span>
                            <span className="truncate">
                              {ent.exerciseNameSnapshot}
                            </span>
                            {allDone && !isCur && (
                              <Check className="h-3 w-3 text-brand-accent shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Live Set Logging Table */}
                  <div className="rounded-2xl border border-border bg-card overflow-hidden mobile-landscape:flex-1 mobile-landscape:min-h-0 mobile-landscape:overflow-y-auto">
                    <div className="grid grid-cols-12 text-[11px] mobile-landscape:text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-3.5 py-2 mobile-landscape:py-1 bg-secondary/25 border-b border-border">
                      <span className="col-span-2">Serie</span>
                      <span className="col-span-4 text-center">Peso (kg)</span>
                      <span className="col-span-4 text-center">
                        {currentEntry.sets[0]?.actualTimeSec
                          ? "Tiempo (s)"
                          : "Reps"}
                      </span>
                      <span className="col-span-2 text-right">Ok</span>
                    </div>

                    {currentEntry.sets.map((s, sIdx) => {
                      const prescribedRest =
                        currentMeta.item.sets[sIdx]?.restSec ?? 60;
                      const isTime = Boolean(s.actualTimeSec);
                      const targetHint = [
                        s.prescribedWeight ? `${s.prescribedWeight}kg` : "",
                        s.prescribedReps ? `×${s.prescribedReps}` : "",
                      ]
                        .filter(Boolean)
                        .join(" ");
                      return (
                        <div
                          key={s.setNumber}
                          className={`grid grid-cols-12 items-center gap-2 px-3.5 py-2.5 mobile-landscape:py-1.5 border-b border-border last:border-b-0 transition-colors ${
                            s.completed ? "bg-brand-accent/8" : ""
                          }`}
                        >
                          <div className="col-span-2 min-w-0">
                            <span
                              className={`text-xs font-bold tabular-metrics ${
                                s.completed
                                  ? "text-brand-accent"
                                  : "text-muted-foreground"
                              }`}
                            >
                              S{s.setNumber}
                            </span>
                            {targetHint && (
                              <div className="text-[10px] text-muted-foreground tabular-metrics truncate mobile-landscape:hidden">
                                {targetHint}
                              </div>
                            )}
                          </div>
                          <div className="col-span-4">
                            <input
                              type="number"
                              step="0.5"
                              value={s.actualWeight ?? ""}
                              onChange={(e) =>
                                updateLoggedSet(activeIndex, sIdx, {
                                  actualWeight: e.target.value
                                    ? Number(e.target.value)
                                    : null,
                                })
                              }
                              placeholder="—"
                              className="w-full rounded-lg border border-input bg-secondary px-2 py-1.5 text-center text-sm font-bold tabular-metrics"
                            />
                          </div>
                          <div className="col-span-4">
                            {isTime ? (
                              <input
                                type="number"
                                value={s.actualTimeSec ?? ""}
                                onChange={(e) =>
                                  updateLoggedSet(activeIndex, sIdx, {
                                    actualTimeSec: e.target.value
                                      ? Number(e.target.value)
                                      : null,
                                  })
                                }
                                className="w-full rounded-lg border border-input bg-secondary px-2 py-1.5 text-center text-sm font-bold tabular-metrics"
                              />
                            ) : (
                              <input
                                value={s.actualReps ?? ""}
                                onChange={(e) =>
                                  updateLoggedSet(activeIndex, sIdx, {
                                    actualReps: e.target.value,
                                  })
                                }
                                placeholder="Reps"
                                className="w-full rounded-lg border border-input bg-secondary px-2 py-1.5 text-center text-sm font-bold tabular-metrics"
                              />
                            )}
                          </div>
                          <div className="col-span-2 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                updateLoggedSet(
                                  activeIndex,
                                  sIdx,
                                  { completed: !s.completed },
                                  !s.completed ? prescribedRest : null
                                )
                              }
                              aria-label={`Marcar serie ${s.setNumber}`}
                              className="h-9 w-9 rounded-full flex items-center justify-center transition-colors"
                              style={{
                                backgroundColor: s.completed
                                  ? "var(--brand-accent)"
                                  : "transparent",
                                color: s.completed
                                  ? "var(--brand-accent-fg)"
                                  : "var(--muted-foreground)",
                                border: s.completed
                                  ? "1.5px solid var(--brand-accent)"
                                  : "1.5px solid var(--input)",
                              }}
                            >
                              <Check className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* 1-Tap Complete Next Set -> Auto Rest */}
                  {(() => {
                    const nextIdx = currentEntry.sets.findIndex(
                      (st) => !st.completed
                    );
                    if (nextIdx < 0) return null;
                    const nextSet = currentEntry.sets[nextIdx];
                    const restSec =
                      currentMeta.item.sets[nextIdx]?.restSec ?? 60;
                    return (
                      <Button
                        type="button"
                        onClick={() => {
                          updateLoggedSet(
                            activeIndex,
                            nextIdx,
                            { completed: true },
                            restSec
                          );
                        }}
                        className="w-full rounded-full font-bold uppercase tracking-wider h-11 mobile-landscape:h-8 text-xs shrink-0"
                      >
                        Completar serie {nextSet.setNumber} → Descanso ({restSec}s)
                      </Button>
                    );
                  })()}

                  {/* Prev / Substitute / Next Bar */}
                  <div className="flex items-center justify-between gap-2 pt-1 mobile-landscape:pt-0 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={activeIndex <= 0}
                      onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                      className="gap-1 mobile-landscape:h-8"
                    >
                      <ChevronLeft className="h-4 w-4" /> Anterior
                    </Button>

                    {currentExercise &&
                      currentExercise.alternativeExerciseIds.length > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSubstituteEntryIdx(activeIndex)}
                          className="text-xs gap-1.5 mobile-landscape:h-8"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Alternativa
                        </Button>
                      )}

                    {activeIndex < entries.length - 1 ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                          setActiveIndex((i) =>
                            Math.min(entries.length - 1, i + 1)
                          )
                        }
                        className="gap-1 rounded-full px-4 font-bold mobile-landscape:h-8"
                      >
                        Siguiente <ChevronRight className="h-4 w-4" />
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setStage("review")}
                        className="rounded-full px-4 font-bold uppercase mobile-landscape:h-8"
                      >
                        Revisar cierre
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* FULL ROUTINE VIEW (2-column grid in landscape-wide + same live logging & rest timer!) */
              <div className="space-y-4 landscape-wide:grid landscape-wide:grid-cols-2 landscape-wide:gap-4 landscape-wide:space-y-0 landscape-wide:items-start">
                {entries.map((entry, eIdx) => {
                  const meta = flatMeta[eIdx];
                  const ex = entry.exerciseId
                    ? exercisesMap.get(entry.exerciseId)
                    : undefined;
                  const board = entry.tacticalBoardId
                    ? boardsMap.get(entry.tacticalBoardId)
                    : undefined;

                  return (
                    <div
                      key={entry.itemId}
                      className="rounded-2xl border border-border bg-card p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs uppercase tracking-wider text-muted-foreground">
                            {meta?.blockName}
                          </div>
                          <h3 className="text-base font-extrabold uppercase tracking-tight">
                            {eIdx + 1}. {entry.exerciseNameSnapshot}
                          </h3>
                          {entry.exerciseId && lastLoads[entry.exerciseId] && (
                            <div className="text-xs text-muted-foreground tabular-metrics">
                              Última marca: {lastLoads[entry.exerciseId]}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {board && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setFullscreenBoard(board)}
                              className="h-7 text-xs gap-1"
                            >
                              <Maximize2 className="h-3.5 w-3.5" /> Pantalla completa
                            </Button>
                          )}
                          {ex && (ex.youtubeVideoId || ex.fallbackMediaUrl) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setVideoModalExercise(ex)}
                              className="h-7 text-xs gap-1"
                            >
                              <Video className="h-3.5 w-3.5" /> Video
                            </Button>
                          )}
                          {ex && ex.alternativeExerciseIds.length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setSubstituteEntryIdx(eIdx)}
                              className="h-7 text-xs"
                            >
                              Cambiar
                            </Button>
                          )}
                        </div>
                      </div>

                      {board && (
                        <TacticalBoardCanvas
                          title={board.title}
                          sport={board.sport}
                          pitchType={board.pitchType}
                          steps={board.steps}
                          durationPerStepMs={board.durationPerStepMs}
                          editable={false}
                        />
                      )}

                      <div className="divide-y divide-border">
                        {entry.sets.map((s, sIdx) => {
                          const prescribedRest =
                            meta?.item.sets[sIdx]?.restSec ?? 60;
                          return (
                            <div
                              key={s.setNumber}
                              className="grid grid-cols-12 items-center gap-2 py-2"
                            >
                              <span className="col-span-2 text-xs font-bold tabular-metrics text-muted-foreground">
                                S{s.setNumber}
                              </span>
                              <input
                                type="number"
                                step="0.5"
                                value={s.actualWeight ?? ""}
                                onChange={(e) =>
                                  updateLoggedSet(eIdx, sIdx, {
                                    actualWeight: e.target.value
                                      ? Number(e.target.value)
                                      : null,
                                  })
                                }
                                placeholder="kg"
                                className="col-span-4 rounded-lg border border-input bg-secondary px-2 py-1 text-center text-xs font-bold tabular-metrics"
                              />
                              <input
                                value={
                                  s.actualTimeSec
                                    ? `${s.actualTimeSec}s`
                                    : s.actualReps ?? ""
                                }
                                onChange={(e) =>
                                  updateLoggedSet(eIdx, sIdx, {
                                    actualReps: e.target.value,
                                  })
                                }
                                placeholder="Reps"
                                className="col-span-4 rounded-lg border border-input bg-secondary px-2 py-1 text-center text-xs font-bold tabular-metrics"
                              />
                              <div className="col-span-2 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateLoggedSet(
                                      eIdx,
                                      sIdx,
                                      { completed: !s.completed },
                                      !s.completed ? prescribedRest : null
                                    )
                                  }
                                  className="h-8 w-8 rounded-full flex items-center justify-center transition-colors"
                                  style={{
                                    backgroundColor: s.completed
                                      ? "var(--brand-accent)"
                                      : "transparent",
                                    color: s.completed
                                      ? "var(--brand-accent-fg)"
                                      : "var(--muted-foreground)",
                                    border: s.completed
                                      ? "1.5px solid var(--brand-accent)"
                                      : "1.5px solid var(--input)",
                                  }}
                                >
                                  <Check className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* STAGE 3: PRE-FINISH REVIEW & CONFIRMATION */}
        {!lockBlockedMessage && stage === "review" && (
          <div className="space-y-4 sm:space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
                  RESUMEN DE LA SESIÓN
                </h1>
                <p className="text-xs text-muted-foreground mt-1">
                  Revisa tus marcas antes de cerrar definitivamente.
                </p>
              </div>
              {summaryStats.totalSets > 0 && (
                <span className="rounded-full border border-brand-accent/40 bg-brand-accent/15 px-3 py-1 text-xs font-black text-brand-accent tabular-metrics shrink-0">
                  {Math.round(
                    (summaryStats.completedSets / summaryStats.totalSets) * 100
                  )}
                  %
                </span>
              )}
            </div>

            {/* Clean Telemetry Strip */}
            <div className="rounded-2xl border border-border bg-card grid grid-cols-3 divide-x divide-border">
              <div className="p-4">
                <div className="text-xs text-muted-foreground">Duración</div>
                <div className="text-xl font-black tabular-metrics mt-1">
                  {formatClock(elapsedSec)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-muted-foreground">Series ok</div>
                <div className="text-xl font-black tabular-metrics mt-1">
                  {summaryStats.completedSets} / {summaryStats.totalSets}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-muted-foreground">Ejercicios</div>
                <div className="text-xl font-black tabular-metrics mt-1">
                  {entries.filter((e) => e.sets.some((st) => st.completed)).length} / {entries.length}
                </div>
              </div>
            </div>
            {entries.some((e) => e.sets.some((st) => st.completed && st.actualWeight)) && (
              <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
                <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Mejores cargas de la sesión
                </div>
                <div className="divide-y divide-border">
                  {entries
                    .map((e) => {
                      const maxW = Math.max(
                        0,
                        ...e.sets
                          .filter((st) => st.completed && st.actualWeight)
                          .map((st) => Number(st.actualWeight || 0))
                      );
                      return { name: e.exerciseNameSnapshot, maxW };
                    })
                    .filter((x) => x.maxW > 0)
                    .slice(0, 5)
                    .map((x) => (
                      <div key={x.name} className="py-1.5 flex items-center justify-between text-xs">
                        <span className="font-semibold truncate pr-2">{x.name}</span>
                        <span className="font-black text-brand-accent tabular-metrics shrink-0">
                          {x.maxW} kg
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Optional Free Feedback with Suggested Topics */}
            <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Comentario para el entrenador (opcional)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FEEDBACK_CHIPS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() =>
                      setFeedback((prev) =>
                        prev ? `${prev}\n• ${topic}: ` : `• ${topic}: `
                      )
                    }
                    className="text-xs px-2.5 py-1 rounded-lg border border-border text-muted-foreground hover:text-foreground"
                  >
                    + {topic}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Escribe libremente cómo sentiste la sesión..."
                className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStage("active")}
                className="w-full sm:w-auto rounded-full px-5 h-11 text-xs font-semibold"
              >
                ← Volver a editar series
              </Button>
              <Button
                type="button"
                disabled={submitting}
                onClick={handleConfirmFinish}
                className="w-full sm:w-auto rounded-full px-6 h-11 text-xs font-extrabold uppercase tracking-wider"
              >
                {submitting ? "Guardando..." : "Confirmar y completar"}
              </Button>
            </div>
          </div>
        )}
      </main>

      {/* Persistent Rest Timer Bar (Hidden in landscape-wide Focus view where it lives in the left cockpit column) */}
      {stage === "active" && (
        <div
          className={`fixed bottom-0 inset-x-0 z-40 border-t border-border bg-card px-4 pt-3 mobile-landscape:pt-1.5 pwa-landscape-safe-x ${
            viewMode === "focus" && entries.length > 0
              ? "landscape-wide:hidden"
              : ""
          }`}
          style={{
            paddingBottom: "max(0.625rem, env(safe-area-inset-bottom, 0px))",
          }}
        >
          <div className="max-w-3xl landscape-wide:max-w-6xl mx-auto flex items-center justify-between gap-3">
            <div>
              <div className="text-xs mobile-landscape:text-[10px] uppercase tracking-wider text-muted-foreground">
                Descanso
              </div>
              <div
                className="text-2xl mobile-landscape:text-lg font-black tabular-metrics leading-none mt-0.5"
                style={{
                  color:
                    restRemainingSec > 0
                      ? "var(--brand-accent)"
                      : "var(--muted-foreground)",
                }}
              >
                {formatClock(restRemainingSec)}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setRestRemainingSec((s) => Math.max(0, s - 15))
                }
                className="text-xs h-9 mobile-landscape:h-8"
              >
                -15s
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setRestRemainingSec((s) => s + 15)}
                className="text-xs h-9 mobile-landscape:h-8"
              >
                +15s
              </Button>
              {restRemainingSec > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setRestRemainingSec(0)}
                  className="rounded-full text-xs font-bold h-9 mobile-landscape:h-8 px-4"
                >
                  Saltar
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRestRemainingSec(60)}
                  className="rounded-full text-xs h-9 mobile-landscape:h-8 px-3 gap-1"
                >
                  <Play className="h-3 w-3" /> 60s
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Tactical Board Viewer */}
      {fullscreenBoard && (
        <TacticalBoardViewerModal
          board={fullscreenBoard}
          initialFullscreen
          onClose={() => setFullscreenBoard(null)}
        />
      )}

      {/* Video Modal for Full-Routine View */}
      {videoModalExercise && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-extrabold uppercase">
                {videoModalExercise.name}
              </h3>
              <Button
                size="icon"
                variant="outline"
                onClick={() => setVideoModalExercise(null)}
                className="h-8 w-8"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <YouTubeFacade
              videoId={videoModalExercise.youtubeVideoId}
              title={videoModalExercise.name}
              startSec={videoModalExercise.youtubeStartSec}
              endSec={videoModalExercise.youtubeEndSec}
              fallbackMediaUrl={videoModalExercise.fallbackMediaUrl}
            />
            {videoModalExercise.technicalCues && (
              <p className="text-xs text-muted-foreground border-l-2 border-brand-accent pl-3">
                {videoModalExercise.technicalCues}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Approved Alternative Exercise Modal */}
      {substituteEntryIdx !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-extrabold uppercase">
                ALTERNATIVAS APROBADAS
              </h3>
              <Button
                size="icon"
                variant="outline"
                onClick={() => setSubstituteEntryIdx(null)}
                className="h-8 w-8"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="divide-y divide-border">
              {(
                exercisesMap.get(entries[substituteEntryIdx]?.exerciseId || "")
                  ?.alternativeExerciseIds ?? []
              ).map((altId) => {
                const alt = exercisesMap.get(altId);
                if (!alt) return null;
                return (
                  <button
                    key={alt.id}
                    type="button"
                    onClick={() =>
                      handleSubstituteExercise(substituteEntryIdx, alt)
                    }
                    className="w-full py-3 text-left text-sm font-semibold hover:text-brand-accent transition-colors"
                  >
                    {alt.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
