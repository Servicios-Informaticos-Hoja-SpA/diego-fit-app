"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  AlertCircle,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  Layers,
  ListTodo,
  Play,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
} from "@/components/ui/FormDrawer";
import { AgendaSkeleton } from "@/components/ui/Skeletons";
import { useToast } from "@/components/ui/ToastProvider";
import {
  addDaysIso,
  formatWeekRangeLabel,
  getSantiagoTodayIso,
  getWeekDays,
  getWeekStartMonday,
  shiftWeek,
} from "@/lib/date/santiago";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  getSwrCached,
  invalidateCache,
  loadCoachTemplatesCached,
  setCached,
} from "@/lib/cache/client-cache";
import type {
  ScheduledSessionDoc,
  SessionType,
  TemplateDoc,
} from "@/types/routine";
import type { UserDoc } from "@/types/user";

interface CoachTodoItem {
  id: string;
  text: string;
  date: string | null;
  completed: boolean;
}

function buildMonthCells(year: number, month: number) {
  const first = new Date(Date.UTC(year, month, 1));
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const startDow = (first.getUTCDay() + 6) % 7;
  const cells: Array<{ dateIso: string | null; dayNum: number | null }> = [];
  for (let i = 0; i < startDow; i++) cells.push({ dateIso: null, dayNum: null });
  for (let d = 1; d <= lastDay; d++) {
    const mm = String(month + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    cells.push({ dateIso: `${year}-${mm}-${dd}`, dayNum: d });
  }
  return cells;
}

function formatDayHeading(dateIso: string) {
  const [y, m, d] = dateIso.split("-").map(Number);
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
  const cls = size === "xs" ? "h-6 w-6 text-[10px]" : "h-8 w-8 text-xs";
  return (
    <div
      className={`${cls} rounded-full border border-border bg-secondary overflow-hidden flex items-center justify-center font-bold shrink-0`}
      title={client ? `${client.firstName} ${client.lastName}` : "Alumno"}
    >
      {client?.photoUrl ? (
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

export default function CoachAgendaPage() {
  const { profile, getIdToken } = useAuth();
  const toast = useToast();
  const workspaceRef = useRef<HTMLDivElement | null>(null);

  const [todayIso] = useState(() => getSantiagoTodayIso());
  const currentWeekStart = useMemo(
    () => getWeekStartMonday(todayIso),
    [todayIso]
  );
  const nextWeekStart = useMemo(
    () => shiftWeek(currentWeekStart, 1),
    [currentWeekStart]
  );

  const [viewMode, setViewMode] = useState<"month" | "week">("month");
  const [weekCursor, setWeekCursor] = useState(currentWeekStart);
  const [monthCursor, setMonthCursor] = useState(() => ({
    year: Number(todayIso.slice(0, 4)),
    month: Number(todayIso.slice(5, 7)) - 1,
  }));
  const [selectedDay, setSelectedDay] = useState(todayIso);

  // Day Workspace inline mode: overview (sessions + todos) or assign template
  const [dayTab, setDayTab] = useState<"sessions" | "assign" | "todos">(
    "sessions"
  );

  const [filterClientId, setFilterClientId] = useState("");
  const [filterType, setFilterType] = useState<"all" | SessionType>("all");

  const [clients, setClients] = useState<UserDoc[]>([]);
  const [sessions, setSessions] = useState<ScheduledSessionDoc[]>([]);
  const [templates, setTemplates] = useState<TemplateDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  // Inline Session Editor
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingSessionEdit, setSavingSessionEdit] = useState(false);

  // Inline Template Assigner (tied to selectedDay, no modal)
  const [assignTemplateId, setAssignTemplateId] = useState("");
  const [assignClientIds, setAssignClientIds] = useState<string[]>([]);
  const [assignBusy, setAssignBusy] = useState(false);

  // Todos / Pendientes (with optional date)
  const [todos, setTodos] = useState<CoachTodoItem[]>([]);
  const [newTodoText, setNewTodoText] = useState("");
  const [newTodoForDay, setNewTodoForDay] = useState(true);
  const [savingTodo, setSavingTodo] = useState(false);
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  const [editingTodoText, setEditingTodoText] = useState("");
  const [editingTodoDate, setEditingTodoDate] = useState<string>("");

  const triggerReload = useCallback(() => {
    if (profile) invalidateCache(`coach_agenda:${profile.uid}`);
    setReloadTick((n) => n + 1);
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    const cacheKey = `coach_agenda:${profile.uid}`;

    const cached = getSwrCached<{
      clients: UserDoc[];
      sessions: ScheduledSessionDoc[];
      templates: TemplateDoc[];
      todos: CoachTodoItem[];
    }>(cacheKey, 45_000);

    async function load() {
      if (cached && reloadTick === 0) {
        await Promise.resolve();
        if (!cancelled) {
          setClients(cached.data.clients);
          setSessions(cached.data.sessions);
          setTemplates(cached.data.templates);
          setAssignTemplateId(
            (prev) => prev || cached.data.templates[0]?.id || ""
          );
          setTodos(cached.data.todos);
          setLoading(false);
        }
      }
      try {
        const db = getFirebaseDb();
        const [clientsSnap, sessSnap, loadedTemplates, todoRes] =
          await Promise.all([
            getDocs(
              query(
                collection(db, "users"),
                where("coachId", "==", profile!.uid)
              )
            ),
            getDocs(
              query(
                collection(db, "scheduledSessions"),
                where("coachId", "==", profile!.uid)
              )
            ),
            loadCoachTemplatesCached(profile!.uid),
            getIdToken().then((token) =>
              token
                ? fetch("/api/coach/todos", {
                    headers: { Authorization: `Bearer ${token}` },
                  })
                : null
            ),
          ]);
        if (!cancelled) {
          const nextClients = clientsSnap.docs
            .map((d) => ({ ...(d.data() as UserDoc), uid: d.id }))
            .filter((u) => u.role === "client" && u.active !== false)
            .sort((a, b) =>
              `${a.firstName} ${a.lastName}`.localeCompare(
                `${b.firstName} ${b.lastName}`,
                "es"
              )
            );
          const nextSessions = sessSnap.docs.map(
            (d) => ({ ...(d.data() as ScheduledSessionDoc), id: d.id })
          );
          const nextTemplates = loadedTemplates.filter(
            (t) => t.kind === "routine" || t.kind === "week"
          );

          let nextTodos = cached?.data.todos ?? [];
          if (todoRes && todoRes.ok) {
            const todoData = (await todoRes.json()) as {
              items?: CoachTodoItem[];
            };
            nextTodos = todoData.items ?? [];
          }

          setClients(nextClients);
          setSessions(nextSessions);
          setTemplates(nextTemplates);
          setAssignTemplateId((prev) => prev || nextTemplates[0]?.id || "");
          setTodos(nextTodos);

          setCached(cacheKey, {
            clients: nextClients,
            sessions: nextSessions,
            templates: nextTemplates,
            todos: nextTodos,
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

  const clientMap = useMemo(() => {
    const m = new Map<string, UserDoc>();
    if (profile) m.set(profile.uid, profile);
    for (const c of clients) m.set(c.uid, c);
    return m;
  }, [clients, profile]);

  const missingThisWeek = useMemo(() => {
    const planned = new Set(
      sessions
        .filter((s) => s.weekStartDate === currentWeekStart)
        .map((s) => s.clientId)
    );
    return clients.filter((c) => !planned.has(c.uid));
  }, [clients, sessions, currentWeekStart]);

  const missingNextWeek = useMemo(() => {
    const planned = new Set(
      sessions
        .filter((s) => s.weekStartDate === nextWeekStart)
        .map((s) => s.clientId)
    );
    return clients.filter((c) => !planned.has(c.uid));
  }, [clients, sessions, nextWeekStart]);

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      if (filterClientId && s.clientId !== filterClientId) return false;
      if (filterType !== "all" && s.type !== filterType) return false;
      return true;
    });
  }, [sessions, filterClientId, filterType]);

  const weekDays = useMemo(
    () => getWeekDays(weekCursor, todayIso),
    [weekCursor, todayIso]
  );

  const monthCells = useMemo(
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

  const sessionsByDate = useMemo(() => {
    const m = new Map<string, ScheduledSessionDoc[]>();
    for (const s of filteredSessions) {
      const list = m.get(s.date) ?? [];
      list.push(s);
      m.set(s.date, list);
    }
    return m;
  }, [filteredSessions]);

  const todosByDate = useMemo(() => {
    const m = new Map<string, CoachTodoItem[]>();
    for (const t of todos) {
      if (!t.date) continue;
      const list = m.get(t.date) ?? [];
      list.push(t);
      m.set(t.date, list);
    }
    return m;
  }, [todos]);

  const selectedDaySessions = useMemo(
    () =>
      (sessionsByDate.get(selectedDay) ?? []).filter((s) => s.type !== "rest"),
    [sessionsByDate, selectedDay]
  );
  const selectedDayTodos = useMemo(
    () => todosByDate.get(selectedDay) ?? [],
    [todosByDate, selectedDay]
  );
  const generalTodos = useMemo(
    () => todos.filter((t) => !t.date),
    [todos]
  );

  function selectDayInline(
    dateIso: string,
    targetTab?: "sessions" | "assign" | "todos",
    preselectClientIds?: string[]
  ) {
    setSelectedDay(dateIso);
    if (targetTab) setDayTab(targetTab);
    if (preselectClientIds) setAssignClientIds(preselectClientIds);
    setEditingSessionId(null);
    requestAnimationFrame(() => {
      workspaceRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  }

  function startEditSession(sess: ScheduledSessionDoc) {
    setEditingSessionId(sess.id);
    setEditTitle(sess.title);
    setEditDate(sess.date);
    setEditNotes(sess.coachNotes ?? "");
  }

  async function saveSessionEdit(sessId: string) {
    if (!editTitle.trim() || !editDate) return;
    setSavingSessionEdit(true);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "scheduledSessions", sessId), {
        title: editTitle.trim(),
        date: editDate,
        weekStartDate: getWeekStartMonday(editDate),
        coachNotes: editNotes.trim(),
        updatedAt: new Date().toISOString(),
      });
      toast.success("Sesión actualizada.");
      setEditingSessionId(null);
      triggerReload();
    } catch {
      toast.error("No se pudo actualizar la sesión.");
    } finally {
      setSavingSessionEdit(false);
    }
  }

  async function deleteSession(sessId: string) {
    try {
      await deleteDoc(doc(getFirebaseDb(), "scheduledSessions", sessId));
      toast.success("Sesión eliminada.");
      triggerReload();
    } catch {
      toast.error("No se pudo eliminar la sesión.");
    }
  }

  async function handleQuickAssign() {
    if (!profile || !assignTemplateId || assignClientIds.length === 0) return;
    const tpl = templates.find((t) => t.id === assignTemplateId);
    if (!tpl) return;

    setAssignBusy(true);
    try {
      const db = getFirebaseDb();
      const nowIso = new Date().toISOString();
      const batch = writeBatch(db);

      const writeOne = (
        cId: string,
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
              clientId: cId,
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

      for (const cId of assignClientIds) {
        if (tpl.kind === "week") {
          const monday = getWeekStartMonday(selectedDay);
          const items =
            (tpl.payload as { sessions?: Array<Record<string, unknown>> })
              ?.sessions ?? [];
          items.forEach((it, idx) =>
            writeOne(cId, it, addDaysIso(monday, Number(it.dayOffset ?? 0)), idx)
          );
        } else {
          writeOne(cId, tpl.payload as Record<string, unknown>, selectedDay, 0);
        }
      }

      await batch.commit();
      toast.success(
        `Plantilla "${tpl.name}" asignada a ${assignClientIds.length} alumno(s).`
      );
      setAssignClientIds([]);
      setDayTab("sessions");
      triggerReload();
    } catch {
      toast.error("No se pudo asignar la plantilla.");
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleCopyWeekForClient(cId: string) {
    if (!profile) return;
    const currentSess = sessions.filter(
      (s) => s.clientId === cId && s.weekStartDate === currentWeekStart
    );
    if (currentSess.length === 0) {
      toast.info("Ese alumno tampoco tiene sesiones en la semana actual.");
      return;
    }
    const db = getFirebaseDb();
    const batch = writeBatch(db);
    const nowIso = new Date().toISOString();
    for (const s of currentSess) {
      const ref = doc(collection(db, "scheduledSessions"));
      batch.set(ref, {
        ...JSON.parse(JSON.stringify(s)),
        id: ref.id,
        date: addDaysIso(s.date, 7),
        weekStartDate: nextWeekStart,
        status: "scheduled",
        activeLock: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    await batch.commit();
    const c = clientMap.get(cId);
    toast.success(
      `Semana copiada a la próxima para ${c?.firstName || "alumno"}.`
    );
    triggerReload();
  }

  async function handleAddTodo(e: React.FormEvent) {
    e.preventDefault();
    const text = newTodoText.trim();
    if (!text) return;
    const targetDate = newTodoForDay ? selectedDay : null;
    const tempId = `temp_${Date.now()}`;
    const optimisticItem: CoachTodoItem = {
      id: tempId,
      text,
      date: targetDate,
      completed: false,
    };

    setNewTodoText("");
    setTodos((prev) => [optimisticItem, ...prev]);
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
        body: JSON.stringify({ text, date: targetDate }),
      });
      if (!res.ok) throw new Error("Request failed");
      const data = (await res.json()) as { item?: CoachTodoItem };
      if (data.item) {
        setTodos((prev) => prev.map((t) => (t.id === tempId ? data.item! : t)));
      }
    } catch {
      setTodos((prev) => prev.filter((t) => t.id !== tempId));
      setNewTodoText(text);
      toast.error("No se pudo guardar el pendiente.");
    } finally {
      setSavingTodo(false);
    }
  }

  async function handleToggleTodo(todo: CoachTodoItem) {
    const previous = todos;
    const nextCompleted = !todo.completed;
    setTodos((prev) =>
      prev.map((t) =>
        t.id === todo.id ? { ...t, completed: nextCompleted } : t
      )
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
      toast.error("No se pudo actualizar el pendiente. Se revirtió el cambio.");
    }
  }

  async function handleSaveTodoEdit(id: string) {
    const nextText = editingTodoText.trim();
    if (!nextText) return;
    const nextDate = editingTodoDate || null;
    const previous = todos;
    setTodos((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, text: nextText, date: nextDate } : t
      )
    );
    setEditingTodoId(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Sin sesión");
      const res = await fetch("/api/coach/todos", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id, text: nextText, date: nextDate }),
      });
      if (!res.ok) throw new Error("Request failed");
    } catch {
      setTodos(previous);
      toast.error("No se pudo editar el pendiente. Se revirtió el cambio.");
    }
  }

  async function handleDeleteTodo(id: string) {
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
      toast.error("No se pudo eliminar el pendiente. Se revirtió el cambio.");
    }
  }

  return (
    <AppShell allowedRoles={["master", "coach"]} fullWidth>
      <div className="space-y-4">
        {/* Header + View Switch + Filters (Compact 2-row mobile bar) */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3 border-b border-border pb-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
              AGENDA
              <span className="hidden sm:inline"> DEL ENTRENADOR</span>
            </h1>

            <div className="lg:hidden inline-flex rounded-full border border-border bg-card p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode("month")}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                  viewMode === "month"
                    ? "bg-brand-accent text-black"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Mes
              </button>
              <button
                type="button"
                onClick={() => setViewMode("week")}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                  viewMode === "week"
                    ? "bg-brand-accent text-black"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Semana
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:flex lg:flex-wrap items-center gap-2">
            <select
              value={filterClientId}
              onChange={(e) => setFilterClientId(e.target.value)}
              className="w-full lg:w-auto rounded-xl lg:rounded-full border border-input bg-card px-2.5 lg:px-3.5 py-1.5 text-xs font-medium h-9 min-w-0"
            >
              <option value="">Todos ({clients.length} + yo)</option>
              {profile && (
                <option value={profile.uid}>Yo (Mi entreno)</option>
              )}
              {clients.map((c) => (
                <option key={c.uid} value={c.uid}>
                  {c.firstName} {c.lastName}
                </option>
              ))}
            </select>

            <select
              value={filterType}
              onChange={(e) =>
                setFilterType(e.target.value as "all" | SessionType)
              }
              className="w-full lg:w-auto rounded-xl lg:rounded-full border border-input bg-card px-2.5 lg:px-3.5 py-1.5 text-xs font-medium h-9 min-w-0"
            >
              <option value="all">Todos los tipos</option>
              <option value="training">Entrenamiento</option>
              <option value="running">Corrida</option>
              <option value="tactical">Táctica</option>
            </select>

            <div className="hidden lg:inline-flex rounded-full border border-border bg-card p-1">
              <button
                type="button"
                onClick={() => setViewMode("month")}
                className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                  viewMode === "month"
                    ? "bg-brand-accent text-black"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Mes
              </button>
              <button
                type="button"
                onClick={() => setViewMode("week")}
                className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                  viewMode === "week"
                    ? "bg-brand-accent text-black"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Semana
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <AgendaSkeleton />
        ) : (
          <>
        {/* Missing Planning Strip */}
        {(missingThisWeek.length > 0 || missingNextWeek.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {missingThisWeek.length > 0 && (
                <div className="rounded-2xl border border-border bg-card p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-destructive">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Sin asignar esta semana ({missingThisWeek.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        selectDayInline(
                          selectedDay,
                          "assign",
                          missingThisWeek.map((c) => c.uid)
                        )
                      }
                      className="text-[11px] font-bold text-brand-accent hover:underline"
                    >
                      Planificar abajo
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {missingThisWeek.map((c) => (
                      <button
                        key={c.uid}
                        type="button"
                        onClick={() =>
                          selectDayInline(selectedDay, "assign", [c.uid])
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/40 pr-2.5 pl-1 py-0.5 text-xs font-semibold hover:border-brand-accent transition-colors"
                      >
                        <ClientAvatar client={c} size="xs" />
                        <span>
                          {c.firstName} {c.lastName}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {missingNextWeek.length > 0 && (
                <div className="rounded-2xl border border-border bg-card p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-brand-accent">
                      <CalendarDays className="h-3.5 w-3.5" />
                      Falta próxima semana ({missingNextWeek.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        selectDayInline(
                          nextWeekStart,
                          "assign",
                          missingNextWeek.map((c) => c.uid)
                        )
                      }
                      className="text-[11px] font-bold text-brand-accent hover:underline"
                    >
                      Planificar abajo
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {missingNextWeek.map((c) => (
                      <div
                        key={c.uid}
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/40 pr-1.5 pl-1 py-0.5 text-xs font-semibold"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            selectDayInline(nextWeekStart, "assign", [c.uid])
                          }
                          className="inline-flex items-center gap-1.5 hover:underline"
                        >
                          <ClientAvatar client={c} size="xs" />
                          <span>
                            {c.firstName} {c.lastName}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyWeekForClient(c.uid)}
                          title="Duplicar semana actual a la próxima"
                          className="p-1 rounded-full text-muted-foreground hover:text-brand-accent"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

        {/* CALENDAR + INTEGRATED DAY WORKSPACE (Side-by-side on desktop -> No page scroll) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 min-w-0 w-full">
            {viewMode === "month" ? (
              <div className="rounded-2xl border border-border bg-card p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setMonthCursor((p) => {
                        const dt = new Date(Date.UTC(p.year, p.month - 1, 1));
                        return {
                          year: dt.getUTCFullYear(),
                          month: dt.getUTCMonth(),
                        };
                      })
                    }
                    className="h-8 px-2.5"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-extrabold uppercase tracking-wider">
                      {monthLabel}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setMonthCursor({
                          year: Number(todayIso.slice(0, 4)),
                          month: Number(todayIso.slice(5, 7)) - 1,
                        });
                        selectDayInline(todayIso);
                      }}
                      className="h-7 px-2.5 text-xs"
                    >
                      Hoy
                    </Button>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setMonthCursor((p) => {
                        const dt = new Date(Date.UTC(p.year, p.month + 1, 1));
                        return {
                          year: dt.getUTCFullYear(),
                          month: dt.getUTCMonth(),
                        };
                      })
                    }
                    className="h-8 px-2.5"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase text-muted-foreground">
                  {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => (
                    <div key={d} className="py-0.5">
                      {d}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-2">
                  {monthCells.map((cell, idx) => {
                    if (!cell.dateIso) {
                      return (
                        <div
                          key={`empty_${idx}`}
                          className="h-16 sm:h-20 lg:h-[88px]"
                        />
                      );
                    }
                    const list = (sessionsByDate.get(cell.dateIso) ?? []).filter(
                      (s) => s.type !== "rest"
                    );
                    const dayTodos = (todosByDate.get(cell.dateIso) ?? []).filter(
                      (t) => !t.completed
                    );
                    const isSel = selectedDay === cell.dateIso;
                    const isToday = todayIso === cell.dateIso;
                    const uniqueClients = Array.from(
                      new Set(list.map((s) => s.clientId))
                    );
                    return (
                      <button
                        key={cell.dateIso}
                        type="button"
                        onClick={() => selectDayInline(cell.dateIso!)}
                        className={`h-16 sm:h-20 lg:h-[88px] rounded-xl border p-2 flex flex-col justify-between text-left transition-all ${
                          isSel
                            ? "border-brand-accent bg-brand-accent/10 ring-1 ring-brand-accent"
                            : isToday
                            ? "border-foreground/50 bg-secondary/20"
                            : "border-border hover:border-foreground/30 hover:bg-secondary/15"
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span
                            className={`text-xs sm:text-sm font-bold tabular-metrics ${
                              isToday ? "text-brand-accent" : ""
                            }`}
                          >
                            {cell.dayNum}
                          </span>
                          {dayTodos.length > 0 && (
                            <span
                              title={`${dayTodos.length} pendiente(s)`}
                              className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 text-amber-400 px-1.5 py-0.5 text-[10px] font-bold leading-none"
                            >
                              {dayTodos.length}
                            </span>
                          )}
                        </div>

                        {uniqueClients.length > 0 ? (
                          <div className="flex items-center justify-between gap-1 w-full">
                            <div className="flex items-center -space-x-1.5 overflow-hidden">
                              {uniqueClients.slice(0, 3).map((cid) => (
                                <ClientAvatar
                                  key={cid}
                                  client={clientMap.get(cid)}
                                  size="xs"
                                />
                              ))}
                              {uniqueClients.length > 3 && (
                                <span className="pl-2 text-[10px] font-bold text-muted-foreground">
                                  +{uniqueClients.length - 3}
                                </span>
                              )}
                            </div>
                            <span className="hidden sm:inline text-[11px] font-semibold text-muted-foreground tabular-metrics">
                              {list.length}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground/50 leading-none">
                            {dayTodos.length > 0 ? "Nota" : ""}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* COMPACT WEEK VIEW */
              <div className="rounded-2xl border border-border bg-card p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold uppercase tracking-wider">
                    Semana · {formatWeekRangeLabel(weekCursor)}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setWeekCursor((w) => shiftWeek(w, -1))}
                      className="h-8 px-2.5 text-xs"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setWeekCursor(currentWeekStart);
                        selectDayInline(todayIso);
                      }}
                      className="h-8 px-3 text-xs"
                    >
                      Hoy
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setWeekCursor((w) => shiftWeek(w, 1))}
                      className="h-8 px-2.5 text-xs"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {weekDays.map((day) => {
                    const dayList = (sessionsByDate.get(day.dateIso) ?? []).filter(
                      (s) => s.type !== "rest"
                    );
                    const dayTodos = (todosByDate.get(day.dateIso) ?? []).filter(
                      (t) => !t.completed
                    );
                    const isSel = selectedDay === day.dateIso;
                    const uniqueClients = Array.from(
                      new Set(dayList.map((s) => s.clientId))
                    );
                    return (
                      <button
                        key={day.dateIso}
                        type="button"
                        onClick={() => selectDayInline(day.dateIso)}
                        className={`rounded-xl border bg-secondary/15 p-3 text-left transition-all flex items-center justify-between gap-3 ${
                          isSel
                            ? "border-brand-accent bg-brand-accent/10 ring-1 ring-brand-accent"
                            : day.isToday
                            ? "border-foreground/50"
                            : "border-border hover:border-foreground/30"
                        }`}
                      >
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                            {day.label}
                          </div>
                          <div className="text-base font-black tabular-metrics">
                            {day.dayNumber}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {dayTodos.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 text-amber-400 px-1.5 py-0.5 text-[10px] font-bold">
                              <ListTodo className="h-2.5 w-2.5" />
                              {dayTodos.length}
                            </span>
                          )}
                          {uniqueClients.length > 0 ? (
                            <div className="flex items-center -space-x-1.5">
                              {uniqueClients.slice(0, 3).map((cid) => (
                                <ClientAvatar
                                  key={cid}
                                  client={clientMap.get(cid)}
                                  size="xs"
                                />
                              ))}
                              {uniqueClients.length > 3 && (
                                <span className="pl-2 text-[10px] font-bold text-muted-foreground">
                                  +{uniqueClients.length - 3}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              Libre
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: INTEGRATED INTERACTIVE DAY WORKSPACE (No Modals, No Page Scroll) */}
          <div
            ref={workspaceRef}
            className="lg:col-span-5 min-w-0 w-full rounded-2xl border border-brand-accent/40 bg-card overflow-hidden lg:h-[580px] flex flex-col"
          >
          <div className="px-4 py-3 border-b border-border space-y-2.5 bg-secondary/15 shrink-0">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-brand-accent">
                {selectedDay}
              </div>
              <h2 className="font-display text-lg font-extrabold uppercase capitalize leading-tight">
                {formatDayHeading(selectedDay)}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDayTab("sessions")}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-colors ${
                  dayTab === "sessions"
                    ? "bg-brand-accent text-black"
                    : "border border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                Sesiones ({selectedDaySessions.length})
              </button>
              <button
                type="button"
                onClick={() => setDayTab("assign")}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition-colors ${
                  dayTab === "assign"
                    ? "bg-brand-accent text-black"
                    : "border border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                <Layers className="h-3 w-3" />
                Planificar aquí
              </button>
              <button
                type="button"
                onClick={() => setDayTab("todos")}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition-colors ${
                  dayTab === "todos"
                    ? "bg-brand-accent text-black"
                    : "border border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                <ListTodo className="h-3 w-3" />
                Pendientes (
                {selectedDayTodos.filter((t) => !t.completed).length})
              </button>
            </div>
          </div>

          {/* TAB 1: SESSIONS OF SELECTED DAY (Review / Edit / Move / Live) */}
          {dayTab === "sessions" && (
            <div className="p-4 space-y-3 overflow-y-auto flex-1">
              {selectedDaySessions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-5 text-center space-y-3">
                  <p className="text-xs text-muted-foreground">
                    No hay sesiones asignadas para este día.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => setDayTab("assign")}
                      className="rounded-full text-xs font-bold uppercase gap-1.5 h-8"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Planificar aquí
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setDayTab("todos")}
                      className="rounded-full text-xs font-bold uppercase gap-1.5 h-8"
                    >
                      <ListTodo className="h-3.5 w-3.5" />
                      Pendiente
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {selectedDaySessions.map((sess) => {
                    const isSelf = Boolean(profile && sess.clientId === profile.uid);
                    const c = clientMap.get(sess.clientId);
                    const isDone = sess.status === "completed";
                    const isEditing = editingSessionId === sess.id;
                    return (
                      <div
                        key={sess.id}
                        className="rounded-xl border border-border bg-secondary/20 p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <ClientAvatar client={c} size="sm" />
                            <div className="min-w-0">
                              <Link
                                href={
                                  isSelf
                                    ? "/coach/mi-entreno"
                                    : `/coach/alumnos/${sess.clientId}`
                                }
                                className="text-sm font-bold hover:underline flex items-center gap-1 truncate"
                              >
                                {isSelf
                                  ? "Yo (Mi entreno)"
                                  : c
                                  ? `${c.firstName} ${c.lastName}`
                                  : "Alumno"}
                                <ExternalLink className="h-3 w-3 text-muted-foreground shrink-0" />
                              </Link>
                              <div className="text-xs text-muted-foreground truncate">
                                {sess.type === "running"
                                  ? "Corrida"
                                  : sess.type === "tactical"
                                  ? "Táctica"
                                  : "Entrenamiento"}{" "}
                                ·{" "}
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

                          <div className="flex items-center gap-1 shrink-0">
                            {!isDone && (
                              <Link
                                href={
                                  isSelf
                                    ? `/entrenar/${sess.id}`
                                    : `/coach/sesion-en-vivo/${sess.id}`
                                }
                                className="inline-flex items-center gap-1 rounded-full bg-brand-accent text-black px-2.5 py-1 text-[10px] font-bold uppercase"
                              >
                                <Play className="h-2.5 w-2.5 fill-current" />
                                {isSelf ? "Entrenar" : "En vivo"}
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                isEditing
                                  ? setEditingSessionId(null)
                                  : startEditSession(sess)
                              }
                              title="Editar sesión"
                              className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
                            >
                              {isEditing ? (
                                <X className="h-3.5 w-3.5" />
                              ) : (
                                <Edit3 className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteSession(sess.id)}
                              title="Eliminar sesión"
                              className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {!isEditing ? (
                          <div className="space-y-1">
                            <div className="text-sm font-semibold">
                              {sess.title}
                            </div>
                            {sess.coachNotes && (
                              <p className="text-xs text-muted-foreground">
                                {sess.coachNotes}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-2.5 pt-2 border-t border-border">
                            <div>
                              <label className={FIELD_LABEL_CLASS}>
                                Título
                              </label>
                              <input
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                className={FIELD_INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className={FIELD_LABEL_CLASS}>
                                Mover a fecha
                              </label>
                              <input
                                type="date"
                                value={editDate}
                                onChange={(e) => setEditDate(e.target.value)}
                                className={FIELD_INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className={FIELD_LABEL_CLASS}>
                                Notas para el alumno
                              </label>
                              <textarea
                                rows={2}
                                value={editNotes}
                                onChange={(e) => setEditNotes(e.target.value)}
                                className={FIELD_INPUT_CLASS}
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setEditingSessionId(null)}
                                className="h-8 text-xs"
                              >
                                Cancelar
                              </Button>
                              <Button
                                size="sm"
                                disabled={savingSessionEdit}
                                onClick={() => saveSessionEdit(sess.id)}
                                className="h-8 text-xs font-bold"
                              >
                                {savingSessionEdit ? "Guardando..." : "Guardar"}
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: INLINE ASSIGN TEMPLATE ON THIS DAY */}
          {dayTab === "assign" && (
            <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
              {templates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-5 text-center space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Todavía no tienes plantillas de rutina o semana creadas.
                  </p>
                  <Link
                    href="/coach/plantillas"
                    className="inline-block text-xs font-bold text-brand-accent hover:underline"
                  >
                    Ir a Plantillas →
                  </Link>
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div className="space-y-2">
                    <label className={FIELD_LABEL_CLASS}>
                      1. Elige plantilla (Rutina o Semana)
                    </label>
                    <select
                      value={assignTemplateId}
                      onChange={(e) => setAssignTemplateId(e.target.value)}
                      className={FIELD_INPUT_CLASS}
                    >
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          [{t.kind === "week" ? "Semana" : "Rutina"}] {t.name}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-muted-foreground">
                      <strong>Semana</strong> programa toda la semana del{" "}
                      <strong>{selectedDay}</strong>; <strong>Rutina</strong>{" "}
                      asigna solo en ese día.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className={FIELD_LABEL_CLASS}>
                        2. Elige alumno(s) ({assignClientIds.length})
                      </label>
                      <div className="flex items-center gap-2 text-xs">
                        {missingThisWeek.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setAssignClientIds(
                                missingThisWeek.map((c) => c.uid)
                              )
                            }
                            className="font-semibold text-brand-accent hover:underline"
                          >
                            Sin asignar ({missingThisWeek.length})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setAssignClientIds(
                              assignClientIds.length === clients.length
                                ? []
                                : clients.map((c) => c.uid)
                            )
                          }
                          className="font-semibold text-muted-foreground hover:text-foreground"
                        >
                          {assignClientIds.length === clients.length
                            ? "Quitar todos"
                            : "Todos"}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {profile && (() => {
                        const selfSelected = assignClientIds.includes(profile.uid);
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setAssignClientIds((prev) =>
                                selfSelected
                                  ? prev.filter((id) => id !== profile.uid)
                                  : [...prev, profile.uid]
                              )
                            }
                            className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                              selfSelected
                                ? "border-brand-accent bg-brand-accent/15 text-foreground"
                                : "border-border bg-secondary/30 text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <ClientAvatar client={profile} size="xs" />
                            <span>Yo (Mi entreno)</span>
                            {selfSelected && (
                              <Check className="h-3 w-3 text-brand-accent" />
                            )}
                          </button>
                        );
                      })()}
                      {clients.map((c) => {
                        const selected = assignClientIds.includes(c.uid);
                        return (
                          <button
                            key={c.uid}
                            type="button"
                            onClick={() =>
                              setAssignClientIds((prev) =>
                                selected
                                  ? prev.filter((id) => id !== c.uid)
                                  : [...prev, c.uid]
                              )
                            }
                            className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                              selected
                                ? "border-brand-accent bg-brand-accent/15 text-foreground"
                                : "border-border bg-secondary/30 text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <ClientAvatar client={c} size="xs" />
                            <span>
                              {c.firstName} {c.lastName}
                            </span>
                            {selected && (
                              <Check className="h-3 w-3 text-brand-accent" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-2 flex justify-end">
                      <Button
                        type="button"
                        disabled={
                          assignBusy ||
                          !assignTemplateId ||
                          assignClientIds.length === 0
                        }
                        onClick={handleQuickAssign}
                        className="rounded-full px-5 h-9 text-xs font-bold uppercase tracking-wider"
                      >
                        {assignBusy
                          ? "Asignando..."
                          : `Asignar en ${selectedDay} (${assignClientIds.length})`}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PENDIENTES DEL DÍA + GENERALES */}
          {dayTab === "todos" && (
            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              <form
                onSubmit={handleAddTodo}
                className="space-y-2"
              >
                <div className="flex items-center gap-2">
                  <input
                    value={newTodoText}
                    onChange={(e) => setNewTodoText(e.target.value)}
                    placeholder={`Agregar pendiente ${
                      newTodoForDay ? `(${selectedDay})` : "general"
                    }...`}
                    className="flex-1 min-w-0 rounded-xl border border-input bg-secondary/40 px-3 py-1.5 text-xs"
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
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newTodoForDay}
                    onChange={(e) => setNewTodoForDay(e.target.checked)}
                  />
                  Vincular a esta fecha ({selectedDay})
                </label>
              </form>

              <div className="space-y-3">
                {/* Day Todos */}
                <div className="rounded-xl border border-border bg-secondary/15 p-4 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-widest text-brand-accent">
                    Pendientes del {selectedDay} ({selectedDayTodos.length})
                  </div>
                  {selectedDayTodos.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Sin pendientes asignados a este día.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {selectedDayTodos.map((t) => (
                        <TodoRow
                          key={t.id}
                          todo={t}
                          isEditing={editingTodoId === t.id}
                          editText={editingTodoText}
                          editDate={editingTodoDate}
                          onStartEdit={() => {
                            setEditingTodoId(t.id);
                            setEditingTodoText(t.text);
                            setEditingTodoDate(t.date ?? "");
                          }}
                          onCancelEdit={() => setEditingTodoId(null)}
                          onChangeText={setEditingTodoText}
                          onChangeDate={setEditingTodoDate}
                          onSaveEdit={() => handleSaveTodoEdit(t.id)}
                          onToggle={() => handleToggleTodo(t)}
                          onDelete={() => handleDeleteTodo(t.id)}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* General Todos */}
                <div className="rounded-xl border border-border bg-secondary/15 p-4 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Pendientes generales sin fecha ({generalTodos.length})
                  </div>
                  {generalTodos.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Sin pendientes generales.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {generalTodos.map((t) => (
                        <TodoRow
                          key={t.id}
                          todo={t}
                          isEditing={editingTodoId === t.id}
                          editText={editingTodoText}
                          editDate={editingTodoDate}
                          onStartEdit={() => {
                            setEditingTodoId(t.id);
                            setEditingTodoText(t.text);
                            setEditingTodoDate(t.date ?? "");
                          }}
                          onCancelEdit={() => setEditingTodoId(null)}
                          onChangeText={setEditingTodoText}
                          onChangeDate={setEditingTodoDate}
                          onSaveEdit={() => handleSaveTodoEdit(t.id)}
                          onToggle={() => handleToggleTodo(t)}
                          onDelete={() => handleDeleteTodo(t.id)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
          </div>
        </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

function TodoRow({
  todo,
  isEditing,
  editText,
  editDate,
  onStartEdit,
  onCancelEdit,
  onChangeText,
  onChangeDate,
  onSaveEdit,
  onToggle,
  onDelete,
}: {
  todo: CoachTodoItem;
  isEditing: boolean;
  editText: string;
  editDate: string;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onChangeText: (v: string) => void;
  onChangeDate: (v: string) => void;
  onSaveEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  if (isEditing) {
    return (
      <div className="rounded-lg border border-border bg-card p-2.5 space-y-2">
        <input
          value={editText}
          onChange={(e) => onChangeText(e.target.value)}
          className="w-full rounded-lg border border-input bg-secondary/40 px-2.5 py-1.5 text-xs"
        />
        <div className="flex items-center justify-between gap-2">
          <input
            type="date"
            value={editDate}
            onChange={(e) => onChangeDate(e.target.value)}
            className="rounded-lg border border-input bg-secondary/40 px-2 py-1 text-xs"
          />
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onCancelEdit}
              className="h-7 px-2 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={onSaveEdit}
              className="h-7 px-2.5 text-xs font-bold"
            >
              Guardar
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onToggle}
        className="flex items-center gap-2.5 text-left min-w-0 flex-1"
      >
        <span
          className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
            todo.completed
              ? "bg-brand-accent border-brand-accent text-black"
              : "border-border"
          }`}
        >
          {todo.completed && <Check className="h-3 w-3" />}
        </span>
        <span
          className={`text-xs truncate ${
            todo.completed
              ? "line-through text-muted-foreground"
              : "text-foreground"
          }`}
        >
          {todo.text}
        </span>
      </button>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onStartEdit}
          title="Editar pendiente"
          className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
        >
          <Edit3 className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          title="Eliminar pendiente"
          className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
