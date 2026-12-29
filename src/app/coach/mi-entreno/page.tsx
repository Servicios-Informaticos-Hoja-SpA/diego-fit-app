"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Footprints,
  Layers,
  Play,
  Plus,
  Trash2,
  Trophy,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { ManualRunDrawer } from "@/components/running/ManualRunDrawer";
import { Button } from "@/components/ui/button";
import { FIELD_INPUT_CLASS } from "@/components/ui/FormDrawer";
import { TodaySkeleton } from "@/components/ui/Skeletons";
import { useToast } from "@/components/ui/ToastProvider";
import {
  getSwrCached,
  loadCoachTemplatesCached,
  setCached,
} from "@/lib/cache/client-cache";
import {
  addDaysIso,
  formatWeekRangeLabel,
  getSantiagoTodayIso,
  getWeekDays,
  getWeekStartMonday,
  shiftWeek,
} from "@/lib/date/santiago";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { ScheduledSessionDoc, TemplateDoc } from "@/types/routine";
import {
  formatDurationSec,
  formatPaceSecPerKm,
  type RunningLogDoc,
} from "@/types/running";
import type { WorkoutLogDoc } from "@/types/workout";

interface BodyMetricDoc {
  id: string;
  date: string;
  weightKg: number;
  notes?: string | null;
}

export default function CoachPersonalTrainingPage() {
  const { profile, getIdToken } = useAuth();
  const toast = useToast();

  const [todayIso] = useState(() => getSantiagoTodayIso());
  const currentWeekStart = useMemo(
    () => getWeekStartMonday(todayIso),
    [todayIso]
  );

  const [activeTab, setActiveTab] = useState<"week" | "history" | "progress">(
    "week"
  );
  const [calendarView, setCalendarView] = useState<"week" | "month">("week");
  const [weekCursor, setWeekCursor] = useState(currentWeekStart);
  const [monthCursor, setMonthCursor] = useState(() => {
    const [y, m] = todayIso.split("-").map(Number);
    return { year: y, month: m - 1 };
  });
  const [selectedDate, setSelectedDate] = useState(todayIso);

  const monthLabel = useMemo(() => {
    const dt = new Date(Date.UTC(monthCursor.year, monthCursor.month, 1));
    return new Intl.DateTimeFormat("es-CL", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(dt);
  }, [monthCursor]);

  const monthCells = useMemo(() => {
    const first = new Date(Date.UTC(monthCursor.year, monthCursor.month, 1));
    const daysInMonth = new Date(
      Date.UTC(monthCursor.year, monthCursor.month + 1, 0)
    ).getUTCDate();
    const firstDow = first.getUTCDay(); // 0=Sun..6=Sat
    const leadingBlanks = firstDow === 0 ? 6 : firstDow - 1;
    const cells: Array<{ dateIso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ dateIso: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(monthCursor.month + 1).padStart(2, "0");
      const dd = String(d).padStart(2, "0");
      cells.push({
        dateIso: `${monthCursor.year}-${mm}-${dd}`,
        dayNum: d,
      });
    }
    return cells;
  }, [monthCursor]);

  function shiftMonth(delta: number) {
    setMonthCursor((prev) => {
      const dt = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    });
  }

  const [sessions, setSessions] = useState<ScheduledSessionDoc[]>([]);
  const [logs, setLogs] = useState<WorkoutLogDoc[]>([]);
  const [runs, setRuns] = useState<RunningLogDoc[]>([]);
  const [metrics, setMetrics] = useState<BodyMetricDoc[]>([]);
  const [templates, setTemplates] = useState<TemplateDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  // Inline template assign to self
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);

  // Manual run drawer
  const [runDrawerOpen, setRunDrawerOpen] = useState(false);

  // Body weight quick log
  const [newWeight, setNewWeight] = useState("");
  const [savingWeight, setSavingWeight] = useState(false);

  const triggerReload = useCallback(() => setReloadTick((n) => n + 1), []);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    const uid = profile.uid;
    const cacheKey = `coach_self_training:${uid}`;
    const cached = getSwrCached<{
      sessions: ScheduledSessionDoc[];
      logs: WorkoutLogDoc[];
      runs: RunningLogDoc[];
      metrics: BodyMetricDoc[];
      templates: TemplateDoc[];
    }>(cacheKey, 45_000);

    async function load() {
      if (cached && reloadTick === 0) {
        await Promise.resolve();
        if (!cancelled) {
          setSessions(cached.data.sessions);
          setLogs(cached.data.logs);
          setRuns(cached.data.runs);
          setMetrics(cached.data.metrics);
          setTemplates(cached.data.templates);
          setSelectedTemplateId(
            (prev) => prev || cached.data.templates[0]?.id || ""
          );
          setLoading(false);
        }
      }

      try {
        const db = getFirebaseDb();
        const [sessSnap, logsSnap, metricsSnap, loadedTemplates, runRes] =
          await Promise.all([
            getDocs(
              query(
                collection(db, "scheduledSessions"),
                where("clientId", "==", uid)
              )
            ),
            getDocs(
              query(collection(db, "workoutLogs"), where("clientId", "==", uid))
            ),
            getDocs(collection(db, "users", uid, "bodyMetrics")),
            loadCoachTemplatesCached(uid),
            getIdToken()
              .then((token) =>
                token
                  ? fetch(`/api/running/logs?clientId=${encodeURIComponent(uid)}`, {
                      headers: { Authorization: `Bearer ${token}` },
                    })
                  : null
              )
              .catch(() => null),
          ]);

        if (!cancelled) {
          const nextSessions = sessSnap.docs
            .map((d) => ({ ...(d.data() as ScheduledSessionDoc), id: d.id }))
            .sort((a, b) => a.order - b.order);
          const nextLogs = logsSnap.docs
            .map((d) => ({ ...(d.data() as WorkoutLogDoc), id: d.id }))
            .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
          const nextMetrics = metricsSnap.docs
            .map((d) => ({ ...(d.data() as BodyMetricDoc), id: d.id }))
            .sort((a, b) => b.date.localeCompare(a.date));
          const nextTemplates = loadedTemplates.filter(
            (t) => t.kind === "routine" || t.kind === "week"
          );

          let nextRuns = cached?.data.runs ?? [];
          if (runRes && runRes.ok) {
            const rData = (await runRes.json()) as { items?: RunningLogDoc[] };
            nextRuns = rData.items ?? [];
          }

          setSessions(nextSessions);
          setLogs(nextLogs);
          setMetrics(nextMetrics);
          setTemplates(nextTemplates);
          setSelectedTemplateId((prev) => prev || nextTemplates[0]?.id || "");
          setRuns(nextRuns);

          setCached(cacheKey, {
            sessions: nextSessions,
            logs: nextLogs,
            runs: nextRuns,
            metrics: nextMetrics,
            templates: nextTemplates,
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

  const weekDays = useMemo(
    () => getWeekDays(weekCursor, todayIso),
    [weekCursor, todayIso]
  );

  const selectedDaySessions = useMemo(
    () =>
      sessions.filter(
        (s) => s.date === selectedDate && s.type !== "rest"
      ),
    [sessions, selectedDate]
  );

  const selectedDayRuns = useMemo(
    () => runs.filter((r) => r.date === selectedDate),
    [runs, selectedDate]
  );

  const progressStats = useMemo(() => {
    const totalWorkouts = logs.length;
    const totalMinutes = Math.round(
      logs.reduce((acc, l) => acc + (l.durationSec || 0), 0) / 60
    );
    const totalVolumeKg = logs.reduce(
      (acc, l) => acc + (l.totalVolumeKg || 0),
      0
    );
    const avgVolumeKg =
      totalWorkouts > 0 ? Math.round(totalVolumeKg / totalWorkouts) : 0;
    const totalRunKm =
      Math.round(runs.reduce((acc, r) => acc + (r.distanceKm || 0), 0) * 10) /
      10;

    const prMap = new Map<string, { maxWeight: number; date: string }>();
    for (const log of logs) {
      for (const entry of log.entries ?? []) {
        const maxSet = (entry.sets ?? [])
          .filter((s) => s.completed && s.actualWeight && s.actualWeight > 0)
          .reduce((m, s) => Math.max(m, s.actualWeight || 0), 0);
        if (maxSet <= 0) continue;
        const curr = prMap.get(entry.exerciseNameSnapshot);
        if (!curr || maxSet > curr.maxWeight) {
          prMap.set(entry.exerciseNameSnapshot, {
            maxWeight: maxSet,
            date: log.scheduledDate,
          });
        }
      }
    }

    const prs = Array.from(prMap.entries())
      .map(([name, d]) => ({ name, ...d }))
      .sort((a, b) => b.maxWeight - a.maxWeight)
      .slice(0, 8);

    return {
      totalWorkouts,
      avgMinutes: totalWorkouts > 0 ? Math.round(totalMinutes / totalWorkouts) : 0,
      avgVolumeKg,
      totalRunKm,
      totalRuns: runs.length,
      prs,
    };
  }, [logs, runs]);

  async function handleAssignSelfTemplate() {
    if (!profile || !selectedTemplateId) return;
    const tpl = templates.find((t) => t.id === selectedTemplateId);
    if (!tpl) return;

    setAssignBusy(true);
    try {
      const db = getFirebaseDb();
      const nowIso = new Date().toISOString();
      const batch = writeBatch(db);

      const writeOne = (
        item: Record<string, unknown>,
        dateIso: string,
        order: number
      ) => {
        const ref = doc(collection(db, "scheduledSessions"));
        batch.set(
          ref,
          JSON.parse(
            JSON.stringify({
              id: ref.id,
              coachId: profile.uid,
              clientId: profile.uid,
              date: dateIso,
              weekStartDate: getWeekStartMonday(dateIso),
              order,
              type: item.type ?? "training",
              title: item.title ?? tpl.name,
              estimatedMinutes: item.estimatedMinutes ?? null,
              focusTags: item.focusTags ?? [],
              coachNotes: item.coachNotes ?? "",
              runningPlan: item.runningPlan ?? null,
              sourceTemplateId: tpl.id,
              phases: item.phases ?? [],
              status: "scheduled",
              activeLock: null,
              createdAt: nowIso,
              updatedAt: nowIso,
            })
          )
        );
      };

      if (tpl.kind === "week") {
        const monday = getWeekStartMonday(selectedDate);
        const items =
          (tpl.payload as { sessions?: Array<Record<string, unknown>> })
            ?.sessions ?? [];
        items.forEach((it, idx) =>
          writeOne(it, addDaysIso(monday, Number(it.dayOffset ?? 0)), idx)
        );
      } else {
        writeOne(tpl.payload as Record<string, unknown>, selectedDate, 0);
      }

      await batch.commit();
      toast.success(`"${tpl.name}" asignada a tu entrenamiento personal.`);
      triggerReload();
    } catch {
      toast.error("No se pudo asignar la plantilla. Verifica las reglas de Firestore.");
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleDeleteSession(sessId: string) {
    try {
      await deleteDoc(doc(getFirebaseDb(), "scheduledSessions", sessId));
      setSessions((prev) => prev.filter((s) => s.id !== sessId));
      toast.success("Sesión eliminada de tu calendario personal.");
    } catch {
      toast.error("No se pudo eliminar la sesión.");
    }
  }

  async function handleAddWeight(e: React.FormEvent) {
    e.preventDefault();
    const kg = Number(newWeight);
    if (!profile || !Number.isFinite(kg) || kg < 20 || kg > 350) return;
    setSavingWeight(true);
    try {
      const nowIso = new Date().toISOString();
      await addDoc(
        collection(getFirebaseDb(), "users", profile.uid, "bodyMetrics"),
        {
          date: todayIso,
          weightKg: kg,
          notes: "Registro personal",
          recordedBy: profile.uid,
          createdAt: nowIso,
        }
      );
      setNewWeight("");
      toast.success("Peso corporal registrado.");
      triggerReload();
    } catch {
      toast.error("No se pudo registrar el peso.");
    } finally {
      setSavingWeight(false);
    }
  }

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="space-y-5">
        {/* Clean Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-border pb-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
              MI ENTRENO
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Tu planificación, ejecución y progreso personal (separado de tus alumnos)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-border bg-card p-1">
              {(
                [
                  ["week", "Mi semana"],
                  ["history", "Historial"],
                  ["progress", "Progreso"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                    activeTab === key
                      ? "bg-brand-accent text-black"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setRunDrawerOpen(true)}
              className="rounded-full h-9 px-4 text-xs font-bold uppercase tracking-wider gap-1.5"
            >
              <Plus className="h-3.5 w-3.5 text-brand-accent" />
              Registrar corrida
            </Button>
          </div>
        </div>

        {loading ? (
          <TodaySkeleton />
        ) : activeTab === "week" ? (
          <div className="space-y-5">
            {/* Week / Month Calendar Navigation */}
            <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-full border border-border bg-secondary/40 p-0.5">
                    <button
                      type="button"
                      onClick={() => setCalendarView("week")}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors ${
                        calendarView === "week"
                          ? "bg-brand-accent text-black"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Semana
                    </button>
                    <button
                      type="button"
                      onClick={() => setCalendarView("month")}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors ${
                        calendarView === "month"
                          ? "bg-brand-accent text-black"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Mes
                    </button>
                  </div>
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground capitalize">
                    {calendarView === "week"
                      ? formatWeekRangeLabel(weekCursor)
                      : monthLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      calendarView === "week"
                        ? setWeekCursor((w) => shiftWeek(w, -1))
                        : shiftMonth(-1)
                    }
                    className="h-7 px-2"
                    aria-label="Anterior"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setWeekCursor(currentWeekStart);
                      const [y, m] = todayIso.split("-").map(Number);
                      setMonthCursor({ year: y, month: m - 1 });
                      setSelectedDate(todayIso);
                    }}
                    className="h-7 px-2.5 text-xs"
                  >
                    Hoy
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      calendarView === "week"
                        ? setWeekCursor((w) => shiftWeek(w, 1))
                        : shiftMonth(1)
                    }
                    className="h-7 px-2"
                    aria-label="Siguiente"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {calendarView === "week" ? (
                <div className="grid grid-cols-7 gap-1.5">
                  {weekDays.map((day) => {
                    const dSess = sessions.filter(
                      (s) => s.date === day.dateIso && s.type !== "rest"
                    );
                    const allDone =
                      dSess.length > 0 &&
                      dSess.every((s) => s.status === "completed");
                    const isSel = selectedDate === day.dateIso;
                    return (
                      <button
                        key={day.dateIso}
                        type="button"
                        onClick={() => setSelectedDate(day.dateIso)}
                        className={`rounded-xl border p-2 flex flex-col items-center gap-1 transition-all ${
                          isSel
                            ? "border-brand-accent bg-brand-accent/10"
                            : "border-border hover:border-foreground/30"
                        }`}
                      >
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">
                          {day.label}
                        </span>
                        <span
                          className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold tabular-metrics border ${
                            allDone
                              ? "bg-brand-accent text-black border-brand-accent"
                              : day.isToday
                              ? "border-brand-accent text-brand-accent"
                              : dSess.length > 0
                              ? "border-foreground/50 text-foreground"
                              : "border-border text-muted-foreground"
                          }`}
                        >
                          {allDone ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            day.dayNumber
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground pb-1 border-b border-border">
                    {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map(
                      (lbl) => (
                        <div key={lbl}>{lbl}</div>
                      )
                    )}
                  </div>
                  <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                    {monthCells.map((cell, idx) => {
                      if (!cell.dateIso) {
                        return (
                          <div
                            key={`me_empty_${idx}`}
                            className="min-h-[52px] sm:min-h-[68px] rounded-xl bg-secondary/15"
                          />
                        );
                      }
                      const dIso = cell.dateIso;
                      const dSess = sessions.filter((s) => s.date === dIso);
                      const dLogs = logs.filter(
                        (l) => l.scheduledDate === dIso
                      );
                      const dRuns = runs.filter((r) => r.date === dIso);
                      const hasCompleted =
                        dLogs.length > 0 ||
                        dSess.some(
                          (s) => s.type !== "rest" && s.status === "completed"
                        );
                      const hasScheduled = dSess.some(
                        (s) =>
                          s.type !== "rest" &&
                          (s.status === "scheduled" ||
                            s.status === "in_progress")
                      );
                      const hasRestOnly =
                        dSess.length > 0 &&
                        dSess.every((s) => s.type === "rest");
                      const isSel = selectedDate === dIso;
                      const isToday = dIso === todayIso;

                      return (
                        <button
                          key={dIso}
                          type="button"
                          onClick={() => {
                            setSelectedDate(dIso);
                            setWeekCursor(getWeekStartMonday(dIso));
                          }}
                          className={`min-h-[52px] sm:min-h-[68px] rounded-xl border p-1.5 flex flex-col justify-between text-left transition-colors ${
                            isSel
                              ? "border-brand-accent bg-brand-accent/15"
                              : isToday
                              ? "border-foreground/40 bg-secondary/40"
                              : "border-border/70 bg-background/40 hover:bg-secondary/40"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span
                              className={`text-xs font-bold tabular-metrics ${
                                isSel || isToday
                                  ? "text-foreground"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {cell.dayNum}
                            </span>
                            <div className="flex items-center gap-0.5">
                              {hasCompleted && (
                                <span
                                  className="h-2 w-2 rounded-full bg-brand-accent"
                                  title="Completado"
                                />
                              )}
                              {hasScheduled && (
                                <span
                                  className="h-2 w-2 rounded-full bg-foreground/70"
                                  title="Programado"
                                />
                              )}
                              {dRuns.length > 0 && (
                                <span
                                  className="h-2 w-2 rounded-full bg-sky-400"
                                  title="Corrida registrada"
                                />
                              )}
                              {hasRestOnly && !hasCompleted && (
                                <span
                                  className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60"
                                  title="Descanso"
                                />
                              )}
                            </div>
                          </div>

                          {dSess.length > 0 ? (
                            <div className="hidden sm:block text-[10px] font-semibold truncate text-foreground/85 w-full">
                              {dSess[0].title}
                              {dSess.length > 1 ? ` +${dSess.length - 1}` : ""}
                            </div>
                          ) : dRuns.length > 0 ? (
                            <div className="hidden sm:block text-[10px] font-semibold truncate text-sky-400 w-full tabular-metrics">
                              {dRuns[0].distanceKm} km
                            </div>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-border text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-brand-accent" />
                      Completado
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-foreground/70" />
                      Programado
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-sky-400" />
                      Corrida
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />
                      Descanso
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Day Sessions + Inline Self-Assigner */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 rounded-2xl border border-border bg-card overflow-hidden flex flex-col">
                <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Tu entreno · {selectedDate}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-metrics">
                    {selectedDaySessions.length} sesión(es)
                  </span>
                </div>

                {selectedDaySessions.length === 0 ? (
                  <div className="p-6 text-sm text-muted-foreground flex-1">
                    No tienes sesiones programadas para el {selectedDate}. Elige
                    una plantilla a la derecha para probarla o entrenar hoy.
                  </div>
                ) : (
                  <div className="divide-y divide-border flex-1">
                    {selectedDaySessions.map((sess) => {
                      const isDone = sess.status === "completed";
                      return (
                        <div
                          key={sess.id}
                          className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold truncate">
                                {sess.title}
                              </span>
                              <span className="rounded-full border border-border bg-secondary/40 px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground shrink-0">
                                {sess.type === "running"
                                  ? "Corrida"
                                  : sess.type === "tactical"
                                  ? "Táctica"
                                  : "Entreno"}
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {isDone ? (
                                <span className="text-brand-accent font-semibold">
                                  Completada
                                </span>
                              ) : (
                                "Pendiente"
                              )}
                              {sess.estimatedMinutes
                                ? ` · ${sess.estimatedMinutes} min`
                                : ""}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <Link
                              href={`/entrenar/${sess.id}`}
                              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-accent text-brand-accent-fg px-4 text-xs font-bold uppercase tracking-wider whitespace-nowrap"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              {isDone ? "Revisar" : "Entrenar"}
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleDeleteSession(sess.id)}
                              title="Eliminar sesión"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted-foreground hover:text-destructive transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {selectedDayRuns.length > 0 && (
                  <div className="border-t border-border bg-secondary/15 p-4 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-widest text-brand-accent">
                      Corridas registradas ({selectedDate})
                    </div>
                    {selectedDayRuns.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="font-semibold truncate">{r.title}</span>
                        <span className="tabular-metrics text-muted-foreground shrink-0">
                          {r.distanceKm} km · {formatDurationSec(r.movingTimeSec)} ·{" "}
                          {formatPaceSecPerKm(r.paceSecPerKm)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Inline Self-Assign from Templates */}
              <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    <Layers className="h-3.5 w-3.5 text-brand-accent" />
                    Asignar plantilla a mi entreno
                  </div>
                  {templates.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Crea una rutina o semana en{" "}
                      <Link
                        href="/coach/plantillas"
                        className="text-brand-accent font-semibold hover:underline"
                      >
                        Plantillas
                      </Link>{" "}
                      para cargarla en tu calendario personal.
                    </p>
                  ) : (
                    <>
                      <select
                        value={selectedTemplateId}
                        onChange={(e) => setSelectedTemplateId(e.target.value)}
                        className={FIELD_INPUT_CLASS}
                      >
                        {templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            [{t.kind === "week" ? "Semana" : "Rutina"}] {t.name}
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-muted-foreground">
                        Se asignará en <strong>{selectedDate}</strong> (o toda
                        esa semana si es plantilla semanal) sin afectar a tus
                        alumnos.
                      </p>
                    </>
                  )}
                </div>

                {templates.length > 0 && (
                  <Button
                    type="button"
                    disabled={assignBusy || !selectedTemplateId}
                    onClick={handleAssignSelfTemplate}
                    className="w-full rounded-full h-10 text-xs font-bold uppercase tracking-wider"
                  >
                    {assignBusy
                      ? "Asignando..."
                      : `Cargar en ${selectedDate}`}
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : activeTab === "history" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 rounded-2xl border border-border bg-card overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Entrenamientos completados ({logs.length})
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Toca una sesión para ver series y cargas
                </span>
              </div>
              {logs.length === 0 ? (
                <div className="p-6 text-xs text-muted-foreground">
                  Todavía no registraste sesiones personales.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {logs.slice(0, 20).map((log) => {
                    const matchedSess = sessions.find(
                      (s) => s.id === log.sessionId
                    );
                    const totalSets = (log.entries ?? []).reduce(
                      (acc, e) => acc + (e.sets?.length ?? 0),
                      0
                    );
                    const completedSets = (log.entries ?? []).reduce(
                      (acc, e) =>
                        acc + (e.sets ?? []).filter((s) => s.completed).length,
                      0
                    );
                    const weightedSets = (log.entries ?? []).flatMap((e) =>
                      (e.sets ?? []).filter(
                        (s) => s.completed && Number(s.actualWeight || 0) > 0
                      )
                    );
                    const avgWeight =
                      weightedSets.length > 0
                        ? Math.round(
                            weightedSets.reduce(
                              (acc, s) => acc + Number(s.actualWeight || 0),
                              0
                            ) / weightedSets.length
                          )
                        : 0;

                    return (
                      <details key={log.id} className="group">
                        <summary className="px-4 sm:px-5 py-3.5 cursor-pointer list-none flex items-center justify-between gap-3 hover:bg-secondary/30 transition-colors">
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold truncate">
                              {matchedSess?.title ||
                                `Sesión del ${log.scheduledDate}`}
                            </div>
                            <div className="text-xs text-muted-foreground tabular-metrics mt-0.5">
                              {log.scheduledDate} ·{" "}
                              {Math.round((log.durationSec || 0) / 60)} min ·{" "}
                              {(log.entries ?? []).length} ejercicio(s)
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <div className="text-right tabular-metrics">
                              <div className="text-xs font-black text-brand-accent">
                                {completedSets}/{totalSets} series
                              </div>
                              {avgWeight > 0 && (
                                <div className="text-[11px] text-muted-foreground">
                                  {avgWeight} kg prom.
                                </div>
                              )}
                            </div>
                            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180 shrink-0" />
                          </div>
                        </summary>

                        <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-border/60 bg-secondary/15 space-y-2.5 text-xs">
                          {(log.entries ?? []).length === 0 ? (
                            <p className="text-muted-foreground">
                              Sesión sin ejercicios registrados.
                            </p>
                          ) : (
                            <div className="divide-y divide-border/50">
                              {(log.entries ?? []).map((ent) => (
                                <div
                                  key={ent.itemId}
                                  className="py-2 first:pt-0 last:pb-0 space-y-1"
                                >
                                  <div className="font-semibold text-foreground flex flex-wrap items-center gap-1.5">
                                    <span>{ent.exerciseNameSnapshot}</span>
                                    {ent.substitutedFromName && (
                                      <span className="text-[11px] font-normal text-muted-foreground">
                                        (en lugar de {ent.substitutedFromName})
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap gap-1.5 tabular-metrics">
                                    {(ent.sets ?? []).map((s) => {
                                      const parts: string[] = [];
                                      if (s.actualWeight != null && s.actualWeight > 0) {
                                        parts.push(`${s.actualWeight} kg`);
                                      }
                                      if (s.actualReps) {
                                        parts.push(
                                          parts.length > 0
                                            ? `× ${s.actualReps}`
                                            : `${s.actualReps} reps`
                                        );
                                      }
                                      if (s.actualTimeSec) {
                                        parts.push(`${s.actualTimeSec}s`);
                                      }
                                      if (s.actualDistanceM) {
                                        parts.push(`${s.actualDistanceM}m`);
                                      }
                                      const val =
                                        parts.join(" ") ||
                                        (s.completed ? "Hecha" : "Omitida");
                                      return (
                                        <span
                                          key={s.setNumber}
                                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] ${
                                            s.completed
                                              ? "border-border bg-card text-foreground"
                                              : "border-border/50 bg-secondary/40 text-muted-foreground line-through"
                                          }`}
                                        >
                                          <span className="text-muted-foreground font-semibold">
                                            S{s.setNumber}
                                          </span>
                                          <strong className="font-bold">
                                            {val}
                                          </strong>
                                          {s.prescribedWeight != null &&
                                            s.actualWeight != null &&
                                            s.prescribedWeight !==
                                              s.actualWeight && (
                                              <span className="text-[10px] text-muted-foreground">
                                                (obj. {s.prescribedWeight}kg)
                                              </span>
                                            )}
                                          {s.actualRpe != null && (
                                            <span className="text-[10px] text-brand-accent font-semibold">
                                              RPE {s.actualRpe}
                                            </span>
                                          )}
                                        </span>
                                      );
                                    })}
                                  </div>
                                  {ent.notes && (
                                    <p className="text-[11px] text-muted-foreground italic">
                                      {ent.notes}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {log.clientFeedback && (
                            <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
                              <strong className="text-foreground">Notas:</strong>{" "}
                              {log.clientFeedback}
                            </div>
                          )}
                        </div>
                      </details>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-border bg-card overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-border text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Mis corridas ({runs.length})
              </div>
              {runs.length === 0 ? (
                <div className="p-6 text-xs text-muted-foreground">
                  Todavía no registraste corridas personales.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {runs.slice(0, 20).map((r) => (
                    <div
                      key={r.id}
                      className="px-4 sm:px-5 py-3.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-bold truncate">
                            {r.title}
                          </div>
                          <div className="text-xs text-muted-foreground tabular-metrics">
                            {r.date} · {formatDurationSec(r.movingTimeSec)}
                            {r.avgHr ? ` · ${r.avgHr} bpm` : ""}
                            {r.elevationGainM ? ` · +${r.elevationGainM}m` : ""}
                          </div>
                        </div>
                        <div className="text-right tabular-metrics shrink-0">
                          <div className="text-sm font-black text-brand-accent">
                            {r.distanceKm} km
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {formatPaceSecPerKm(r.paceSecPerKm)}
                          </div>
                        </div>
                      </div>
                      {r.notes && (
                        <p className="text-xs text-muted-foreground border-l-2 border-border pl-2.5">
                          {r.notes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* PROGRESS TAB */
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-border bg-card p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Mis entrenamientos
                </div>
                <div className="text-2xl font-black tabular-metrics mt-1.5">
                  {progressStats.totalWorkouts}
                </div>
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Duración promedio
                </div>
                <div className="text-2xl font-black tabular-metrics mt-1.5">
                  {progressStats.avgMinutes} min
                </div>
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Volumen promedio
                </div>
                <div className="text-2xl font-black tabular-metrics mt-1.5">
                  {progressStats.avgVolumeKg.toLocaleString("es-CL")} kg
                </div>
                <div className="text-[11px] text-muted-foreground">
                  por rutina
                </div>
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                  <span>Mi running</span>
                  <Footprints className="h-3.5 w-3.5 text-brand-accent" />
                </div>
                <div className="text-2xl font-black tabular-metrics mt-1.5">
                  {progressStats.totalRunKm.toFixed(1)} km
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {progressStats.totalRuns} corrida(s)
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 rounded-2xl border border-border bg-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-border flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  <Trophy className="h-3.5 w-3.5 text-brand-accent" />
                  Mis récords personales (PR)
                </div>
                {progressStats.prs.length === 0 ? (
                  <div className="p-5 text-xs text-muted-foreground">
                    Completa sesiones con peso registrado para ver tus PRs aquí.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {progressStats.prs.map((pr) => (
                      <div
                        key={pr.name}
                        className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="font-semibold truncate">{pr.name}</span>
                        <span className="tabular-metrics shrink-0">
                          <strong className="text-brand-accent">
                            {pr.maxWeight} kg
                          </strong>{" "}
                          <span className="text-muted-foreground">
                            · {pr.date}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-4">
                <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Mi peso corporal
                </div>
                <form
                  onSubmit={handleAddWeight}
                  className="flex items-center gap-2"
                >
                  <input
                    type="number"
                    step="0.1"
                    min="20"
                    max="350"
                    value={newWeight}
                    onChange={(e) => setNewWeight(e.target.value)}
                    placeholder="Ej. 75.5 kg"
                    className="flex-1 min-w-0 rounded-xl border border-input bg-secondary/50 px-3 py-2 text-xs tabular-metrics"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingWeight || !newWeight}
                    className="rounded-xl h-9 px-4 text-xs font-bold uppercase"
                  >
                    Guardar
                  </Button>
                </form>
                {metrics.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Sin registros de peso corporal aún.
                  </p>
                ) : (
                  <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
                    {metrics.slice(0, 5).map((m) => (
                      <div
                        key={m.id}
                        className="px-3.5 py-2 flex items-center justify-between text-xs tabular-metrics"
                      >
                        <span className="text-muted-foreground">{m.date}</span>
                        <span className="font-bold">{m.weightKg} kg</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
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
            if (newRun) setRuns((prev) => [newRun, ...prev]);
          }}
        />
      )}
    </AppShell>
  );
}
