"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { Check, HelpCircle, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { CoachNotificationsCard } from "@/components/coach/CoachNotificationsCard";
import { BrandMediaPlaceholder } from "@/components/media/YouTubeFacade";
import { Button } from "@/components/ui/button";
import { DashboardSkeleton } from "@/components/ui/Skeletons";
import {
  getSantiagoTodayIso,
  getWeekStartMonday,
  shiftWeek,
} from "@/lib/date/santiago";
import { getFirebaseDb } from "@/lib/firebase/client";
import { getYouTubeThumbnailUrl } from "@/lib/media/youtube";
import { MUSCLE_LABELS, type ExerciseDoc } from "@/types/exercise";
import type { ScheduledSessionDoc } from "@/types/routine";
import type { RunningLogDoc } from "@/types/running";
import type { TacticalBoardDoc } from "@/types/tactical";
import type { PaginatedUsersResponse, UserDoc } from "@/types/user";
import type { WorkoutLogDoc } from "@/types/workout";

function formatPace(secPerKm: number) {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) return "—";
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${String(s).padStart(2, "0")} /km`;
}

interface CoachTodo {
  id: string;
  text: string;
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
}

export default function CoachDashboardPage() {
  const { profile, getIdToken } = useAuth();
  const [clients, setClients] = useState<UserDoc[]>([]);
  const [todaySessions, setTodaySessions] = useState<ScheduledSessionDoc[]>([]);
  const [sessionTitleById, setSessionTitleById] = useState<
    Record<string, string>
  >({});
  const [recentFeedback, setRecentFeedback] = useState<WorkoutLogDoc[]>([]);
  const [recentRuns, setRecentRuns] = useState<
    Array<RunningLogDoc & { clientId?: string }>
  >([]);
  const [runningStats, setRunningStats] = useState({
    weekKm: 0,
    weekRuns: 0,
    weekScheduledRuns: 0,
    avgPaceSecPerKm: 0,
  });
  const [recentBoards, setRecentBoards] = useState<TacticalBoardDoc[]>([]);
  const [recentExercises, setRecentExercises] = useState<ExerciseDoc[]>([]);
  const [todos, setTodos] = useState<CoachTodo[]>([]);
  const [newTodoText, setNewTodoText] = useState("");
  const [savingTodo, setSavingTodo] = useState(false);
  const [todoPage, setTodoPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [stats, setStats] = useState({
    activeClients: 0,
    inactiveClients: 0,
    coachesCount: 0,
    remindersEnabled: 0,
    missingNextWeek: 0,
  });

  useEffect(() => {
    if (
      !profile ||
      (profile.role !== "master" && profile.role !== "coach")
    ) {
      return;
    }
    let cancelled = false;

    async function loadSummary() {
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;

        // 1. Clients + Todos + Recent Exercises + Running Logs in parallel via authenticated APIs
        const [clientsRes, todosRes, exercisesRes, runningRes] =
          await Promise.all([
            fetch("/api/admin/users?role=client&limit=50", {
              headers: { Authorization: `Bearer ${token}` },
            }),
            fetch("/api/coach/todos", {
              headers: { Authorization: `Bearer ${token}` },
            }),
            fetch("/api/exercises/search?limit=48", {
              headers: { Authorization: `Bearer ${token}` },
            }),
            fetch("/api/running/logs?scope=coach", {
              headers: { Authorization: `Bearer ${token}` },
            }),
          ]);

        let ownClients: UserDoc[] = [];
        if (clientsRes.ok && !cancelled) {
          const data = (await clientsRes.json()) as PaginatedUsersResponse;
          ownClients = data.items.filter((u) => !u.readOnly);
          setClients(ownClients);
          setStats((prev) => ({
            ...prev,
            activeClients: ownClients.filter((u) => u.active).length,
            inactiveClients: ownClients.filter((u) => !u.active).length,
            remindersEnabled: ownClients.filter(
              (u) => u.paymentReminder?.enabled
            ).length,
          }));
        }

        if (todosRes.ok && !cancelled) {
          const tData = (await todosRes.json()) as { items?: CoachTodo[] };
          setTodos(tData.items ?? []);
        }

        let loadedRecentExercises: ExerciseDoc[] = [];
        if (exercisesRes.ok && !cancelled) {
          const exData = (await exercisesRes.json()) as {
            items?: ExerciseDoc[];
          };
          loadedRecentExercises = [...(exData.items ?? [])]
            .sort((a, b) => {
              const aPersonal = a.ownerCoachId === profile!.uid ? 1 : 0;
              const bPersonal = b.ownerCoachId === profile!.uid ? 1 : 0;
              if (aPersonal !== bPersonal) return bPersonal - aPersonal;
              return (b.createdAt || "").localeCompare(a.createdAt || "");
            })
            .slice(0, 3);
          setRecentExercises(loadedRecentExercises);
        }

        if (runningRes.ok && !cancelled) {
          const rData = (await runningRes.json()) as {
            items?: Array<RunningLogDoc & { clientId?: string }>;
          };
          const allRuns = rData.items ?? [];
          const weekStart = getWeekStartMonday(getSantiagoTodayIso());
          const weekRuns = allRuns.filter((r) => r.date >= weekStart);
          const totalKm = weekRuns.reduce(
            (acc, r) => acc + (r.distanceKm || 0),
            0
          );
          const totalSec = weekRuns.reduce(
            (acc, r) => acc + (r.movingTimeSec || 0),
            0
          );
          setRunningStats((prev) => ({
            ...prev,
            weekKm: Math.round(totalKm * 10) / 10,
            weekRuns: weekRuns.length,
            avgPaceSecPerKm: totalKm > 0 ? Math.round(totalSec / totalKm) : 0,
          }));
          setRecentRuns(allRuns.slice(0, 4));
        }

        // 2. Firestore collections owned by this coach (individually guarded)
        const db = getFirebaseDb();
        const todayIso = getSantiagoTodayIso();
        const nextWeekStart = shiftWeek(getWeekStartMonday(todayIso), 1);

        const [
          sessionsResult,
          logsResult,
          boardsResult,
          clientsFallbackResult,
          exercisesFallbackResult,
        ] = await Promise.allSettled([
          getDocs(
            query(
              collection(db, "scheduledSessions"),
              where("coachId", "==", profile!.uid)
            )
          ),
          getDocs(
            query(
              collection(db, "workoutLogs"),
              where("coachId", "==", profile!.uid)
            )
          ),
          getDocs(
            query(
              collection(db, "tacticalBoards"),
              where("coachId", "==", profile!.uid)
            )
          ),
          ownClients.length === 0
            ? getDocs(
                query(
                  collection(db, "users"),
                  where("coachId", "==", profile!.uid)
                )
              )
            : Promise.resolve(null),
          loadedRecentExercises.length === 0
            ? getDocs(
                query(collection(db, "exercises"), where("scope", "==", "global"))
              )
            : Promise.resolve(null),
        ]);

        if (!cancelled) {
          if (
            loadedRecentExercises.length === 0 &&
            exercisesFallbackResult.status === "fulfilled" &&
            exercisesFallbackResult.value
          ) {
            const fbEx = exercisesFallbackResult.value.docs
              .map((d) => ({ ...(d.data() as ExerciseDoc), id: d.id }))
              .filter((e) => !e.archived)
              .sort((a, b) =>
                (b.createdAt || "").localeCompare(a.createdAt || "")
              )
              .slice(0, 3);
            setRecentExercises(fbEx);
          }
          if (
            ownClients.length === 0 &&
            clientsFallbackResult.status === "fulfilled" &&
            clientsFallbackResult.value
          ) {
            ownClients = clientsFallbackResult.value.docs
              .map((d) => ({ ...(d.data() as UserDoc), uid: d.id }))
              .filter((u) => u.role === "client");
            setClients(ownClients);
            setStats((prev) => ({
              ...prev,
              activeClients: ownClients.filter((u) => u.active).length,
              inactiveClients: ownClients.filter((u) => !u.active).length,
              remindersEnabled: ownClients.filter(
                (u) => u.paymentReminder?.enabled
              ).length,
            }));
          }

          if (sessionsResult.status === "fulfilled") {
            const allCoachSessions = sessionsResult.value.docs.map((d) => ({
              ...(d.data() as ScheduledSessionDoc),
              id: d.id,
            }));
            const titlesMap: Record<string, string> = {};
            for (const s of allCoachSessions) {
              titlesMap[s.id] = s.title;
            }
            setSessionTitleById(titlesMap);
            setTodaySessions(
              allCoachSessions.filter((s) => s.date === todayIso)
            );
            const clientsWithNextWeek = new Set(
              allCoachSessions
                .filter((s) => s.weekStartDate === nextWeekStart)
                .map((s) => s.clientId)
            );
            const missing = ownClients.filter(
              (c) => c.active && !clientsWithNextWeek.has(c.uid)
            ).length;
            setStats((prev) => ({ ...prev, missingNextWeek: missing }));
            const thisWeekStart = getWeekStartMonday(todayIso);
            const scheduledRuns = allCoachSessions.filter(
              (s) =>
                s.type === "running" && s.weekStartDate === thisWeekStart
            ).length;
            setRunningStats((prev) => ({
              ...prev,
              weekScheduledRuns: scheduledRuns,
            }));
          }

          if (logsResult.status === "fulfilled") {
            const withFeedback = logsResult.value.docs
              .map((d) => ({ ...(d.data() as WorkoutLogDoc), id: d.id }))
              .filter((l) => Boolean(l.clientFeedback))
              .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
              .slice(0, 3);
            setRecentFeedback(withFeedback);
          }

          if (boardsResult.status === "fulfilled") {
            const latestBoards = boardsResult.value.docs
              .map((d) => ({ ...(d.data() as TacticalBoardDoc), id: d.id }))
              .sort((a, b) =>
                (b.updatedAt || b.createdAt || "").localeCompare(
                  a.updatedAt || a.createdAt || ""
                )
              )
              .slice(0, 3);
            setRecentBoards(latestBoards);
          }
        }

        if (profile!.role === "master" && !cancelled) {
          let loadedCoaches = false;
          try {
            const coachRes = await fetch("/api/admin/users?role=coach&limit=50", {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (coachRes.ok && !cancelled) {
              const coachData = (await coachRes.json()) as PaginatedUsersResponse;
              setStats((prev) => ({ ...prev, coachesCount: coachData.total }));
              loadedCoaches = true;
            }
          } catch {
            // Fall through to direct Firestore fallback
          }
          if (!loadedCoaches && !cancelled) {
            try {
              const cSnap = await getDocs(
                query(collection(db, "users"), where("role", "==", "coach"))
              );
              if (!cancelled) {
                setStats((prev) => ({ ...prev, coachesCount: cSnap.size }));
              }
            } catch {
              // Non-blocking
            }
          }
        }
      } catch {
        // Guard against transient errors during route/auth transitions
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadSummary();
    return () => {
      cancelled = true;
    };
  }, [getIdToken, profile]);

  async function handleAddTodo(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newTodoText.trim();
    if (!trimmed || savingTodo) return;
    setSavingTodo(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch("/api/coach/todos", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: trimmed }),
      });
      if (res.ok) {
        const data = (await res.json()) as { item: CoachTodo };
        setTodos((prev) => [data.item, ...prev]);
        setNewTodoText("");
      }
    } finally {
      setSavingTodo(false);
    }
  }

  async function handleToggleTodo(todo: CoachTodo) {
    const previous = todos;
    const nextCompleted = !todo.completed;
    const nextCompletedAt = nextCompleted ? new Date().toISOString() : null;
    setTodos((prev) =>
      prev
        .map((t) =>
          t.id === todo.id
            ? { ...t, completed: nextCompleted, completedAt: nextCompletedAt }
            : t
        )
        .sort((a, b) => {
          if (a.completed !== b.completed) return a.completed ? 1 : -1;
          return b.createdAt.localeCompare(a.createdAt);
        })
    );
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Sin sesión");
      const res = await fetch("/api/coach/todos", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: todo.id, completed: nextCompleted }),
      });
      if (!res.ok) throw new Error("Request failed");
    } catch {
      setTodos(previous);
    }
  }

  async function handleRemoveTodo(id: string) {
    const previous = todos;
    setTodos((prev) => prev.filter((t) => t.id !== id));
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Sin sesión");
      const res = await fetch(`/api/coach/todos?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Request failed");
    } catch {
      setTodos(previous);
    }
  }

  const clientNameById = new Map(
    clients.map((c) => [c.uid, `${c.firstName} ${c.lastName}`])
  );
  const completedToday = todaySessions.filter(
    (s) => s.status === "completed"
  ).length;

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
            DASHBOARD
          </h1>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/coach/agenda"
              className="inline-flex h-10 items-center justify-center rounded-full border border-border bg-card px-5 text-xs font-semibold uppercase tracking-wider hover:bg-secondary whitespace-nowrap"
            >
              Ver Agenda
            </Link>
            <Link
              href="/coach/alumnos"
              className="inline-flex h-10 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg px-5 text-xs font-bold uppercase tracking-wider whitespace-nowrap"
            >
              Gestionar alumnos
            </Link>
            {profile?.role === "master" && (
              <Link
                href="/master/entrenadores"
                className="inline-flex h-10 items-center justify-center rounded-full border border-border bg-card px-5 text-xs font-semibold uppercase tracking-wider hover:bg-secondary whitespace-nowrap"
              >
                Entrenadores ({stats.coachesCount})
              </Link>
            )}
          </div>
        </div>

        {/* Clean Monochrome Editorial Telemetry Strip & Content */}
        {loading ? (
          <DashboardSkeleton />
        ) : (
          <>
        <div className="rounded-2xl border border-border bg-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border">
          <div className="p-4 sm:p-5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-accent shrink-0" />
              <span className="truncate">Alumnos activos</span>
            </div>
            <div className="text-2xl font-black tabular-metrics mt-2">
              {stats.activeClients}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {stats.inactiveClients} inactivos
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-foreground shrink-0" />
              <span className="truncate">Sesiones hoy</span>
            </div>
            <div className="text-2xl font-black tabular-metrics mt-2 whitespace-nowrap">
              {completedToday} / {todaySessions.length}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {todaySessions.length - completedToday} pendientes
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground shrink-0" />
              <span className="truncate">Pend. semana próx.</span>
            </div>
            <div className="text-2xl font-black tabular-metrics mt-2">
              {stats.missingNextWeek}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              Antes del lunes 00:00
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-complementary shrink-0" />
              <span className="truncate">Recordatorios pago</span>
            </div>
            <div className="text-2xl font-black tabular-metrics mt-2">
              {stats.remindersEnabled}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              Opcionales activos
            </div>
          </div>
        </div>

        {/* Row 1: Today's Sessions & Coach Pending Tasks (No-History To-Do) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-2xl border border-border bg-card overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-border text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Actividad programada hoy ({todaySessions.length})
            </div>
            {todaySessions.length === 0 ? (
              <div className="p-6 text-sm text-muted-foreground">
                No hay sesiones programadas para hoy.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {todaySessions.map((s) => (
                  <div
                    key={s.id}
                    className="p-4 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">
                        {clientNameById.get(s.clientId) || "Alumno"}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {s.title} ·{" "}
                        {s.status === "completed" ? "Completada" : "Pendiente"}
                      </div>
                    </div>
                    <div
                      className={
                        s.type !== "rest" && s.status !== "completed"
                          ? "grid grid-cols-2 gap-2 shrink-0 w-full sm:w-[230px]"
                          : "grid grid-cols-1 shrink-0 w-full sm:w-[110px]"
                      }
                    >
                      {s.type !== "rest" && s.status !== "completed" && (
                        <Link
                          href={`/coach/sesion-en-vivo/${s.id}`}
                          className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-brand-accent text-brand-accent-fg px-2.5 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap text-center"
                        >
                          En vivo
                        </Link>
                      )}
                      <Link
                        href={`/coach/alumnos/${s.clientId}`}
                        className="inline-flex h-9 w-full items-center justify-center rounded-lg border border-border px-2.5 text-xs font-medium hover:bg-secondary whitespace-nowrap text-center"
                      >
                        Ficha
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pending Tasks / Notes (completed auto-disappear after 24h) */}
          <div className="lg:col-span-5 rounded-2xl border border-border bg-card min-h-[330px] flex flex-col">
            <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Notas de pendientes ({todos.filter((t) => !t.completed).length})
                </span>
                <div className="relative group inline-flex items-center">
                  <button
                    type="button"
                    aria-label="Información sobre tareas completadas"
                    className="text-muted-foreground hover:text-foreground transition-colors p-0.5"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                  </button>
                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity absolute right-0 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 bottom-full mb-2 z-30 w-56 rounded-xl border border-border bg-popover px-3 py-2 text-[11px] leading-snug text-popover-foreground shadow-lg">
                    Las tareas marcadas como completadas desaparecen
                    automáticamente después de 24 horas.
                  </div>
                </div>
              </div>
            </div>

            <form
              onSubmit={handleAddTodo}
              className="p-3.5 border-b border-border flex items-center gap-2"
            >
              <input
                value={newTodoText}
                onChange={(e) => setNewTodoText(e.target.value)}
                placeholder="Ej. Ajustar carga a Lucas para lunes..."
                maxLength={240}
                className="flex-1 min-w-0 rounded-xl border border-input bg-secondary/50 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <Button
                type="submit"
                size="sm"
                disabled={savingTodo || !newTodoText.trim()}
                className="rounded-xl h-8 px-3 text-xs font-bold uppercase gap-1 shrink-0 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar
              </Button>
            </form>

            {todos.length === 0 ? (
              <div className="p-5 text-xs text-muted-foreground flex-1">
                Sin tareas pendientes por ahora.
              </div>
            ) : (
              <div className="divide-y divide-border flex-1">
                {todos
                  .slice((todoPage - 1) * 4, todoPage * 4)
                  .map((todo) => (
                  <div
                    key={todo.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs leading-relaxed ${
                          todo.completed
                            ? "line-through text-muted-foreground"
                            : "text-foreground"
                        }`}
                      >
                        {todo.text}
                      </p>
                      {todo.completed && (
                        <span className="text-[10px] uppercase tracking-wider text-brand-accent font-semibold">
                          Completada · se borrará en 24h
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleTodo(todo)}
                        title={
                          todo.completed
                            ? "Marcar como pendiente"
                            : "Marcar como completada (se borrará en 24h)"
                        }
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                          todo.completed
                            ? "border-brand-accent bg-brand-accent text-brand-accent-fg"
                            : "border-border text-brand-accent hover:bg-brand-accent hover:text-brand-accent-fg"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveTodo(todo.id)}
                        title="Eliminar ahora"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {todos.length > 4 && (
              <div className="px-4 py-2.5 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Pág. {todoPage} / {Math.ceil(todos.length / 4)}
                </span>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={todoPage <= 1}
                    onClick={() => setTodoPage((p) => Math.max(1, p - 1))}
                    className="h-7 px-2.5 text-xs"
                  >
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={todoPage >= Math.ceil(todos.length / 4)}
                    onClick={() =>
                      setTodoPage((p) =>
                        Math.min(Math.ceil(todos.length / 4), p + 1)
                      )
                    }
                    className="h-7 px-2.5 text-xs"
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Notifications */}
        <CoachNotificationsCard />

        {/* Row 2: Latest Tactical Boards, Latest Exercises & Recent Feedback */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Latest Tactical Boards with Mini Pitch Cards */}
          <div className="rounded-2xl border border-border bg-card overflow-hidden h-full flex flex-col">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Últimas pizarras / jugadas
              </span>
              <Link
                href="/coach/pizarras"
                className="text-xs font-semibold text-brand-accent hover:underline"
              >
                Ver todas
              </Link>
            </div>
            {recentBoards.length === 0 ? (
              <div className="p-5 text-xs text-muted-foreground">
                Todavía no creaste pizarras tácticas.
              </div>
            ) : (
              <div className="p-3.5 space-y-2.5">
                {recentBoards.map((board) => {
                  const firstStep = board.steps?.[0];
                  return (
                    <Link
                      key={board.id}
                      href="/coach/pizarras"
                      className="group flex items-center gap-3 rounded-xl border border-border bg-secondary/25 p-2.5 hover:border-brand-accent/50 transition-colors"
                    >
                      {/* Mini SVG Pitch Preview */}
                      <div className="w-20 aspect-[3/2] rounded-lg overflow-hidden border border-border bg-[#0c2918] shrink-0">
                        <svg
                          viewBox="0 0 100 66"
                          className="h-full w-full"
                          aria-hidden="true"
                        >
                          <rect
                            x="2"
                            y="2"
                            width="96"
                            height="62"
                            fill="none"
                            stroke="rgba(255,255,255,0.3)"
                            strokeWidth="1"
                          />
                          <line
                            x1="50"
                            y1="2"
                            x2="50"
                            y2="64"
                            stroke="rgba(255,255,255,0.22)"
                            strokeWidth="0.9"
                          />
                          <circle
                            cx="50"
                            cy="33"
                            r="9"
                            fill="none"
                            stroke="rgba(255,255,255,0.22)"
                            strokeWidth="0.9"
                          />
                          {(firstStep?.arrows ?? []).map((arr) => (
                            <line
                              key={arr.id}
                              x1={arr.from.x}
                              y1={arr.from.y * 0.66}
                              x2={arr.to.x}
                              y2={arr.to.y * 0.66}
                              stroke={
                                arr.kind === "shot"
                                  ? "#EF4444"
                                  : arr.kind === "pass"
                                  ? "#FFFFFF"
                                  : "var(--brand-accent)"
                              }
                              strokeWidth="1.6"
                              strokeDasharray={
                                arr.kind === "pass" ? "2.2 1.8" : undefined
                              }
                            />
                          ))}
                          {(firstStep?.pieces ?? []).map((p) => (
                            <circle
                              key={p.id}
                              cx={p.x}
                              cy={p.y * 0.66}
                              r={p.type === "ball" ? 2.1 : 2.8}
                              fill={
                                p.type === "ball"
                                  ? "#FFFFFF"
                                  : p.type === "team_a"
                                  ? "var(--brand-accent)"
                                  : p.type === "team_b"
                                  ? "#3B82F6"
                                  : "#F59E0B"
                              }
                              stroke="#09090B"
                              strokeWidth="0.6"
                            />
                          ))}
                        </svg>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate group-hover:text-brand-accent transition-colors">
                          {board.title}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5 tabular-metrics">
                          {board.steps?.length || 1}{" "}
                          {(board.steps?.length || 1) === 1 ? "paso" : "pasos"}{" "}
                          ·{" "}
                          {board.pitchType === "full"
                            ? "Cancha completa"
                            : "Media cancha"}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* Latest Exercises Added with Mini Thumbnails */}
          <div className="rounded-2xl border border-border bg-card overflow-hidden h-full flex flex-col">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Últimos ejercicios agregados
              </span>
              <Link
                href="/coach/biblioteca"
                className="text-xs font-semibold text-brand-accent hover:underline"
              >
                Biblioteca
              </Link>
            </div>
            {recentExercises.length === 0 ? (
              <div className="p-5 text-xs text-muted-foreground">
                Sin ejercicios cargados todavía.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {recentExercises.map((ex) => {
                  const thumbUrl = ex.youtubeVideoId
                    ? getYouTubeThumbnailUrl(ex.youtubeVideoId)
                    : ex.fallbackMediaUrl;
                  return (
                    <Link
                      key={ex.id}
                      href="/coach/biblioteca"
                      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
                    >
                      <div className="w-14 aspect-video rounded-lg overflow-hidden border border-border bg-secondary shrink-0">
                        {thumbUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumbUrl}
                            alt={ex.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <BrandMediaPlaceholder compact />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate">
                          {ex.name}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5 flex items-center justify-between gap-2">
                          <span className="truncate">
                            {MUSCLE_LABELS[ex.primaryMuscle] ?? ex.primaryMuscle}
                          </span>
                          <span className="shrink-0 uppercase text-[10px] tracking-wider font-semibold">
                            {ex.scope === "personal" ? "Personal" : "Global"}
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Client Feedback Linked to Workout Session */}
          <div className="rounded-2xl border border-border bg-card overflow-hidden h-full flex flex-col">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Último feedback de alumnos
              </span>
              <span className="text-[11px] text-muted-foreground tabular-metrics">
                {recentFeedback.length} recientes
              </span>
            </div>
            {recentFeedback.length === 0 ? (
              <div className="p-5 text-xs text-muted-foreground">
                Sin comentarios recientes de alumnos.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {recentFeedback.map((log) => {
                  const sessTitle =
                    sessionTitleById[log.sessionId] ||
                    `Sesión del ${log.scheduledDate}`;
                  return (
                    <Link
                      key={log.id}
                      href={`/coach/alumnos/${log.clientId}`}
                      className="block px-5 py-3.5 space-y-1.5 hover:bg-secondary/30 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-foreground truncate">
                          {clientNameById.get(log.clientId) || "Alumno"}
                        </span>
                        <span className="text-muted-foreground tabular-metrics shrink-0">
                          {log.scheduledDate}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-brand-accent font-medium tabular-metrics">
                        <span className="truncate">{sessTitle}</span>
                        {log.totalVolumeKg > 0 && (
                          <span className="text-muted-foreground shrink-0">
                            · {log.totalVolumeKg.toLocaleString("es-CL")} kg
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2 border-l-2 border-border pl-2.5">
                        {log.clientFeedback}
                      </p>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Running Summary Card */}
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Running de la semana
            </span>
            <div className="flex flex-wrap items-center gap-4 text-xs tabular-metrics">
              <span>
                <strong className="text-foreground">
                  {runningStats.weekKm.toFixed(1)} km
                </strong>{" "}
                <span className="text-muted-foreground">acumulados</span>
              </span>
              <span>
                <strong className="text-foreground">
                  {runningStats.weekRuns}
                </strong>
                <span className="text-muted-foreground">
                  /{runningStats.weekScheduledRuns} corridas
                </span>
              </span>
              <span>
                <span className="text-muted-foreground">Ritmo prom.: </span>
                <strong className="text-brand-accent">
                  {formatPace(runningStats.avgPaceSecPerKm)}
                </strong>
              </span>
            </div>
          </div>
          {recentRuns.length === 0 ? (
            <div className="p-5 text-xs text-muted-foreground">
              Todavía no hay corridas registradas por tus alumnos.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border">
              {recentRuns.map((run) => {
                const cId = run.clientId;
                return (
                  <Link
                    key={run.id}
                    href={`/coach/alumnos/${cId}`}
                    className="p-4 space-y-1 hover:bg-secondary/30 transition-colors block"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold truncate">
                        {clientNameById.get(cId) || "Alumno"}
                      </span>
                      <span className="text-[11px] text-muted-foreground tabular-metrics shrink-0">
                        {run.date}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {run.title}
                    </div>
                    <div className="text-xs font-bold text-brand-accent tabular-metrics">
                      {run.distanceKm.toFixed(1)} km ·{" "}
                      {formatPace(run.paceSecPerKm ?? 0)}
                      {run.avgHr ? ` · ${run.avgHr} bpm` : ""}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
