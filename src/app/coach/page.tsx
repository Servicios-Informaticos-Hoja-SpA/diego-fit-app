"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { Check, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import {
  getSantiagoTodayIso,
  getWeekStartMonday,
  shiftWeek,
} from "@/lib/date/santiago";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { ExerciseDoc } from "@/types/exercise";
import type { ScheduledSessionDoc } from "@/types/routine";
import type { TacticalBoardDoc } from "@/types/tactical";
import type { PaginatedUsersResponse, UserDoc } from "@/types/user";
import type { WorkoutLogDoc } from "@/types/workout";

interface CoachTodo {
  id: string;
  text: string;
  createdAt: string;
}

export default function CoachDashboardPage() {
  const { profile, getIdToken } = useAuth();
  const [clients, setClients] = useState<UserDoc[]>([]);
  const [todaySessions, setTodaySessions] = useState<ScheduledSessionDoc[]>([]);
  const [recentFeedback, setRecentFeedback] = useState<WorkoutLogDoc[]>([]);
  const [recentBoards, setRecentBoards] = useState<TacticalBoardDoc[]>([]);
  const [recentExercises, setRecentExercises] = useState<ExerciseDoc[]>([]);
  const [todos, setTodos] = useState<CoachTodo[]>([]);
  const [newTodoText, setNewTodoText] = useState("");
  const [savingTodo, setSavingTodo] = useState(false);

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

        // 1. Clients + Todos + Recent Exercises in parallel via authenticated APIs
        const [clientsRes, todosRes, exercisesRes] = await Promise.all([
          fetch("/api/admin/users?role=client&limit=50", {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch("/api/coach/todos", {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch("/api/exercises/search?limit=48", {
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
            .slice(0, 5);
          setRecentExercises(loadedRecentExercises);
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
              .slice(0, 5);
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
          }

          if (logsResult.status === "fulfilled") {
            const withFeedback = logsResult.value.docs
              .map((d) => ({ ...(d.data() as WorkoutLogDoc), id: d.id }))
              .filter((l) => Boolean(l.clientFeedback))
              .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
              .slice(0, 5);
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
              .slice(0, 5);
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

  async function handleRemoveTodo(id: string) {
    // Optimistic removal — completing or deleting removes permanently with no history
    setTodos((prev) => prev.filter((t) => t.id !== id));
    try {
      const token = await getIdToken();
      if (!token) return;
      await fetch(`/api/coach/todos?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Ignore network error after optimistic UI update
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
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
              {profile?.role === "master"
                ? "Panel Master · America/Santiago"
                : "Panel Entrenador · America/Santiago"}
            </div>
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight mt-1">
              RESUMEN OPERATIVO
            </h1>
          </div>

          <div className="flex flex-wrap gap-2">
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

        {/* Clean Monochrome Editorial Telemetry Strip */}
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
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">
                        {clientNameById.get(s.clientId) || "Alumno"}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {s.title} ·{" "}
                        {s.status === "completed" ? "Completada" : "Pendiente"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {s.type !== "rest" && s.status !== "completed" && (
                        <Link
                          href={`/coach/sesion-en-vivo/${s.id}`}
                          className="inline-flex h-8 flex-1 sm:flex-initial items-center justify-center rounded-md bg-brand-accent text-brand-accent-fg px-3 text-xs font-bold uppercase whitespace-nowrap"
                        >
                          Dirigir en vivo
                        </Link>
                      )}
                      <Link
                        href={`/coach/alumnos/${s.clientId}`}
                        className="inline-flex h-8 items-center justify-center rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary whitespace-nowrap"
                      >
                        Ficha
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pending Tasks / Notes (completing deletes permanently) */}
          <div className="lg:col-span-5 rounded-2xl border border-border bg-card overflow-hidden h-fit">
            <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Notas de pendientes ({todos.length})
              </span>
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
              <div className="p-5 text-xs text-muted-foreground">
                Sin tareas pendientes. Al completar o eliminar una tarea se
                borra automáticamente.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {todos.map((todo) => (
                  <div
                    key={todo.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <p className="text-xs leading-relaxed flex-1">
                      {todo.text}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRemoveTodo(todo.id)}
                        title="Completar (eliminar de pendientes)"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-brand-accent hover:bg-brand-accent hover:text-brand-accent-fg transition-colors"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveTodo(todo.id)}
                        title="Eliminar"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Latest Tactical Boards, Latest Exercises & Recent Feedback */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Latest Tactical Boards */}
          <div className="rounded-2xl border border-border bg-card overflow-hidden h-fit">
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
              <div className="divide-y divide-border">
                {recentBoards.map((board) => (
                  <Link
                    key={board.id}
                    href="/coach/pizarras"
                    className="block px-5 py-3 hover:bg-secondary/30 transition-colors"
                  >
                    <div className="text-sm font-semibold truncate">
                      {board.title}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5 tabular-metrics">
                      {board.steps?.length || 1}{" "}
                      {(board.steps?.length || 1) === 1 ? "paso" : "pasos"} ·{" "}
                      {board.pitchType === "full"
                        ? "Cancha completa"
                        : "Media cancha"}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Latest Exercises Added */}
          <div className="rounded-2xl border border-border bg-card overflow-hidden h-fit">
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
                {recentExercises.map((ex) => (
                  <Link
                    key={ex.id}
                    href="/coach/biblioteca"
                    className="block px-5 py-3 hover:bg-secondary/30 transition-colors"
                  >
                    <div className="text-sm font-semibold truncate">
                      {ex.name}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5 flex items-center justify-between gap-2">
                      <span className="truncate">{ex.primaryMuscle}</span>
                      <span className="shrink-0 uppercase text-[10px] tracking-wider font-semibold">
                        {ex.scope === "personal" ? "Personal" : "Global"}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Recent Client Feedback */}
          <div className="rounded-2xl border border-border bg-card overflow-hidden h-fit">
            <div className="px-5 py-3.5 border-b border-border text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Último feedback de alumnos
            </div>
            {recentFeedback.length === 0 ? (
              <div className="p-5 text-xs text-muted-foreground">
                Sin comentarios recientes de alumnos.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {recentFeedback.map((log) => (
                  <div key={log.id} className="px-5 py-3 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <Link
                        href={`/coach/alumnos/${log.clientId}`}
                        className="font-semibold hover:text-brand-accent"
                      >
                        {clientNameById.get(log.clientId) || "Alumno"}
                      </Link>
                      <span className="text-muted-foreground tabular-metrics">
                        {log.scheduledDate}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                      {log.clientFeedback}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
