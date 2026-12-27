"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { ChevronLeft, ChevronRight, Download, FileText, Plus } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { ManualRunDrawer } from "@/components/running/ManualRunDrawer";
import { Button } from "@/components/ui/button";
import { ListCardSkeleton } from "@/components/ui/Skeletons";
import { getSantiagoTodayIso } from "@/lib/date/santiago";
import {
  downloadWorkoutHistoryCsv,
  openPrintableClientReport,
} from "@/lib/export/reports";
import { getFirebaseDb } from "@/lib/firebase/client";
import { getSwrCached, setCached } from "@/lib/cache/client-cache";
import type { ScheduledSessionDoc } from "@/types/routine";
import {
  formatDurationSec,
  formatPaceSecPerKm,
  type RunningLogDoc,
} from "@/types/running";
import type { WorkoutLogDoc, WorkoutPostNote } from "@/types/workout";

function buildMonthCells(year: number, month: number) {
  const first = new Date(Date.UTC(year, month, 1));
  const last = new Date(Date.UTC(year, month + 1, 0));
  const startDow = (first.getUTCDay() + 6) % 7;
  const total = last.getUTCDate();
  const cells: Array<{ dateIso: string | null; dayNum: number | null }> = [];
  for (let i = 0; i < startDow; i++) cells.push({ dateIso: null, dayNum: null });
  for (let d = 1; d <= total; d++) {
    const mm = String(month + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    cells.push({ dateIso: `${year}-${mm}-${dd}`, dayNum: d });
  }
  return cells;
}

export default function ClientHistoryPage() {
  const { profile, coachBranding, getIdToken } = useAuth();
  const [todayIso, setTodayIso] = useState("2026-01-05");
  const [monthCursor, setMonthCursor] = useState({ year: 2026, month: 0 });
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [logs, setLogs] = useState<WorkoutLogDoc[]>([]);
  const [runs, setRuns] = useState<RunningLogDoc[]>([]);
  const [sessions, setSessions] = useState<ScheduledSessionDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  const [postNoteDraft, setPostNoteDraft] = useState<Record<string, string>>(
    {}
  );
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [runDrawerOpen, setRunDrawerOpen] = useState(false);

  const triggerReload = useCallback(() => setReloadTick((n) => n + 1), []);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    const cacheKey = `client_historial:${profile.uid}`;
    const cached = getSwrCached<{
      logs: WorkoutLogDoc[];
      sessions: ScheduledSessionDoc[];
      runs: RunningLogDoc[];
    }>(cacheKey, 60_000);

    async function load() {
      if (cached && reloadTick === 0) {
        await Promise.resolve();
        if (!cancelled) {
          const realToday = getSantiagoTodayIso();
          setTodayIso(realToday);
          setMonthCursor((prev) =>
            prev.year === 2026 && prev.month === 0
              ? {
                  year: Number(realToday.slice(0, 4)),
                  month: Number(realToday.slice(5, 7)) - 1,
                }
              : prev
          );
          setSelectedDate((prev) => prev ?? realToday);
          setLogs(cached.data.logs);
          setSessions(cached.data.sessions);
          setRuns(cached.data.runs);
          setLoading(false);
        }
      }
      try {
        const db = getFirebaseDb();
        const [logsSnap, sessSnap, runRes] = await Promise.all([
          getDocs(
            query(
              collection(db, "workoutLogs"),
              where("clientId", "==", profile!.uid)
            )
          ),
          getDocs(
            query(
              collection(db, "scheduledSessions"),
              where("clientId", "==", profile!.uid)
            )
          ),
          getIdToken()
            .then((token) =>
              token
                ? fetch(
                    `/api/running/logs?clientId=${encodeURIComponent(profile!.uid)}`,
                    { headers: { Authorization: `Bearer ${token}` } }
                  )
                : null
            )
            .catch(() => null),
        ]);
        if (!cancelled) {
          const realToday = getSantiagoTodayIso();
          setTodayIso(realToday);
          setMonthCursor((prev) =>
            prev.year === 2026 && prev.month === 0
              ? {
                  year: Number(realToday.slice(0, 4)),
                  month: Number(realToday.slice(5, 7)) - 1,
                }
              : prev
          );
          setSelectedDate((prev) => prev ?? realToday);
          const nextLogs = logsSnap.docs
            .map((d) => ({ ...(d.data() as WorkoutLogDoc), id: d.id }))
            .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
          const nextSessions = sessSnap.docs.map(
            (d) => ({ ...(d.data() as ScheduledSessionDoc), id: d.id })
          );
          setLogs(nextLogs);
          setSessions(nextSessions);

          let nextRuns = cached?.data.runs ?? [];
          if (runRes && runRes.ok) {
            const runData = (await runRes.json()) as { items?: RunningLogDoc[] };
            nextRuns = runData.items ?? [];
            setRuns(nextRuns);
          }

          setCached(cacheKey, {
            logs: nextLogs,
            sessions: nextSessions,
            runs: nextRuns,
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [profile, getIdToken, reloadTick]);

  const cells = useMemo(
    () => buildMonthCells(monthCursor.year, monthCursor.month),
    [monthCursor]
  );

  const monthLabel = useMemo(() => {
    const dt = new Date(Date.UTC(monthCursor.year, monthCursor.month, 1));
    return new Intl.DateTimeFormat("es-CL", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(dt);
  }, [monthCursor]);

  const completedDates = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) {
      set.add(l.scheduledDate);
      set.add(l.completedAt.slice(0, 10));
    }
    for (const r of runs) {
      set.add(r.date);
    }
    return set;
  }, [logs, runs]);

  const missedDates = useMemo(() => {
    const set = new Set<string>();
    for (const s of sessions) {
      if (
        s.type !== "rest" &&
        s.status !== "completed" &&
        s.date < todayIso
      ) {
        set.add(s.date);
      }
    }
    return set;
  }, [sessions, todayIso]);

  const selectedLogs = useMemo(() => {
    if (!selectedDate) return [];
    return logs.filter(
      (l) =>
        l.scheduledDate === selectedDate ||
        l.completedAt.slice(0, 10) === selectedDate
    );
  }, [logs, selectedDate]);

  const selectedRuns = useMemo(() => {
    if (!selectedDate) return [];
    return runs.filter((r) => r.date === selectedDate);
  }, [runs, selectedDate]);

  const selectedMissedSessions = useMemo(() => {
    if (!selectedDate) return [];
    return sessions.filter(
      (s) =>
        s.date === selectedDate &&
        s.type !== "rest" &&
        s.status !== "completed" &&
        s.date <= todayIso
    );
  }, [sessions, selectedDate, todayIso]);

  async function handleAddPostNote(log: WorkoutLogDoc) {
    if (!profile) return;
    const text = (postNoteDraft[log.id] ?? "").trim();
    if (!text) return;
    setSavingNoteId(log.id);
    try {
      const nowIso = new Date().toISOString();
      const newNote: WorkoutPostNote = {
        id: `note_${Date.now()}`,
        authorId: profile.uid,
        authorRole: profile.role,
        content: text,
        createdAt: nowIso,
      };
      await updateDoc(doc(getFirebaseDb(), "workoutLogs", log.id), {
        postNotes: [...(log.postNotes ?? []), newNote],
        updatedAt: nowIso,
      });
      setPostNoteDraft((prev) => ({ ...prev, [log.id]: "" }));
      triggerReload();
    } finally {
      setSavingNoteId(null);
    }
  }

  function shiftMonth(delta: number) {
    setMonthCursor((prev) => {
      const dt = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    });
  }

  return (
    <AppShell allowedRoles={["client"]}>
      <div className="space-y-4 sm:space-y-6">
        <div className="border-b border-border pb-3 sm:pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
              HISTORIAL
            </h1>
            <p className="text-[11px] sm:text-xs text-muted-foreground mt-1">
              Toca un día para revisar tus sesiones, corridas y exportar tu historial.
            </p>
          </div>
          {profile && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => downloadWorkoutHistoryCsv(profile, logs)}
                className="rounded-full text-xs gap-1.5 h-8"
              >
                <Download className="h-3.5 w-3.5" />
                Excel (.csv)
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  openPrintableClientReport(
                    profile,
                    coachBranding?.brandName || "Diego Fit",
                    sessions,
                    logs
                  )
                }
                className="rounded-full text-xs gap-1.5 h-8"
              >
                <FileText className="h-3.5 w-3.5" />
                PDF historial
              </Button>
            </div>
          )}
        </div>

        {/* Summary Strip */}
        <div className="rounded-2xl border border-border bg-card grid grid-cols-3 divide-x divide-border overflow-hidden">
          <div className="p-3 sm:p-4 min-w-0 flex flex-col justify-between text-center sm:text-left">
            <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide sm:tracking-wider text-muted-foreground truncate">
              Entrenos
            </div>
            <div className="text-xl sm:text-2xl font-black tabular-metrics mt-1">
              {logs.length}
            </div>
          </div>
          <div className="p-3 sm:p-4 min-w-0 flex flex-col justify-between text-center sm:text-left">
            <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide sm:tracking-wider text-muted-foreground truncate">
              Series
            </div>
            <div className="text-xl sm:text-2xl font-black tabular-metrics mt-1">
              {logs.reduce(
                (acc, l) =>
                  acc +
                  (l.entries ?? []).reduce(
                    (ea, en) => ea + (en.sets ?? []).filter((s) => s.completed).length,
                    0
                  ),
                0
              )}
            </div>
          </div>
          <div className="p-3 sm:p-4 min-w-0 flex flex-col justify-between text-center sm:text-left">
            <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide sm:tracking-wider text-muted-foreground truncate">
              Corridas
            </div>
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 mt-1">
              <span className="text-xl sm:text-2xl font-black tabular-metrics leading-none">
                {runs.length}
              </span>
              <span className="text-[10px] sm:text-xs font-normal text-muted-foreground tabular-metrics truncate mt-0.5 sm:mt-0">
                {runs.reduce((a, r) => a + r.distanceKm, 0).toFixed(1)} km
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Monthly Ring Calendar (Ladder-inspired) */}
          <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <Button
                variant="outline"
                size="icon"
                onClick={() => shiftMonth(-1)}
                aria-label="Mes anterior"
                className="h-8 w-8"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm font-bold uppercase tracking-wider">
                {monthLabel}
              </span>
              <Button
                variant="outline"
                size="icon"
                onClick={() => shiftMonth(1)}
                aria-label="Mes siguiente"
                className="h-8 w-8"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <div className="grid grid-cols-7 text-center text-xs font-semibold text-muted-foreground">
              {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
                <div key={i} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-y-2 text-center">
              {cells.map((cell, idx) => {
                if (!cell.dateIso) return <div key={`e_${idx}`} />;
                const isCompleted = completedDates.has(cell.dateIso);
                const isMissed = !isCompleted && missedDates.has(cell.dateIso);
                const isSelected = selectedDate === cell.dateIso;

                return (
                  <button
                    key={cell.dateIso}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateIso)}
                    className="mx-auto h-9 w-9 rounded-full flex items-center justify-center text-xs font-bold tabular-metrics transition-colors"
                    style={{
                      border: isCompleted
                        ? "1.5px solid var(--brand-accent)"
                        : isMissed
                        ? "1.5px solid var(--destructive)"
                        : "1.5px solid transparent",
                      backgroundColor: isSelected
                        ? "var(--secondary)"
                        : "transparent",
                      color: isCompleted
                        ? "var(--brand-accent)"
                        : isMissed
                        ? "var(--destructive)"
                        : "var(--foreground)",
                    }}
                  >
                    {cell.dayNum}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Immutable Logs + Post-Notes + Missed Correction */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Detalle del día · {selectedDate || "—"}
              </div>
              {profile && selectedDate && (
                <button
                  type="button"
                  onClick={() => setRunDrawerOpen(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold hover:border-brand-accent transition-colors"
                >
                  <Plus className="h-3.5 w-3.5 text-brand-accent" />
                  Registrar corrida
                </button>
              )}
            </div>

            {loading ? (
              <div className="rounded-2xl border border-border bg-card overflow-hidden">
                <ListCardSkeleton rows={3} />
              </div>
            ) : selectedLogs.length === 0 &&
              selectedRuns.length === 0 &&
              selectedMissedSessions.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
                No hay sesiones registradas en esta fecha.
              </div>
            ) : (
              <>
                {selectedRuns.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-brand-accent/30 bg-card p-5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-brand-accent">
                        Corrida registrada · {r.date}
                      </div>
                      <div className="text-base font-extrabold mt-0.5 truncate">
                        {r.title}
                      </div>
                      {r.notes && (
                        <p className="text-xs text-muted-foreground mt-1">
                          {r.notes}
                        </p>
                      )}
                    </div>
                    <div className="text-right tabular-metrics shrink-0">
                      <div className="text-lg font-black">{r.distanceKm} km</div>
                      <div className="text-xs text-muted-foreground">
                        {formatDurationSec(r.movingTimeSec)} ·{" "}
                        {formatPaceSecPerKm(r.paceSecPerKm)}
                        {r.avgHr ? ` · ${r.avgHr} bpm` : ""}
                      </div>
                    </div>
                  </div>
                ))}
                {selectedMissedSessions.map((ms) => (
                  <div
                    key={ms.id}
                    className="rounded-2xl border border-border bg-card p-5 flex items-center justify-between gap-4"
                  >
                    <div>
                      <div className="text-xs uppercase tracking-wider text-destructive font-semibold">
                        No completada
                      </div>
                      <div className="text-base font-bold mt-0.5">
                        {ms.title}
                      </div>
                    </div>
                    <Link
                      href={`/entrenar/${ms.id}`}
                      className="inline-flex h-9 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg px-4 text-xs font-bold uppercase tracking-wider shrink-0"
                    >
                      Completar ahora
                    </Link>
                  </div>
                ))}

                {selectedLogs.map((log) => (
                  <article
                    key={log.id}
                    className="rounded-2xl border border-border bg-card p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
                      <div>
                        <div className="text-xs uppercase tracking-wider text-brand-accent font-semibold">
                          Completada ·{" "}
                          {new Date(log.completedAt).toLocaleString("es-CL")}
                        </div>
                        <div className="text-xs text-muted-foreground tabular-metrics mt-0.5">
                          Duración: {Math.round(log.durationSec / 60)} min ·{" "}
                          {log.entries.reduce(
                            (acc, e) =>
                              acc + e.sets.filter((s) => s.completed).length,
                            0
                          )}
                          /
                          {log.entries.reduce(
                            (acc, e) => acc + e.sets.length,
                            0
                          )}{" "}
                          series · {log.entries.length} ejercicio(s)
                        </div>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        Registro inmutable
                      </span>
                    </div>

                    <div className="divide-y divide-border">
                      {log.entries.map((entry) => (
                        <div key={entry.itemId} className="py-2.5 space-y-1">
                          <div className="text-sm font-bold">
                            {entry.exerciseNameSnapshot}
                            {entry.substitutedFromName && (
                              <span className="text-xs font-normal text-muted-foreground">
                                {" "}
                                (sustituyó a {entry.substitutedFromName})
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground tabular-metrics">
                            {entry.sets
                              .filter((s) => s.completed)
                              .map((s) => (
                                <span key={s.setNumber}>
                                  S{s.setNumber}:{" "}
                                  {s.actualWeight ? `${s.actualWeight}kg` : ""}
                                  {s.actualReps ? ` × ${s.actualReps}` : ""}
                                  {s.actualTimeSec
                                    ? ` ${s.actualTimeSec}s`
                                    : ""}
                                </span>
                              ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    {log.clientFeedback && (
                      <div className="text-xs text-muted-foreground border-l-2 border-brand-accent pl-3 py-1">
                        <strong>Feedback:</strong> {log.clientFeedback}
                      </div>
                    )}

                    {/* Post-Session Notes (Allowed mutable field on immutable workoutLogs) */}
                    <div className="pt-3 border-t border-border space-y-2.5">
                      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Notas posteriores ({log.postNotes?.length ?? 0})
                      </div>
                      {(log.postNotes ?? []).map((n) => (
                        <div
                          key={n.id}
                          className="text-xs bg-secondary/40 rounded-lg px-3 py-2"
                        >
                          <p>{n.content}</p>
                          <span className="text-muted-foreground tabular-metrics">
                            {new Date(n.createdAt).toLocaleString("es-CL")}
                          </span>
                        </div>
                      ))}
                      <div className="flex gap-2">
                        <input
                          value={postNoteDraft[log.id] ?? ""}
                          onChange={(e) =>
                            setPostNoteDraft((prev) => ({
                              ...prev,
                              [log.id]: e.target.value,
                            }))
                          }
                          placeholder="Agregar nota sobre esta sesión..."
                          className="flex-1 rounded-xl border border-input bg-secondary/50 px-3 py-1.5 text-xs"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={savingNoteId === log.id}
                          onClick={() => handleAddPostNote(log)}
                          className="text-xs"
                        >
                          Agregar nota
                        </Button>
                      </div>
                    </div>
                  </article>
                ))}
              </>
            )}
          </div>
        </div>
      </div>

      {profile && (
        <ManualRunDrawer
          open={runDrawerOpen}
          onClose={() => setRunDrawerOpen(false)}
          clientId={profile.uid}
          defaultDate={selectedDate ?? undefined}
          onSaved={(newRun) => {
            if (newRun) setRuns((prev) => [newRun, ...prev]);
          }}
        />
      )}
    </AppShell>
  );
}
