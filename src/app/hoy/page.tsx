"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { Check, FileText, Plus, WifiOff } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { ManualRunDrawer } from "@/components/running/ManualRunDrawer";
import { TodaySkeleton } from "@/components/ui/Skeletons";
import {
  formatWeekRangeLabel,
  getSantiagoTodayIso,
  getWeekDays,
  getWeekStartMonday,
} from "@/lib/date/santiago";
import { openPrintableWeeklyPlanReport } from "@/lib/export/reports";
import { getFirebaseDb } from "@/lib/firebase/client";
import { getSwrCached, setCached } from "@/lib/cache/client-cache";
import {
  getOfflineOutbox,
  loadOfflineWeekSnapshot,
  saveOfflineWeekSnapshot,
} from "@/lib/offline/outbox";
import type { ExerciseDoc } from "@/types/exercise";
import type { ScheduledSessionDoc } from "@/types/routine";
import {
  formatDurationSec,
  formatPaceSecPerKm,
  type RunningLogDoc,
} from "@/types/running";

export default function ClientTodayPage() {
  const { profile, coachBranding, getIdToken } = useAuth();
  const [todayIso, setTodayIso] = useState<string>("2026-01-05");
  const [loadedAtMs, setLoadedAtMs] = useState<number>(0);
  const [selectedDate, setSelectedDate] = useState<string>("2026-01-05");
  const [weekSessions, setWeekSessions] = useState<ScheduledSessionDoc[]>([]);
  const [runs, setRuns] = useState<RunningLogDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(false);
  const [runDrawerOpen, setRunDrawerOpen] = useState(false);

  const currentWeekStart = useMemo(
    () => getWeekStartMonday(todayIso),
    [todayIso]
  );
  const weekDays = useMemo(
    () => getWeekDays(currentWeekStart, todayIso),
    [currentWeekStart, todayIso]
  );

  useEffect(() => {
    const sync = () => setIsOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    const cacheKey = `client_hoy:${profile.uid}`;
    const cached = getSwrCached<{
      sessions: ScheduledSessionDoc[];
      runs: RunningLogDoc[];
    }>(cacheKey, 45_000);

    async function loadCurrentWeek() {
      if (cached) {
        await Promise.resolve();
        if (!cancelled) {
          const realToday = getSantiagoTodayIso();
          setTodayIso(realToday);
          setSelectedDate((prev) => (prev === "2026-01-05" ? realToday : prev));
          setLoadedAtMs(Date.now());
          setWeekSessions(cached.data.sessions);
          setRuns(cached.data.runs);
          setLoading(false);
        }
      }
      const realToday = getSantiagoTodayIso();
      const realWeekStart = getWeekStartMonday(realToday);
      const nowMs = Date.now();
      if (!cancelled) {
        setTodayIso(realToday);
        setSelectedDate((prev) => (prev === "2026-01-05" ? realToday : prev));
        setLoadedAtMs(nowMs);
      }

      try {
        const db = getFirebaseDb();
        // Run scheduledSessions + running logs in parallel
        const [snap, runRes] = await Promise.all([
          getDocs(
            query(
              collection(db, "scheduledSessions"),
              where("clientId", "==", profile!.uid),
              where("weekStartDate", "==", realWeekStart)
            )
          ),
          navigator.onLine
            ? getIdToken()
                .then((token) =>
                  token
                    ? fetch(
                        `/api/running/logs?clientId=${encodeURIComponent(profile!.uid)}`,
                        { headers: { Authorization: `Bearer ${token}` } }
                      )
                    : null
                )
                .catch(() => null)
            : Promise.resolve(null),
        ]);
        const list = snap.docs
          .map((d) => ({ ...(d.data() as ScheduledSessionDoc), id: d.id }))
          .sort((a, b) => a.order - b.order);

        const pendingIds = new Set(
          getOfflineOutbox(profile!.uid)
            .filter((o) => o.kind === "workout_complete")
            .map((o) => o.sessionId)
        );
        const merged = list.map((s) =>
          pendingIds.has(s.id) ? { ...s, status: "completed" as const } : s
        );

        const pendingRuns: RunningLogDoc[] = getOfflineOutbox(profile!.uid)
          .filter((o) => o.kind === "running_log")
          .map((o) => ({
            id: o.id,
            clientId: profile!.uid,
            date: o.payload.date,
            title: `${o.payload.title} (Pendiente)`,
            distanceKm: Number(o.payload.distanceKm.toFixed(2)),
            movingTimeSec: o.payload.movingTimeSec,
            paceSecPerKm: Math.round(
              o.payload.movingTimeSec / o.payload.distanceKm
            ),
            avgHr: o.payload.avgHr ?? null,
            elevationGainM: o.payload.elevationGainM ?? null,
            notes: o.payload.notes ?? "",
            source: "manual",
            externalId: null,
            createdAt: o.createdAt,
            updatedAt: o.createdAt,
          }));

        let nextRuns = pendingRuns;
        if (runRes && runRes.ok) {
          const runData = (await runRes.json()) as { items?: RunningLogDoc[] };
          nextRuns = [...pendingRuns, ...(runData.items ?? [])];
        }

        if (!cancelled) {
          setWeekSessions(merged);
          setRuns(nextRuns);
          setCached(cacheKey, { sessions: merged, runs: nextRuns });
        }

        // Pre-cache exercises for the current week so offline workouts always open
        if (merged.length > 0 && navigator.onLine) {
          const exIds = Array.from(
            new Set(
              merged.flatMap((s) =>
                s.phases.flatMap((p) =>
                  p.blocks.flatMap((b) =>
                    b.items.map((it) => it.exerciseId).filter(Boolean)
                  )
                )
              )
            )
          ) as string[];
          const exSnap = await getDocs(
            query(collection(db, "exercises"), where("scope", "==", "global"))
          ).catch(() => null);
          const allEx: ExerciseDoc[] = exSnap
            ? exSnap.docs
                .map((d) => ({ ...(d.data() as ExerciseDoc), id: d.id }))
                .filter((e) => exIds.length === 0 || exIds.includes(e.id))
            : [];
          saveOfflineWeekSnapshot(profile!.uid, merged, allEx);
        }
      } catch {
        const cached = loadOfflineWeekSnapshot(profile!.uid);
        if (cached && !cancelled) {
          const pendingIds = new Set(
            getOfflineOutbox(profile!.uid)
              .filter((o) => o.kind === "workout_complete")
              .map((o) => o.sessionId)
          );
          setWeekSessions(
            cached.sessions.map((s) =>
              pendingIds.has(s.id) ? { ...s, status: "completed" as const } : s
            )
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadCurrentWeek();
    return () => {
      cancelled = true;
    };
  }, [profile, getIdToken]);

  const selectedDayInfo =
    weekDays.find((d) => d.dateIso === selectedDate) ?? weekDays[0];
  const daySessions = weekSessions.filter((s) => s.date === selectedDate);
  const dayRuns = runs.filter((r) => r.date === selectedDate);
  const completedWeekCount = weekSessions.filter(
    (s) => s.type !== "rest" && s.status === "completed"
  ).length;
  const totalTrainingWeekCount = weekSessions.filter(
    (s) => s.type !== "rest"
  ).length;

  const whatsappClean = coachBranding?.whatsappNumber?.replace(/[^\d]/g, "");

  return (
    <AppShell allowedRoles={["client"]}>
      <div className="space-y-4 sm:space-y-6">
        {/* Header (Compact on mobile so Hero Session Card sits immediately above the fold) */}
        <div className="flex items-center justify-between gap-2 border-b border-border pb-3 sm:pb-4">
          <div className="min-w-0">
            {isOffline && (
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-destructive mb-0.5">
                <WifiOff className="h-3 w-3" /> Sin conexión
              </div>
            )}
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none truncate">
              {selectedDayInfo.label} {selectedDayInfo.dayNumber}
              <span className="hidden sm:inline"> · PROGRAMACIÓN</span>
            </h1>
            <div className="text-[11px] sm:text-xs font-semibold text-muted-foreground tabular-metrics mt-1">
              Semana:{" "}
              <span className="text-brand-accent font-bold">
                {completedWeekCount}/{totalTrainingWeekCount}
              </span>
            </div>
          </div>

          {profile && (
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {weekSessions.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    openPrintableWeeklyPlanReport(
                      profile,
                      coachBranding?.brandName || "Diego Fit",
                      formatWeekRangeLabel(currentWeekStart),
                      weekSessions
                    )
                  }
                  title="Exportar PDF de la semana"
                  aria-label="Exportar PDF de la semana"
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-border bg-card h-9 w-9 sm:w-auto sm:px-3.5 text-xs font-bold uppercase tracking-wider hover:border-brand-accent transition-colors"
                >
                  <FileText className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-brand-accent shrink-0" />
                  <span className="hidden sm:inline">PDF semana</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setRunDrawerOpen(true)}
                title="Registrar corrida"
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-border bg-card h-9 px-3 sm:px-3.5 text-xs font-bold uppercase tracking-wider hover:border-brand-accent transition-colors"
              >
                <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-brand-accent shrink-0" />
                <span className="sm:hidden">Corrida</span>
                <span className="hidden sm:inline">Registrar corrida</span>
              </button>
            </div>
          )}
        </div>

        {/* Mon-Sun Weekly Strip with Completion Rings */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {weekDays.map((day) => {
            const dSessions = weekSessions.filter(
              (s) => s.date === day.dateIso
            );
            const hasTraining = dSessions.some((s) => s.type !== "rest");
            const allDone =
              hasTraining &&
              dSessions
                .filter((s) => s.type !== "rest")
                .every((s) => s.status === "completed");
            const isMissed =
              day.isPast && hasTraining && !allDone;
            const isRest =
              dSessions.length > 0 && dSessions.every((s) => s.type === "rest");
            const isSelected = day.dateIso === selectedDate;

            let ringStyle: React.CSSProperties = {
              border: "1.5px solid var(--border)",
              color: "var(--muted-foreground)",
            };
            if (allDone) {
              ringStyle = {
                backgroundColor: "var(--brand-accent)",
                color: "var(--brand-accent-fg)",
                border: "1.5px solid var(--brand-accent)",
              };
            } else if (day.isToday) {
              ringStyle = {
                border: "2px solid var(--brand-accent)",
                color: "var(--foreground)",
              };
            } else if (isMissed) {
              ringStyle = {
                border: "1.5px solid var(--destructive)",
                color: "var(--destructive)",
              };
            } else if (isRest) {
              ringStyle = {
                border: "1.5px dashed var(--border)",
                color: "var(--muted-foreground)",
              };
            }

            return (
              <button
                key={day.dateIso}
                type="button"
                onClick={() => setSelectedDate(day.dateIso)}
                className="flex flex-col items-center gap-1.5 py-2 rounded-xl transition-colors"
                style={{
                  backgroundColor: isSelected
                    ? "var(--secondary)"
                    : "transparent",
                }}
              >
                <span
                  className="text-xs font-semibold"
                  style={{
                    color: isSelected
                      ? "var(--foreground)"
                      : "var(--muted-foreground)",
                  }}
                >
                  {day.label}
                </span>
                <span
                  className="h-9 w-9 rounded-full flex items-center justify-center text-xs font-bold tabular-metrics"
                  style={ringStyle}
                >
                  {allDone ? <Check className="h-4 w-4" /> : day.dayNumber}
                </span>
              </button>
            );
          })}
        </div>

        {/* Stacked Sessions + PC Right Summary Column */}
        {loading ? (
          <TodaySkeleton />
        ) : weekSessions.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-4">
            <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Sin sesiones asignadas
            </div>
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight">
              TU ENTRENADOR ESTÁ PREPARANDO TU SEMANA
            </h2>
            <p className="text-sm text-muted-foreground max-w-md leading-relaxed">
              Apenas se publiquen tus rutinas de esta semana, aparecerán aquí.
            </p>
            {whatsappClean && (
              <a
                href={`https://wa.me/${whatsappClean}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg px-5 text-xs font-bold uppercase tracking-wider"
              >
                Consultar por WhatsApp
              </a>
            )}
          </div>
        ) : daySessions.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-6 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              {selectedDayInfo.label} {selectedDayInfo.dayNumber}
            </div>
            <h2 className="font-display text-2xl font-extrabold uppercase">
              SIN SESIONES PROGRAMADAS ESTE DÍA
            </h2>
            <p className="text-sm text-muted-foreground">
              Toca otro día en la barra semanal superior para ver tus demás
              sesiones de esta semana.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-4">
              {daySessions.length > 1 && (
                <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground px-1">
                  {daySessions.length} sesiones programadas este día
                </div>
              )}
              {daySessions.map((sess, sessIdx) => {
                const flatBlocks = sess.phases.flatMap((p) =>
                  (p.blocks ?? []).filter((b) => b.items.length > 0)
                );
                const blocksCount = flatBlocks.length;
                const totalItemsCount = flatBlocks.reduce(
                  (a, b) => a + b.items.length,
                  0
                );

                const isCoachLocked =
                  Boolean(sess.activeLock) &&
                  sess.activeLock?.lockedByUid !== profile?.uid &&
                  loadedAtMs > 0 &&
                  loadedAtMs -
                    Date.parse(sess.activeLock?.heartbeatAt || "1970-01-01") <
                    15 * 60 * 1000;

                const isMissed =
                  selectedDayInfo.isPast &&
                  sess.type !== "rest" &&
                  sess.status !== "completed";

                return (
                  <article
                    key={sess.id}
                    className="rounded-2xl border border-border bg-card p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between text-xs uppercase tracking-wider font-semibold">
                      <span
                        className="flex items-center gap-2"
                        style={{
                          color:
                            sess.type === "tactical"
                              ? "var(--brand-complementary)"
                              : sess.type === "rest"
                              ? "var(--muted-foreground)"
                              : "var(--brand-accent)",
                        }}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            backgroundColor:
                              sess.type === "tactical"
                                ? "var(--brand-complementary)"
                                : sess.type === "rest"
                                ? "var(--muted-foreground)"
                                : "var(--brand-accent)",
                          }}
                        />
                        {sess.type === "rest"
                          ? "Descanso / Recuperación"
                          : sess.type === "running"
                          ? `Corrida${sess.focusTags.length > 0 ? ` · ${sess.focusTags.join(" · ")}` : ""}`
                          : sess.focusTags.length > 0
                          ? sess.focusTags.join(" · ")
                          : sess.type === "tactical"
                          ? "Táctica · Cancha"
                          : "Entrenamiento"}
                        {daySessions.length > 1 && (
                          <span className="text-[10px] text-muted-foreground font-normal">
                            ({sessIdx + 1}/{daySessions.length})
                          </span>
                        )}
                      </span>
                      <span className="tabular-metrics text-muted-foreground">
                        {sess.status === "completed"
                          ? "Completada"
                          : isMissed
                          ? "No completada"
                          : sess.estimatedMinutes
                          ? `${sess.estimatedMinutes} min`
                          : ""}
                      </span>
                    </div>

                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
                        {sess.title}
                      </h2>
                      {sess.type === "running" && sess.runningPlan && (
                        <div className="text-xs font-semibold text-brand-accent mt-2 tabular-metrics">
                          {[
                            sess.runningPlan.kind,
                            sess.runningPlan.targetDistanceKm
                              ? `${sess.runningPlan.targetDistanceKm} km`
                              : "",
                            sess.runningPlan.targetDurationMin
                              ? `${sess.runningPlan.targetDurationMin} min`
                              : "",
                            sess.runningPlan.targetPace
                              ? `@ ${sess.runningPlan.targetPace} /km`
                              : "",
                            sess.runningPlan.targetZone || "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      )}
                      {sess.coachNotes && (
                        <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                          {sess.coachNotes}
                        </p>
                      )}
                    </div>

                    {sess.type !== "rest" &&
                      (totalItemsCount > 0 || sess.type !== "running") && (
                      <div className="grid grid-cols-3 pt-3 border-t border-border divide-x divide-border text-xs">
                        <div className="pr-3">
                          <div className="uppercase tracking-wider text-muted-foreground">
                            Bloques
                          </div>
                          <div className="font-bold tabular-metrics mt-0.5">
                            {blocksCount}
                          </div>
                        </div>
                        <div className="px-3">
                          <div className="uppercase tracking-wider text-muted-foreground">
                            Ejercicios
                          </div>
                          <div className="font-bold tabular-metrics mt-0.5">
                            {totalItemsCount}
                          </div>
                        </div>
                        <div className="pl-3">
                          <div className="uppercase tracking-wider text-muted-foreground">
                            Duración
                          </div>
                          <div className="font-bold tabular-metrics mt-0.5">
                            {sess.estimatedMinutes
                              ? `${sess.estimatedMinutes} min`
                              : "Libre"}
                          </div>
                        </div>
                      </div>
                    )}

                    {sess.type !== "rest" && (
                      <>
                        {isCoachLocked ? (
                          <div className="text-xs text-muted-foreground border-l-2 border-brand-accent pl-3 py-1">
                            Tu entrenador está dirigiendo y registrando esta
                            sesión en vivo.
                          </div>
                        ) : sess.type === "running" &&
                          totalItemsCount === 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <Link
                              href={`/entrenar/${sess.id}`}
                              className="inline-flex w-full h-11 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg text-xs font-extrabold uppercase tracking-wider"
                            >
                              {sess.status === "completed"
                                ? "Revisar corrida"
                                : "Ver plan y registrar corrida"}
                            </Link>
                            <button
                              type="button"
                              onClick={() => setRunDrawerOpen(true)}
                              className="inline-flex w-full h-11 items-center justify-center rounded-full border border-border bg-secondary/40 text-xs font-bold uppercase tracking-wider hover:border-brand-accent transition-colors"
                            >
                              Carga rápida / .GPX
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-col sm:flex-row gap-2">
                            <Link
                              href={`/entrenar/${sess.id}`}
                              className="inline-flex w-full h-11 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg text-xs font-extrabold uppercase tracking-wider"
                            >
                              {sess.status === "completed"
                                ? "Revisar sesión"
                                : isMissed
                                ? "Completar sesión pendiente"
                                : "Ver sesión e iniciar"}
                            </Link>
                            {sess.type === "running" && (
                              <button
                                type="button"
                                onClick={() => setRunDrawerOpen(true)}
                                className="inline-flex w-full sm:w-auto sm:px-5 h-11 items-center justify-center rounded-full border border-border bg-secondary/40 text-xs font-bold uppercase tracking-wider shrink-0 hover:border-brand-accent transition-colors"
                              >
                                Carga rápida / .GPX
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </article>
                );
              })}
            </div>

            {/* PC Right Column: Quick Exercise Summary of the Day */}
            <aside className="hidden lg:block lg:col-span-5">
              <div className="rounded-2xl border border-border bg-card p-5 space-y-3 sticky top-6">
                <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Ejercicios programados ({selectedDayInfo.label}{" "}
                  {selectedDayInfo.dayNumber})
                </div>
                <div className="divide-y divide-border text-xs">
                  {daySessions.flatMap((s) =>
                    s.phases.flatMap((p) =>
                      p.blocks.flatMap((b) =>
                        b.items.map((it) => {
                          const s0 = it.sets[0];
                          return (
                            <div
                              key={it.id}
                              className="py-2.5 flex items-center justify-between gap-3"
                            >
                              <span className="font-semibold truncate">
                                {it.exerciseNameSnapshot}
                              </span>
                              <span className="tabular-metrics text-muted-foreground shrink-0">
                                {it.itemType === "tactical_board"
                                  ? "Pizarra"
                                  : `${it.sets.length}×${
                                      s0?.targetReps ||
                                      (s0?.targetTimeSec
                                        ? `${s0.targetTimeSec}s`
                                        : "—")
                                    }`}
                              </span>
                            </div>
                          );
                        })
                      )
                    )
                  )}
                </div>
              </div>
            </aside>
          </div>
        )}
      {dayRuns.length > 0 && (
        <div className="rounded-2xl border border-brand-accent/30 bg-card overflow-hidden">
          <div className="px-5 py-3 border-b border-border text-xs font-bold uppercase tracking-widest text-brand-accent">
            Corridas registradas ({selectedDayInfo.label} {selectedDayInfo.dayNumber})
          </div>
          <div className="divide-y divide-border">
            {dayRuns.map((r) => (
              <div
                key={r.id}
                className="px-5 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{r.title}</div>
                  {r.notes && (
                    <p className="text-xs text-muted-foreground truncate">
                      {r.notes}
                    </p>
                  )}
                </div>
                <div className="text-right tabular-metrics shrink-0">
                  <div className="text-sm font-black">{r.distanceKm} km</div>
                  <div className="text-[11px] text-muted-foreground">
                    {formatDurationSec(r.movingTimeSec)} ·{" "}
                    {formatPaceSecPerKm(r.paceSecPerKm)}
                    {r.avgHr ? ` · ${r.avgHr} bpm` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      </div>

      {profile && (
        <ManualRunDrawer
          open={runDrawerOpen}
          onClose={() => setRunDrawerOpen(false)}
          clientId={profile.uid}
          defaultDate={selectedDate}
          onSaved={(newRun) => {
            if (newRun) {
              setRuns((prev) => [newRun, ...prev]);
              setWeekSessions((prev) =>
                prev.map((s) =>
                  s.date === newRun.date &&
                  s.type === "running" &&
                  s.status !== "completed"
                    ? { ...s, status: "completed" }
                    : s
                )
              );
            }
          }}
        />
      )}
    </AppShell>
  );
}
