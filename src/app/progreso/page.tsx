"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { ClientAssessmentPanel } from "@/components/assessment/ClientAssessmentPanel";
import { RunningTrackerPanel } from "@/components/running/RunningTrackerPanel";
import { useAuth } from "@/components/auth/AuthProvider";
import { SimpleLineChart } from "@/components/charts/SimpleLineChart";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { getSantiagoTodayIso, getWeekStartMonday } from "@/lib/date/santiago";
import { getFirebaseDb } from "@/lib/firebase/client";
import { getSwrCached, setCached } from "@/lib/cache/client-cache";
import type { WorkoutLogDoc } from "@/types/workout";

interface BodyMetricDoc {
  id: string;
  date: string;
  weightKg: number;
  notes?: string;
  recordedBy: string;
  createdAt: string;
}

export default function ClientProgressPage() {
  const { profile } = useAuth();
  const [logs, setLogs] = useState<WorkoutLogDoc[]>([]);
  const [metrics, setMetrics] = useState<BodyMetricDoc[]>([]);
  const [selectedExerciseName, setSelectedExerciseName] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const [nowMs] = useState(() => Date.now());

  // New body weight entry
  const [newWeight, setNewWeight] = useState("");
  const [newWeightNote, setNewWeightNote] = useState("");
  const [savingMetric, setSavingMetric] = useState(false);

  const triggerReload = useCallback(() => setReloadTick((n) => n + 1), []);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    const cacheKey = `client_progreso:${profile.uid}`;
    const cached = getSwrCached<{
      logs: WorkoutLogDoc[];
      metrics: BodyMetricDoc[];
    }>(cacheKey, 60_000);

    async function load() {
      if (cached && reloadTick === 0) {
        await Promise.resolve();
        if (!cancelled) {
          setLogs(cached.data.logs);
          setMetrics(cached.data.metrics);
          setLoading(false);
        }
      }
      try {
        const db = getFirebaseDb();
        const [logsSnap, metricsSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, "workoutLogs"),
              where("clientId", "==", profile!.uid)
            )
          ),
          getDocs(collection(db, "users", profile!.uid, "bodyMetrics")),
        ]);

        if (!cancelled) {
          const logList = logsSnap.docs
            .map((d) => ({ ...(d.data() as WorkoutLogDoc), id: d.id }))
            .sort((a, b) => a.completedAt.localeCompare(b.completedAt));
          setLogs(logList);

          const mList = metricsSnap.docs
            .map((d) => ({ ...(d.data() as BodyMetricDoc), id: d.id }))
            .sort((a, b) => a.date.localeCompare(b.date));
          setMetrics(mList);

          setCached(cacheKey, { logs: logList, metrics: mList });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [profile, reloadTick]);

  // Compute totals, weekly streak, and PRs per exercise
  const stats = useMemo(() => {
    const totalWorkouts = logs.length;
    const totalMinutes = Math.round(
      logs.reduce((acc, l) => acc + (l.durationSec || 0), 0) / 60
    );
    const totalVolumeKg = logs.reduce(
      (acc, l) => acc + (l.totalVolumeKg || 0),
      0
    );

    // Distinct active weeks with at least 1 workout
    const weeks = Array.from(
      new Set(logs.map((l) => getWeekStartMonday(l.completedAt.slice(0, 10))))
    ).sort();

    // PRs & time series by exercise name
    const prByExercise = new Map<
      string,
      { maxWeight: number; date: string; series: Array<{ label: string; value: number }> }
    >();

    for (const log of logs) {
      const shortDate = log.completedAt.slice(5, 10);
      for (const entry of log.entries ?? []) {
        const maxSetWeight = entry.sets
          .filter((s) => s.completed && s.actualWeight && s.actualWeight > 0)
          .reduce((m, s) => Math.max(m, s.actualWeight || 0), 0);

        if (maxSetWeight <= 0) continue;
        const curr = prByExercise.get(entry.exerciseNameSnapshot) ?? {
          maxWeight: 0,
          date: shortDate,
          series: [],
        };
        curr.series.push({ label: shortDate, value: maxSetWeight });
        if (maxSetWeight >= curr.maxWeight) {
          curr.maxWeight = maxSetWeight;
          curr.date = shortDate;
        }
        prByExercise.set(entry.exerciseNameSnapshot, curr);
      }
    }

    return {
      totalWorkouts,
      totalMinutes,
      totalVolumeKg,
      activeWeeksCount: weeks.length,
      prList: Array.from(prByExercise.entries()).map(([name, data]) => ({
        name,
        ...data,
      })),
    };
  }, [logs]);

  const activeExercisePr =
    stats.prList.find((p) => p.name === selectedExerciseName) ??
    stats.prList[0] ??
    null;

  async function handleAddBodyMetric(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !newWeight) return;
    setSavingMetric(true);
    try {
      const nowIso = new Date().toISOString();
      await addDoc(
        collection(getFirebaseDb(), "users", profile.uid, "bodyMetrics"),
        {
          date: getSantiagoTodayIso(),
          weightKg: Number(newWeight),
          notes: newWeightNote.trim() || null,
          recordedBy: profile.uid,
          createdAt: nowIso,
        }
      );
      setNewWeight("");
      setNewWeightNote("");
      triggerReload();
    } finally {
      setSavingMetric(false);
    }
  }

  return (
    <AppShell allowedRoles={["client"]}>
      <div className="space-y-4 sm:space-y-6">
        <div className="border-b border-border pb-3 sm:pb-4">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
            PROGRESO
          </h1>
        </div>

        {/* Clean Monochrome Editorial Telemetry Strip */}
        <div className="rounded-2xl border border-border bg-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border">
          <div className="p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
              Entrenamientos
            </div>
            <div className="text-2xl font-black tabular-metrics mt-1.5">
              {stats.totalWorkouts}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5 tabular-metrics">
              {
                logs.filter(
                  (l) =>
                    nowMs - new Date(l.completedAt).getTime() <=
                    30 * 86400000
                ).length
              }{" "}
              en los últimos 30 días
            </div>
          </div>
          <div className="p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-foreground" />
              Duración promedio
            </div>
            <div className="text-2xl font-black tabular-metrics mt-1.5">
              {stats.totalWorkouts > 0
                ? Math.round(stats.totalMinutes / stats.totalWorkouts)
                : 0}{" "}
              min
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5 tabular-metrics">
              {stats.totalMinutes} min acumulados
            </div>
          </div>
          <div className="p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-complementary" />
              Semanas activas
            </div>
            <div className="text-2xl font-black tabular-metrics mt-1.5">
              {stats.activeWeeksCount}
            </div>
          </div>
          <div className="p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
              Volumen promedio
            </div>
            <div className="text-2xl font-black tabular-metrics mt-1.5">
              {(stats.totalWorkouts > 0
                ? Math.round(stats.totalVolumeKg / stats.totalWorkouts)
                : 0
              ).toLocaleString("es-CL")}{" "}
              kg
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5 tabular-metrics">
              por rutina ({stats.totalWorkouts} sesiones)
            </div>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
            <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-5 space-y-4">
              <div className="space-y-2">
                <div className="h-3 w-40 rounded bg-secondary/70" />
                <div className="h-7 w-52 rounded bg-secondary" />
              </div>
              <div className="h-52 w-full rounded-xl bg-secondary/60" />
            </div>
            <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-3">
              <div className="h-3.5 w-32 rounded bg-secondary/70" />
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 w-full rounded-lg bg-secondary/60" />
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Exercise Progression & PRs */}
            <div className="lg:col-span-7 min-w-0 rounded-2xl border border-border bg-card p-5 space-y-4 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Evolución de carga máxima
                  </div>
                  <h2 className="font-display text-2xl font-extrabold uppercase mt-0.5">
                    RÉCORDS PERSONALES (PR)
                  </h2>
                </div>

                {stats.prList.length > 0 && (
                  <select
                    value={activeExercisePr?.name ?? ""}
                    onChange={(e) => setSelectedExerciseName(e.target.value)}
                    className="w-full sm:w-auto sm:max-w-[260px] min-w-0 max-w-full truncate rounded-xl border border-input bg-secondary px-3 py-2 text-xs"
                  >
                    {stats.prList.map((pr) => (
                      <option key={pr.name} value={pr.name}>
                        {pr.name} (PR: {pr.maxWeight} kg)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <SimpleLineChart
                data={activeExercisePr?.series ?? []}
                unit="kg"
                emptyLabel="Completa entrenamientos con carga para ver tus gráficos de evolución y récords personales."
              />

              {stats.prList.length > 0 && (
                <div className="divide-y divide-border pt-2 border-t border-border">
                  {stats.prList.slice(0, 8).map((pr) => (
                    <div
                      key={pr.name}
                      className="py-2 flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold">{pr.name}</span>
                      <span className="tabular-metrics font-bold text-brand-accent">
                        {pr.maxWeight} kg · {pr.date}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Body Weight / Measurements Tracker */}
            <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-4 h-fit">
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Seguimiento corporal
                </div>
                <h2 className="font-display text-2xl font-extrabold uppercase mt-0.5">
                  PESO CORPORAL
                </h2>
              </div>

              <SimpleLineChart
                data={metrics.map((m) => ({
                  label: m.date.slice(5, 10),
                  value: m.weightKg,
                }))}
                unit="kg"
                emptyLabel="Registra tu peso corporal para ver tu curva de evolución."
              />

              <form
                onSubmit={handleAddBodyMetric}
                className="space-y-2.5 pt-3 border-t border-border"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    type="number"
                    step="0.1"
                    min={20}
                    max={300}
                    value={newWeight}
                    onChange={(e) => setNewWeight(e.target.value)}
                    placeholder="Peso (kg)"
                    className="rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm tabular-metrics"
                  />
                  <input
                    value={newWeightNote}
                    onChange={(e) => setNewWeightNote(e.target.value)}
                    placeholder="Nota opcional"
                    className="rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={savingMetric}
                  className="w-full rounded-full font-bold uppercase tracking-wider h-9 text-xs"
                >
                  {savingMetric ? "Guardando..." : "Registrar peso de hoy"}
                </Button>
              </form>
            </div>
          </div>
        )}

        {/* Physical Assessments (ROM, Anthropometry & Baseline Benchmarks — Read-only synced with Coach/Master) */}
        {profile && (
          <div className="pt-2 space-y-3">
            <div>
              <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight">
                EVALUACIONES FÍSICAS Y ROM
              </h2>
            </div>
            <ClientAssessmentPanel
              clientId={profile.uid}
              clientName={`${profile.firstName} ${profile.lastName}`}
              exercises={[]}
              isReadOnly={true}
            />
          </div>
        )}

        {profile && (
          <RunningTrackerPanel
            clientId={profile.uid}
            initialIntervalsAthleteId={profile.intervalsAthleteId ?? null}
            hasPersonalIntervalsKey={Boolean(profile.intervalsApiKey)}
            canEditIntervalsId={true}
          />
        )}
      </div>
    </AppShell>
  );
}
