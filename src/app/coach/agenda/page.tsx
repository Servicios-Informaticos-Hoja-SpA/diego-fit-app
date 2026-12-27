"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDocs,
  query,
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
  Layers,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
} from "@/components/ui/FormDrawer";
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
import type {
  ScheduledSessionDoc,
  SessionType,
  TemplateDoc,
} from "@/types/routine";
import type { UserDoc } from "@/types/user";

interface CoachTodoItem {
  id: string;
  text: string;
  completed?: boolean;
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
  const [todayIso] = useState(() => getSantiagoTodayIso());
  const currentWeekStart = useMemo(
    () => getWeekStartMonday(todayIso),
    [todayIso]
  );
  const nextWeekStart = useMemo(
    () => shiftWeek(currentWeekStart, 1),
    [currentWeekStart]
  );

  const [viewMode, setViewMode] = useState<"week" | "month">("week");
  const [weekCursor, setWeekCursor] = useState(currentWeekStart);
  const [monthCursor, setMonthCursor] = useState(() => ({
    year: Number(todayIso.slice(0, 4)),
    month: Number(todayIso.slice(5, 7)) - 1,
  }));
  const [selectedDay, setSelectedDay] = useState(todayIso);

  const [filterClientId, setFilterClientId] = useState("");
  const [filterType, setFilterType] = useState<"all" | SessionType>("all");

  const [clients, setClients] = useState<UserDoc[]>([]);
  const [sessions, setSessions] = useState<ScheduledSessionDoc[]>([]);
  const [templates, setTemplates] = useState<TemplateDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  // Quick Multi-Client Template Assign Drawer
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignTemplateId, setAssignTemplateId] = useState("");
  const [assignDate, setAssignDate] = useState(todayIso);
  const [assignClientIds, setAssignClientIds] = useState<string[]>([]);
  const [assignBusy, setAssignBusy] = useState(false);

  // Todos / Notes
  const [todos, setTodos] = useState<CoachTodoItem[]>([]);
  const [newTodoText, setNewTodoText] = useState("");
  const [savingTodo, setSavingTodo] = useState(false);

  const triggerReload = useCallback(() => setReloadTick((n) => n + 1), []);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    async function load() {
      try {
        const db = getFirebaseDb();
        const [clientsSnap, sessSnap, tplSnap] = await Promise.all([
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
          getDocs(
            query(
              collection(db, "templates"),
              where("coachId", "==", profile!.uid)
            )
          ),
        ]);
        if (!cancelled) {
          setClients(
            clientsSnap.docs
              .map((d) => ({ ...(d.data() as UserDoc), uid: d.id }))
              .filter((u) => u.role === "client" && u.active !== false)
              .sort((a, b) =>
                `${a.firstName} ${a.lastName}`.localeCompare(
                  `${b.firstName} ${b.lastName}`,
                  "es"
                )
              )
          );
          setSessions(
            sessSnap.docs.map(
              (d) => ({ ...(d.data() as ScheduledSessionDoc), id: d.id })
            )
          );
          setTemplates(
            tplSnap.docs
              .map((d) => ({ ...(d.data() as TemplateDoc), id: d.id }))
              .filter((t) => t.kind === "routine" || t.kind === "week")
          );
        }

        const token = await getIdToken();
        if (token && !cancelled) {
          const todoRes = await fetch("/api/coach/todos", {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (todoRes.ok && !cancelled) {
            const todoData = (await todoRes.json()) as {
              items?: CoachTodoItem[];
            };
            setTodos(todoData.items ?? []);
          }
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
    for (const c of clients) m.set(c.uid, c);
    return m;
  }, [clients]);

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

  const selectedDaySessions = sessionsByDate.get(selectedDay) ?? [];

  function openQuickAssign(dateIso?: string, preselectIds?: string[]) {
    setAssignDate(dateIso || todayIso);
    setAssignClientIds(preselectIds ?? []);
    if (!assignTemplateId && templates.length > 0) {
      setAssignTemplateId(templates[0].id);
    }
    setAssignOpen(true);
  }

  async function handleQuickAssign() {
    if (!profile || !assignTemplateId || assignClientIds.length === 0 || !assignDate) {
      return;
    }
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
          const monday = getWeekStartMonday(assignDate);
          const items =
            (tpl.payload as { sessions?: Array<Record<string, unknown>> })
              ?.sessions ?? [];
          items.forEach((it, idx) =>
            writeOne(cId, it, addDaysIso(monday, Number(it.dayOffset ?? 0)), idx)
          );
        } else {
          writeOne(cId, tpl.payload as Record<string, unknown>, assignDate, 0);
        }
      }

      await batch.commit();
      toast.success(
        `Plantilla "${tpl.name}" asignada a ${assignClientIds.length} alumno(s).`
      );
      setAssignOpen(false);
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
    if (!newTodoText.trim()) return;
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
        body: JSON.stringify({ text: newTodoText.trim() }),
      });
      if (res.ok) {
        setNewTodoText("");
        triggerReload();
      }
    } finally {
      setSavingTodo(false);
    }
  }

  async function handleToggleTodo(todo: CoachTodoItem) {
    const token = await getIdToken();
    if (!token) return;
    await fetch("/api/coach/todos", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ id: todo.id, completed: !todo.completed }),
    });
    triggerReload();
  }

  async function handleDeleteTodo(id: string) {
    const token = await getIdToken();
    if (!token) return;
    await fetch(`/api/coach/todos?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    triggerReload();
  }

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-border pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
              Centro operativo · Todos tus alumnos
            </div>
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight mt-1">
              AGENDA DEL ENTRENADOR
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => openQuickAssign(selectedDay)}
              disabled={templates.length === 0}
              className="rounded-full font-bold uppercase tracking-wider px-4 h-9 text-xs gap-1.5"
            >
              <Layers className="h-3.5 w-3.5" />
              Asignar plantilla rápido
            </Button>

            <div className="inline-flex rounded-full border border-border bg-card p-1">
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
            </div>
          </div>
        </div>

        {/* Filters Strip */}
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={filterClientId}
            onChange={(e) => setFilterClientId(e.target.value)}
            className="rounded-xl border border-input bg-card px-3 py-1.5 text-xs font-medium"
          >
            <option value="">Todos los alumnos ({clients.length})</option>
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
            className="rounded-xl border border-input bg-card px-3 py-1.5 text-xs font-medium"
          >
            <option value="all">Todos los tipos</option>
            <option value="training">Entrenamiento</option>
            <option value="running">Corrida</option>
            <option value="tactical">Táctica</option>
          </select>
        </div>

        {/* Missing Planning Alerts */}
        {!loading &&
          (missingThisWeek.length > 0 || missingNextWeek.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-destructive">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Sin asignar esta semana ({missingThisWeek.length})
                  </span>
                  {missingThisWeek.length > 0 && templates.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        openQuickAssign(
                          todayIso,
                          missingThisWeek.map((c) => c.uid)
                        )
                      }
                      className="text-[11px] font-bold text-brand-accent hover:underline"
                    >
                      Asignar a todos
                    </button>
                  )}
                </div>
                {missingThisWeek.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Todos tus alumnos activos tienen sesiones esta semana.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {missingThisWeek.map((c) => (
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
              </div>

              <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-brand-accent">
                    <CalendarDays className="h-3.5 w-3.5" />
                    Falta planificar próxima semana ({missingNextWeek.length})
                  </span>
                  {missingNextWeek.length > 0 && templates.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        openQuickAssign(
                          nextWeekStart,
                          missingNextWeek.map((c) => c.uid)
                        )
                      }
                      className="text-[11px] font-bold text-brand-accent hover:underline"
                    >
                      Asignar plantilla
                    </button>
                  )}
                </div>
                {missingNextWeek.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Toda la próxima semana está planificada.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {missingNextWeek.map((c) => (
                      <div
                        key={c.uid}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/40 pr-2 pl-1 py-1 text-xs font-semibold"
                      >
                        <Link
                          href={`/coach/alumnos/${c.uid}`}
                          className="inline-flex items-center gap-2 hover:underline"
                        >
                          <ClientAvatar client={c} size="xs" />
                          <span>
                            {c.firstName} {c.lastName}
                          </span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleCopyWeekForClient(c.uid)}
                          title="Duplicar su semana actual a la próxima"
                          className="p-1 rounded-full text-muted-foreground hover:text-brand-accent"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

        {/* WEEK VIEW */}
        {viewMode === "week" ? (
          <div className="space-y-4">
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
                  onClick={() => setWeekCursor(currentWeekStart)}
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

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-3">
              {weekDays.map((day) => {
                const dayList = (sessionsByDate.get(day.dateIso) ?? []).filter(
                  (s) => s.type !== "rest"
                );
                return (
                  <div
                    key={day.dateIso}
                    className={`rounded-2xl border bg-card p-3.5 space-y-3 min-h-[190px] ${
                      day.isToday ? "border-brand-accent" : "border-border"
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-border pb-2">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                          {day.label}
                        </div>
                        <div className="text-lg font-black tabular-metrics">
                          {day.dayNumber}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-muted-foreground tabular-metrics">
                          {dayList.length}
                        </span>
                        {templates.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openQuickAssign(day.dateIso)}
                            title="Asignar plantilla en este día"
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border hover:border-brand-accent text-brand-accent"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {dayList.length === 0 ? (
                      <div className="text-[11px] text-muted-foreground py-4 text-center">
                        Libre
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {dayList.map((sess) => {
                          const c = clientMap.get(sess.clientId);
                          const isDone = sess.status === "completed";
                          return (
                            <div
                              key={sess.id}
                              className="rounded-xl border border-border bg-secondary/25 p-2.5 space-y-1.5"
                            >
                              <Link
                                href={`/coach/alumnos/${sess.clientId}`}
                                className="flex items-center gap-2 hover:underline"
                              >
                                <ClientAvatar client={c} size="xs" />
                                <span className="text-xs font-bold truncate">
                                  {c
                                    ? `${c.firstName} ${c.lastName}`
                                    : "Alumno"}
                                </span>
                              </Link>
                              <div className="text-[11px] text-muted-foreground truncate">
                                {sess.type === "running"
                                  ? "🏃 "
                                  : sess.type === "tactical"
                                  ? "⚽ "
                                  : ""}
                                {sess.title}
                              </div>
                              <div className="flex items-center justify-between gap-1 pt-0.5">
                                <span
                                  className={`text-[10px] font-bold uppercase ${
                                    isDone
                                      ? "text-brand-accent"
                                      : "text-muted-foreground"
                                  }`}
                                >
                                  {isDone ? "Completada" : "Pendiente"}
                                </span>
                                {!isDone && (
                                  <Link
                                    href={`/coach/sesion-en-vivo/${sess.id}`}
                                    className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase text-brand-accent hover:underline"
                                  >
                                    <Play className="h-2.5 w-2.5 fill-current" />
                                    En vivo
                                  </Link>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* MONTH VIEW */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 rounded-2xl border border-border bg-card p-5 space-y-4">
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
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="text-sm font-extrabold uppercase tracking-wider">
                  {monthLabel}
                </span>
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
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold uppercase text-muted-foreground">
                {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {monthCells.map((cell, idx) => {
                  if (!cell.dateIso) {
                    return <div key={`empty_${idx}`} className="h-16" />;
                  }
                  const list = (sessionsByDate.get(cell.dateIso) ?? []).filter(
                    (s) => s.type !== "rest"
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
                      onClick={() => setSelectedDay(cell.dateIso!)}
                      className={`h-16 rounded-xl border p-1.5 flex flex-col justify-between text-left transition-colors ${
                        isSel
                          ? "border-brand-accent bg-secondary/40"
                          : isToday
                          ? "border-foreground/40"
                          : "border-border hover:border-foreground/30"
                      }`}
                    >
                      <span className="text-[11px] font-bold tabular-metrics">
                        {cell.dayNum}
                      </span>
                      {uniqueClients.length > 0 && (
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
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-4 rounded-2xl border border-border bg-card p-5 space-y-4 h-fit">
              <div className="border-b border-border pb-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                    Sesiones del día
                  </div>
                  <div className="font-display text-2xl font-extrabold tabular-metrics mt-0.5">
                    {selectedDay}
                  </div>
                </div>
                {templates.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openQuickAssign(selectedDay)}
                    className="rounded-full text-xs gap-1 h-8"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Asignar
                  </Button>
                )}
              </div>

              {selectedDaySessions.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4">
                  Sin sesiones programadas este día.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {selectedDaySessions.map((sess) => {
                    const c = clientMap.get(sess.clientId);
                    return (
                      <div
                        key={sess.id}
                        className="rounded-xl border border-border bg-secondary/20 p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ClientAvatar client={c} size="sm" />
                          <div className="min-w-0">
                            <Link
                              href={`/coach/alumnos/${sess.clientId}`}
                              className="text-xs font-bold hover:underline block truncate"
                            >
                              {c ? `${c.firstName} ${c.lastName}` : "Alumno"}
                            </Link>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {sess.title} ·{" "}
                              {sess.status === "completed"
                                ? "Completada"
                                : "Pendiente"}
                            </div>
                          </div>
                        </div>
                        {sess.type !== "rest" && sess.status !== "completed" && (
                          <Link
                            href={`/coach/sesion-en-vivo/${sess.id}`}
                            className="shrink-0 rounded-full bg-brand-accent text-black px-2.5 py-1 text-[10px] font-bold uppercase"
                          >
                            En vivo
                          </Link>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Integrated Coach Pending Notes */}
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Notas rápidas / pendientes ({todos.filter((t) => !t.completed).length})
            </span>
          </div>
          <form
            onSubmit={handleAddTodo}
            className="p-3.5 border-b border-border flex items-center gap-2"
          >
            <input
              value={newTodoText}
              onChange={(e) => setNewTodoText(e.target.value)}
              placeholder="Ej. Ajustar ritmo de 21K a Lucas para el sábado..."
              className="flex-1 min-w-0 rounded-xl border border-input bg-secondary/50 px-3 py-2 text-xs"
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
            <div className="p-4 text-xs text-muted-foreground">
              Sin notas pendientes.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {todos.slice(0, 6).map((t) => (
                <div
                  key={t.id}
                  className="px-5 py-2.5 flex items-center justify-between gap-3"
                >
                  <span
                    className={`text-xs ${
                      t.completed
                        ? "line-through text-muted-foreground"
                        : "text-foreground"
                    }`}
                  >
                    {t.text}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleTodo(t)}
                      className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-border text-brand-accent"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTodo(t.id)}
                      className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-destructive"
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

      {/* Quick Multi-Client Template Assignment Drawer */}
      <FormDrawer
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        eyebrow="Acción rápida"
        title="ASIGNAR PLANTILLA A ALUMNOS"
        subtitle="Carga una rutina o semana completa a uno o varios alumnos de una sola vez."
        footer={
          <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAssignOpen(false)}
              className="rounded-full h-10 px-5 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={
                assignBusy || !assignTemplateId || assignClientIds.length === 0
              }
              onClick={handleQuickAssign}
              className="rounded-full h-10 px-6 text-xs font-bold uppercase tracking-wider"
            >
              {assignBusy
                ? "Asignando..."
                : `Asignar (${assignClientIds.length})`}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={FIELD_LABEL_CLASS}>Plantilla *</label>
            <select
              value={assignTemplateId}
              onChange={(e) => setAssignTemplateId(e.target.value)}
              className={FIELD_INPUT_CLASS}
            >
              <option value="">Seleccionar plantilla...</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.kind === "week" ? "Semana" : "Rutina"}] {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={FIELD_LABEL_CLASS}>Fecha / Semana *</label>
            <input
              type="date"
              value={assignDate}
              onChange={(e) => setAssignDate(e.target.value)}
              className={FIELD_INPUT_CLASS}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className={FIELD_LABEL_CLASS}>
                Alumnos ({assignClientIds.length} seleccionados)
              </label>
              <button
                type="button"
                onClick={() =>
                  setAssignClientIds(
                    assignClientIds.length === clients.length
                      ? []
                      : clients.map((c) => c.uid)
                  )
                }
                className="text-xs font-semibold text-brand-accent hover:underline"
              >
                {assignClientIds.length === clients.length
                  ? "Quitar todos"
                  : "Seleccionar todos"}
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto rounded-xl border border-border divide-y divide-border">
              {clients.map((c) => {
                const checked = assignClientIds.includes(c.uid);
                return (
                  <label
                    key={c.uid}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer hover:bg-secondary/20"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ClientAvatar client={c} size="xs" />
                      <span className="text-xs font-semibold truncate">
                        {c.firstName} {c.lastName}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setAssignClientIds((prev) =>
                          checked
                            ? prev.filter((id) => id !== c.uid)
                            : [...prev, c.uid]
                        )
                      }
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </FormDrawer>
    </AppShell>
  );
}
