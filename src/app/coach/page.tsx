"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import {
  Activity,
  ArrowUpRight,
  Calendar,
  Check,
  Footprints,
  HelpCircle,
  MessageSquare,
  Play,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { CoachNotificationsCard } from "@/components/coach/CoachNotificationsCard";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { DashboardSkeleton } from "@/components/ui/Skeletons";
import { getSwrCached, setCached } from "@/lib/cache/client-cache";
import {
  getSantiagoTodayIso,
  getWeekStartMonday,
  shiftWeek,
} from "@/lib/date/santiago";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { ScheduledSessionDoc } from "@/types/routine";
import type { RunningLogDoc } from "@/types/running";
import type { PaginatedUsersResponse, UserDoc } from "@/types/user";
import type { WorkoutLogDoc } from "@/types/workout";

interface CoachTodo {
  id: string;
  text: string;
  date?: string | null;
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
}

function formatPace(secPerKm: number) {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) return "—";
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${String(s).padStart(2, "0")} /km`;
}

function formatTodayLabel(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("es-CL", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(dt);
}

function ClientAvatar({
  client,
  size = "sm",
}: {
  client?: UserDoc;
  size?: "xs" | "sm";
}) {
  const initials = client
    ? `${client.firstName?.[0] ?? ""}${client.lastName?.[0] ?? ""}`.toUpperCase() ||
      "A"
    : "A";
  const cls = size === "xs" ? "h-6 w-6 text-[10px]" : "h-9 w-9 text-xs";
  return (
    <div
      className={`${cls} rounded-full border border-border bg-secondary overflow-hidden flex items-center justify-center font-bold shrink-0`}
    >
      {client?.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={client.photoUrl}
          alt={`${client.firstName} ${client.lastName}`}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="text-muted-foreground">{initials}</span>
      )}
    </div>
  );
}

export default function CoachDashboardPage() {
  const { profile, getIdToken } = useAuth();
  const [todayIso] = useState(() => getSantiagoTodayIso());

  const [clients, setClients] = useState<UserDoc[]>([]);
  const [todaySessions, setTodaySessions] = useState<ScheduledSessionDoc[]>([]);
  const [sessionTitleById, setSessionTitleById] = useState<
    Record<string, string>
  >({});
  const [recentFeedback, setRecentFeedback] = useState<WorkoutLogDoc[]>([]);
  const [recentRuns, setRecentRuns] = useState<
    Array<RunningLogDoc & { clientId?: string }>
  >([]);
  const [missingNextWeekIds, setMissingNextWeekIds] = useState<string[]>([]);
  const [todos, setTodos] = useState<CoachTodo[]>([]);
  const [newTodoText, setNewTodoText] = useState("");
  const [savingTodo, setSavingTodo] = useState(false);
  const [todoPage, setTodoPage] = useState(1);
  const [mobileTab, setMobileTab] = useState<"hoy" | "actividad" | "pendientes">("hoy");
  const [loading, setLoading] = useState(true);

  const [stats, setStats] = useState({
    activeClients: 0,
    inactiveClients: 0,
    coachesCount: 0,
    weekCompleted: 0,
    weekTotal: 0,
    missingNextWeek: 0,
  });

  const [runningStats, setRunningStats] = useState({
    weekKm: 0,
    weekRuns: 0,
    weekScheduledRuns: 0,
    avgPaceSecPerKm: 0,
  });

  useEffect(() => {
    if (
      !profile ||
      (profile.role !== "master" && profile.role !== "coach")
    ) {
      return;
    }
    let cancelled = false;
    const cacheKey = `coach_dashboard_v2:${profile.uid}`;
    const cached = getSwrCached<{
      clients: UserDoc[];
      todaySessions: ScheduledSessionDoc[];
      sessionTitleById: Record<string, string>;
      recentFeedback: WorkoutLogDoc[];
      recentRuns: Array<RunningLogDoc & { clientId?: string }>;
      missingNextWeekIds: string[];
      runningStats: typeof runningStats;
      todos: CoachTodo[];
      stats: typeof stats;
    }>(cacheKey, 45_000);

    async function loadSummary() {
      if (cached) {
        await Promise.resolve();
        if (!cancelled) {
          setClients(cached.data.clients);
          setTodaySessions(cached.data.todaySessions);
          setSessionTitleById(cached.data.sessionTitleById);
          setRecentFeedback(cached.data.recentFeedback);
          setRecentRuns(cached.data.recentRuns);
          setMissingNextWeekIds(cached.data.missingNextWeekIds);
          setRunningStats(cached.data.runningStats);
          setTodos(cached.data.todos);
          setStats(cached.data.stats);
          setLoading(false);
        }
      }

      try {
        const token = await getIdToken();
        if (!token || cancelled) return;

        const db = getFirebaseDb();
        const currentWeekStart = getWeekStartMonday(todayIso);
        const nextWeekStart = shiftWeek(currentWeekStart, 1);

        const [
          clientsRes,
          todosRes,
          runningRes,
          sessionsResult,
          logsResult,
          coachesRes,
        ] = await Promise.allSettled([
          fetch("/api/admin/users?role=client&limit=50", {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch("/api/coach/todos", {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch("/api/running/logs?scope=coach", {
            headers: { Authorization: `Bearer ${token}` },
          }),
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
          profile!.role === "master"
            ? fetch("/api/admin/users?role=coach&limit=50", {
                headers: { Authorization: `Bearer ${token}` },
              })
            : Promise.resolve(null),
        ]);

        if (cancelled) return;

        let ownClients: UserDoc[] = [];
        if (clientsRes.status === "fulfilled" && clientsRes.value.ok) {
          const data = (await clientsRes.value.json()) as PaginatedUsersResponse;
          ownClients = data.items.filter((u) => !u.readOnly);
        } else {
          const fbSnap = await getDocs(
            query(collection(db, "users"), where("coachId", "==", profile!.uid))
          ).catch(() => null);
          if (fbSnap) {
            ownClients = fbSnap.docs
              .map((d) => ({ ...(d.data() as UserDoc), uid: d.id }))
              .filter((u) => u.role === "client");
          }
        }
        setClients(ownClients);

        let nextTodos = cached?.data.todos ?? [];
        if (todosRes.status === "fulfilled" && todosRes.value.ok) {
          const tData = (await todosRes.value.json()) as { items?: CoachTodo[] };
          nextTodos = tData.items ?? [];
          setTodos(nextTodos);
        }

        let nextRecentRuns: Array<RunningLogDoc & { clientId?: string }> = [];
        let nextRunningStats = {
          weekKm: 0,
          weekRuns: 0,
          weekScheduledRuns: 0,
          avgPaceSecPerKm: 0,
        };
        if (runningRes.status === "fulfilled" && runningRes.value.ok) {
          const rData = (await runningRes.value.json()) as {
            items?: Array<RunningLogDoc & { clientId?: string }>;
          };
          const allRuns = rData.items ?? [];
          const weekRuns = allRuns.filter((r) => r.date >= currentWeekStart);
          const totalKm = weekRuns.reduce(
            (acc, r) => acc + (r.distanceKm || 0),
            0
          );
          const totalSec = weekRuns.reduce(
            (acc, r) => acc + (r.movingTimeSec || 0),
            0
          );
          nextRunningStats = {
            ...nextRunningStats,
            weekKm: Math.round(totalKm * 10) / 10,
            weekRuns: weekRuns.length,
            avgPaceSecPerKm: totalKm > 0 ? Math.round(totalSec / totalKm) : 0,
          };
          nextRecentRuns = allRuns.slice(0, 4);
        }

        let nextTodaySessions: ScheduledSessionDoc[] = [];
        const nextTitlesMap: Record<string, string> = {};
        let nextMissingIds: string[] = [];
        let weekCompleted = 0;
        let weekTotal = 0;

        if (sessionsResult.status === "fulfilled") {
          const allCoachSessions = sessionsResult.value.docs
            .map((d) => ({
              ...(d.data() as ScheduledSessionDoc),
              id: d.id,
            }))
            .filter((s) => s.clientId !== profile!.uid);
          for (const s of allCoachSessions) nextTitlesMap[s.id] = s.title;

          nextTodaySessions = allCoachSessions
            .filter((s) => s.date === todayIso && s.type !== "rest")
            .sort((a, b) => a.order - b.order);

          const thisWeekTrainings = allCoachSessions.filter(
            (s) => s.weekStartDate === currentWeekStart && s.type !== "rest"
          );
          weekTotal = thisWeekTrainings.length;
          weekCompleted = thisWeekTrainings.filter(
            (s) => s.status === "completed"
          ).length;

          nextRunningStats = {
            ...nextRunningStats,
            weekScheduledRuns: thisWeekTrainings.filter(
              (s) => s.type === "running"
            ).length,
          };

          const clientsWithNextWeek = new Set(
            allCoachSessions
              .filter((s) => s.weekStartDate === nextWeekStart)
              .map((s) => s.clientId)
          );
          nextMissingIds = ownClients
            .filter((c) => c.active && !clientsWithNextWeek.has(c.uid))
            .map((c) => c.uid);
        }

        let nextRecentFeedback: WorkoutLogDoc[] = [];
        if (logsResult.status === "fulfilled") {
          nextRecentFeedback = logsResult.value.docs
            .map((d) => ({ ...(d.data() as WorkoutLogDoc), id: d.id }))
            .filter(
              (l) =>
                l.clientId !== profile!.uid && Boolean(l.clientFeedback)
            )
            .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
            .slice(0, 3);
        }

        let coachesCount = 0;
        if (
          profile!.role === "master" &&
          coachesRes.status === "fulfilled" &&
          coachesRes.value &&
          coachesRes.value.ok
        ) {
          const cData = (await coachesRes.value.json()) as PaginatedUsersResponse;
          coachesCount = cData.total;
        }

        const nextStats = {
          activeClients: ownClients.filter((u) => u.active).length,
          inactiveClients: ownClients.filter((u) => !u.active).length,
          coachesCount,
          weekCompleted,
          weekTotal,
          missingNextWeek: nextMissingIds.length,
        };

        if (!cancelled) {
          setSessionTitleById(nextTitlesMap);
          setTodaySessions(nextTodaySessions);
          setMissingNextWeekIds(nextMissingIds);
          setRecentFeedback(nextRecentFeedback);
          setRecentRuns(nextRecentRuns);
          setRunningStats(nextRunningStats);
          setStats(nextStats);

          setCached(cacheKey, {
            clients: ownClients,
            todaySessions: nextTodaySessions,
            sessionTitleById: nextTitlesMap,
            recentFeedback: nextRecentFeedback,
            recentRuns: nextRecentRuns,
            missingNextWeekIds: nextMissingIds,
            runningStats: nextRunningStats,
            todos: nextTodos,
            stats: nextStats,
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadSummary();
    return () => {
      cancelled = true;
    };
  }, [profile, getIdToken, todayIso]);

  async function handleAddTodo(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newTodoText.trim();
    if (!trimmed) return;
    const tempId = `temp_${Date.now()}`;
    const optimistic: CoachTodo = {
      id: tempId,
      text: trimmed,
      date: null,
      completed: false,
      completedAt: null,
      createdAt: new Date().toISOString(),
    };
    setNewTodoText("");
    setTodos((prev) => [optimistic, ...prev]);
    setSavingTodo(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Sin sesión");
      const res = await fetch("/api/coach/todos", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: trimmed }),
      });
      if (!res.ok) throw new Error("Request failed");
      const data = (await res.json()) as { item: CoachTodo };
      setTodos((prev) => prev.map((t) => (t.id === tempId ? data.item : t)));
    } catch {
      setTodos((prev) => prev.filter((t) => t.id !== tempId));
      setNewTodoText(trimmed);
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

  const clientMap = useMemo(() => {
    const m = new Map<string, UserDoc>();
    for (const c of clients) m.set(c.uid, c);
    return m;
  }, [clients]);

  const missingNextWeekClients = useMemo(
    () =>
      missingNextWeekIds
        .map((id) => clientMap.get(id))
        .filter((c): c is UserDoc => Boolean(c)),
    [missingNextWeekIds, clientMap]
  );

  const weekAdherencePct =
    stats.weekTotal > 0
      ? Math.round((stats.weekCompleted / stats.weekTotal) * 100)
      : 0;

  const maxActiveClients = profile?.subscription?.maxActiveClients ?? null;

  return (
    <AppShell allowedRoles={["master", "coach"]} fullWidth>
      <div className="space-y-5">
        {/* Clean Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-border pb-3 lg:pb-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight">
              DASHBOARD
            </h1>
            <p className="text-xs text-muted-foreground capitalize mt-0.5">
              {formatTodayLabel(todayIso)}
            </p>
          </div>

          <div className="hidden lg:flex flex-wrap items-center gap-2">
            <Link
              href="/coach/agenda"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-accent text-brand-accent-fg px-4 text-xs font-bold uppercase tracking-wider whitespace-nowrap"
            >
              <Calendar className="h-3.5 w-3.5" />
              Abrir Agenda
            </Link>
            <Link
              href="/coach/alumnos"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-semibold uppercase tracking-wider hover:border-brand-accent transition-colors whitespace-nowrap"
            >
              <Users className="h-3.5 w-3.5" />
              Alumnos
            </Link>
            <Link
              href="/coach/mensajes"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-semibold uppercase tracking-wider hover:border-brand-accent transition-colors whitespace-nowrap"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Mensajes
            </Link>
            {profile?.role === "master" && (
              <Link
                href="/master/entrenadores"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-semibold uppercase tracking-wider hover:border-brand-accent transition-colors whitespace-nowrap"
              >
                Entrenadores ({stats.coachesCount})
              </Link>
            )}
          </div>
        </div>

        {loading ? (
          <DashboardSkeleton />
        ) : (
          <>
            {/* KPI Strip (Compact 2x2 on mobile, 4-col on desktop) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 items-stretch">
              <Link
                href="/coach/alumnos"
                className="group rounded-2xl border border-border bg-card p-3.5 sm:p-5 hover:border-brand-accent/60 transition-colors flex flex-col justify-between h-full"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold uppercase tracking-wider text-[10px] sm:text-[11px]">
                    Alumnos activos
                  </span>
                  <Users className="h-4 w-4 text-brand-accent shrink-0" />
                </div>
                <div className="mt-1.5 sm:mt-2">
                  <div className="text-2xl sm:text-3xl font-black tabular-metrics">
                    {stats.activeClients}
                    {maxActiveClients ? (
                      <span className="text-sm font-semibold text-muted-foreground">
                        {" "}
                        / {maxActiveClients}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1">
                    {stats.inactiveClients > 0
                      ? `${stats.inactiveClients} inactivo(s)`
                      : "Todos activos"}
                  </div>
                </div>
              </Link>

              <Link
                href="/coach/agenda"
                className="group rounded-2xl border border-border bg-card p-3.5 sm:p-5 hover:border-brand-accent/60 transition-colors flex flex-col justify-between h-full"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold uppercase tracking-wider text-[10px] sm:text-[11px]">
                    Cumplimiento
                  </span>
                  <Activity className="h-4 w-4 text-brand-accent shrink-0" />
                </div>
                <div className="mt-1.5 sm:mt-2">
                  <div className="text-2xl sm:text-3xl font-black tabular-metrics">
                    {weekAdherencePct}%
                  </div>
                  <div className="mt-1.5 sm:mt-2 h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full rounded-full bg-brand-accent transition-all"
                      style={{ width: `${weekAdherencePct}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-1 tabular-metrics">
                    {stats.weekCompleted} / {stats.weekTotal} sesiones
                  </div>
                </div>
              </Link>

              <Link
                href="/coach/agenda"
                className="group rounded-2xl border border-border bg-card p-3.5 sm:p-5 hover:border-brand-accent/60 transition-colors flex flex-col justify-between h-full"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold uppercase tracking-wider text-[10px] sm:text-[11px]">
                    Corridas alumnos
                  </span>
                  <Footprints className="h-4 w-4 text-brand-accent shrink-0" />
                </div>
                <div className="mt-1.5 sm:mt-2">
                  <div className="text-2xl sm:text-3xl font-black tabular-metrics">
                    {runningStats.weekRuns}
                    <span className="text-sm font-semibold text-muted-foreground">
                      {" "}
                      / {runningStats.weekScheduledRuns}
                    </span>
                  </div>
                  <div className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1 tabular-metrics truncate">
                    {runningStats.weekKm.toFixed(1)} km ·{" "}
                    {formatPace(runningStats.avgPaceSecPerKm)}
                  </div>
                </div>
              </Link>

              <Link
                href="/coach/agenda"
                className={`group rounded-2xl border bg-card p-3.5 sm:p-5 transition-colors flex flex-col justify-between h-full ${
                  stats.missingNextWeek > 0
                    ? "border-amber-500/40 hover:border-amber-400"
                    : "border-border hover:border-brand-accent/60"
                }`}
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold uppercase tracking-wider text-[10px] sm:text-[11px]">
                    Sin planificar
                  </span>
                  <Calendar
                    className={`h-4 w-4 shrink-0 ${
                      stats.missingNextWeek > 0
                        ? "text-amber-400"
                        : "text-brand-accent"
                    }`}
                  />
                </div>
                <div className="mt-1.5 sm:mt-2">
                  <div className="text-2xl sm:text-3xl font-black tabular-metrics">
                    {stats.missingNextWeek}
                  </div>
                  <div className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1">
                    {stats.missingNextWeek > 0
                      ? "Faltan próx. sem."
                      : "Todos listos"}
                  </div>
                </div>
              </Link>
            </div>

            {/* Mobile-only Segmented Tabs to avoid overwhelming vertical stack */}
            <div className="lg:hidden grid grid-cols-3 p-1 rounded-2xl bg-secondary border border-border">
              {(
                [
                  { id: "hoy", label: `Hoy (${todaySessions.length})` },
                  { id: "actividad", label: "Actividad" },
                  {
                    id: "pendientes",
                    label: `Pendientes (${todos.filter((t) => !t.completed).length})`,
                  },
                ] as const
              ).map((tab) => {
                const active = mobileTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMobileTab(tab.id)}
                    className="py-2 px-2 rounded-xl text-xs font-bold transition-colors truncate"
                    style={{
                      backgroundColor: active
                        ? "var(--brand-accent)"
                        : "transparent",
                      color: active
                        ? "var(--brand-accent-fg)"
                        : "var(--muted-foreground)",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Row 1: Paired Equal-Height — Sesiones de alumnos hoy (7) | Notificaciones de alumnos (5) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div
                className={`lg:col-span-7 rounded-2xl border border-border bg-card overflow-hidden flex-col h-full ${
                  mobileTab === "hoy" ? "flex" : "hidden lg:flex"
                }`}
              >
                <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Sesiones de alumnos hoy ({todaySessions.length})
                  </span>
                  <Link
                    href="/coach/agenda"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-accent hover:underline"
                  >
                    Ir a agenda
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
                {todaySessions.length === 0 ? (
                  <div className="p-5 text-sm text-muted-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-1">
                    <span>No hay sesiones de alumnos programadas para hoy.</span>
                    <Link
                      href="/coach/agenda"
                      className="inline-flex h-8 items-center justify-center rounded-full border border-border px-3.5 text-xs font-semibold hover:border-brand-accent transition-colors shrink-0"
                    >
                      Planificar en Agenda
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-border flex-1">
                    {todaySessions.map((s) => {
                      const c = clientMap.get(s.clientId);
                      const isDone = s.status === "completed";
                      return (
                        <div
                          key={s.id}
                          className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <ClientAvatar client={c} size="sm" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <Link
                                  href={`/coach/alumnos/${s.clientId}`}
                                  className="text-sm font-bold hover:text-brand-accent transition-colors truncate"
                                >
                                  {c ? `${c.firstName} ${c.lastName}` : "Alumno"}
                                </Link>
                                <span className="rounded-full border border-border bg-secondary/40 px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground shrink-0">
                                  {s.type === "running"
                                    ? "Corrida"
                                    : s.type === "tactical"
                                    ? "Táctica"
                                    : "Entreno"}
                                </span>
                              </div>
                              <div className="text-xs text-muted-foreground truncate mt-0.5">
                                {s.title} ·{" "}
                                <span
                                  className={
                                    isDone
                                      ? "text-brand-accent font-semibold"
                                      : ""
                                  }
                                >
                                  {isDone ? "Completada" : "Pendiente"}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {!isDone && (
                              <Link
                                href={`/coach/sesion-en-vivo/${s.id}`}
                                className="inline-flex h-8 items-center gap-1 rounded-full bg-brand-accent text-brand-accent-fg px-3.5 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap"
                              >
                                <Play className="h-3 w-3 fill-current" />
                                En vivo
                              </Link>
                            )}
                            <Link
                              href={`/coach/alumnos/${s.clientId}`}
                              className="inline-flex h-8 items-center rounded-full border border-border px-3.5 text-xs font-medium hover:bg-secondary whitespace-nowrap"
                            >
                              Ficha
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div
                className={`lg:col-span-5 h-full ${
                  mobileTab === "actividad" ? "block" : "hidden lg:block"
                }`}
              >
                <CoachNotificationsCard />
              </div>
            </div>

            {/* Row 2: Paired Equal-Height — Feedback de alumnos (7) | Pendientes del coach (5) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div
                className={`lg:col-span-7 rounded-2xl border border-border bg-card overflow-hidden flex-col h-full ${
                  mobileTab === "actividad" ? "flex" : "hidden lg:flex"
                }`}
              >
                <div className="px-5 py-3.5 border-b border-border flex items-center justify-between shrink-0">
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Último feedback de alumnos
                  </span>
                  <span className="text-[11px] text-muted-foreground tabular-metrics">
                    {recentFeedback.length} recientes
                  </span>
                </div>
                {recentFeedback.length === 0 ? (
                  <div className="p-5 text-xs text-muted-foreground flex-1">
                    Sin comentarios recientes de alumnos.
                  </div>
                ) : (
                  <div className="divide-y divide-border flex-1">
                    {recentFeedback.map((log) => {
                      const c = clientMap.get(log.clientId);
                      const sessTitle =
                        sessionTitleById[log.sessionId] ||
                        `Sesión del ${log.scheduledDate}`;
                      const mins = Math.round((log.durationSec || 0) / 60);
                      return (
                        <Link
                          key={log.id}
                          href={`/coach/alumnos/${log.clientId}`}
                          className="flex items-start gap-3 px-5 py-3.5 hover:bg-secondary/25 transition-colors"
                        >
                          <ClientAvatar client={c} size="xs" />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-bold text-foreground truncate">
                                {c ? `${c.firstName} ${c.lastName}` : "Alumno"}
                              </span>
                              <span className="text-muted-foreground tabular-metrics shrink-0">
                                {log.scheduledDate}
                              </span>
                            </div>
                            <div className="text-[11px] text-brand-accent font-medium tabular-metrics truncate">
                              {sessTitle}
                              {mins > 0 ? ` · ${mins} min` : ""}
                            </div>
                            <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2 border-l-2 border-border pl-2.5">
                              {log.clientFeedback}
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>

              <div
                className={`lg:col-span-5 rounded-2xl border border-border bg-card flex-col h-full ${
                  mobileTab === "pendientes" ? "flex" : "hidden lg:flex"
                }`}
              >
                <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                      Mis pendientes ({todos.filter((t) => !t.completed).length})
                    </span>
                    <div className="relative group inline-flex items-center">
                      <button
                        type="button"
                        aria-label="Información sobre tareas completadas"
                        className="text-muted-foreground hover:text-foreground transition-colors p-0.5"
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                      </button>
                      <div className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity absolute right-0 bottom-full mb-2 z-30 w-56 rounded-xl border border-border bg-popover px-3 py-2 text-[11px] leading-snug text-popover-foreground shadow-lg">
                        Sincronizados con tu Agenda. Las completadas desaparecen
                        automáticamente en 24h.
                      </div>
                    </div>
                  </div>
                  <Link
                    href="/coach/agenda"
                    className="text-[11px] font-semibold text-brand-accent hover:underline"
                  >
                    Ver en Agenda
                  </Link>
                </div>

                <form
                  onSubmit={handleAddTodo}
                  className="p-3 border-b border-border flex items-center gap-2 shrink-0"
                >
                  <input
                    value={newTodoText}
                    onChange={(e) => setNewTodoText(e.target.value)}
                    placeholder="Nuevo pendiente rápido..."
                    maxLength={240}
                    className="flex-1 min-w-0 rounded-xl border border-input bg-secondary/50 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingTodo || !newTodoText.trim()}
                    className="rounded-xl h-8 px-3 text-xs font-bold uppercase gap-1 shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar
                  </Button>
                </form>

                {todos.length === 0 ? (
                  <div className="p-5 text-xs text-muted-foreground flex-1">
                    Sin pendientes por ahora.
                  </div>
                ) : (
                  <div className="divide-y divide-border flex-1">
                    {todos
                      .slice((todoPage - 1) * 4, todoPage * 4)
                      .map((todo) => (
                        <div
                          key={todo.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-3"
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
                            {todo.date && !todo.completed && (
                              <span className="text-[10px] font-semibold text-amber-400 tabular-metrics">
                                Fecha: {todo.date}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleTodo(todo)}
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
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-destructive transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}

                {todos.length > 4 && (
                  <div className="px-4 py-2 border-t border-border flex items-center justify-between text-xs text-muted-foreground shrink-0">
                    <span>
                      {todoPage} / {Math.ceil(todos.length / 4)}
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

            {/* Row 3: Paired Equal-Height — Últimas corridas de alumnos (7) | Alumnos sin planificar próx. semana (5) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div
                className={`lg:col-span-7 rounded-2xl border border-border bg-card overflow-hidden flex-col h-full ${
                  mobileTab === "actividad" ? "flex" : "hidden lg:flex"
                }`}
              >
                <div className="px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Últimas corridas de alumnos
                  </span>
                  <span className="text-xs font-semibold text-brand-accent tabular-metrics">
                    {runningStats.weekKm.toFixed(1)} km totales esta semana
                  </span>
                </div>
                {recentRuns.length === 0 ? (
                  <div className="p-5 text-xs text-muted-foreground flex-1">
                    Todavía no hay corridas registradas por tus alumnos.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:gap-px bg-border flex-1">
                    {recentRuns.map((run) => {
                      const cId = run.clientId;
                      const c = cId ? clientMap.get(cId) : undefined;
                      return (
                        <Link
                          key={run.id}
                          href={`/coach/alumnos/${cId}`}
                          className="bg-card p-4 flex items-start gap-3 hover:bg-secondary/25 transition-colors"
                        >
                          <ClientAvatar client={c} size="xs" />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-bold truncate">
                                {c ? `${c.firstName} ${c.lastName}` : "Alumno"}
                              </span>
                              <span className="text-[11px] text-muted-foreground tabular-metrics shrink-0">
                                {run.date}
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground truncate">
                              {run.title}
                            </div>
                            <div className="text-xs font-bold text-brand-accent tabular-metrics pt-0.5">
                              {run.distanceKm.toFixed(1)} km ·{" "}
                              {formatPace(run.paceSecPerKm ?? 0)}
                              {run.avgHr ? ` · ${run.avgHr} bpm` : ""}
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>

              <div
                className={`lg:col-span-5 rounded-2xl border bg-card overflow-hidden flex-col h-full ${
                  missingNextWeekClients.length > 0
                    ? "border-amber-500/35"
                    : "border-border"
                } ${mobileTab === "hoy" ? "flex" : "hidden lg:flex"}`}
              >
                <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-2 shrink-0">
                  <span
                    className={`text-xs font-bold uppercase tracking-widest ${
                      missingNextWeekClients.length > 0
                        ? "text-amber-400"
                        : "text-muted-foreground"
                    }`}
                  >
                    Alumnos sin planificar próx. semana (
                    {missingNextWeekClients.length})
                  </span>
                  <Link
                    href="/coach/agenda"
                    className="text-xs font-semibold text-brand-accent hover:underline shrink-0"
                  >
                    Planificar
                  </Link>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  {missingNextWeekClients.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Todos tus alumnos activos ya tienen sesiones planificadas
                      para la próxima semana.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {missingNextWeekClients.map((c) => (
                        <Link
                          key={c.uid}
                          href={`/coach/alumnos/${c.uid}`}
                          className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary/40 pr-3 pl-1 py-1 text-xs font-semibold hover:border-brand-accent transition-colors"
                        >
                          <ClientAvatar client={c} size="xs" />
                          <span>
                            {c.firstName} {c.lastName}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Toca un alumno para abrir su ficha o entra a la Agenda para
                    duplicar su semana en un clic.
                  </p>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
