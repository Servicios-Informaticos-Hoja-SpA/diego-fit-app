"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import {
  AlertCircle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Play,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import {
  formatWeekRangeLabel,
  getSantiagoTodayIso,
  getWeekDays,
  getWeekStartMonday,
  shiftWeek,
} from "@/lib/date/santiago";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { ScheduledSessionDoc } from "@/types/routine";
import type { UserDoc } from "@/types/user";

function buildMonthCells(year: number, month: number) {
  const first = new Date(Date.UTC(year, month, 1));
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const startDow = (first.getUTCDay() + 6) % 7; // Mon=0..Sun=6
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
  const cls =
    size === "xs"
      ? "h-6 w-6 text-[10px]"
      : "h-8 w-8 text-xs";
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
  const { profile } = useAuth();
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

  const [clients, setClients] = useState<UserDoc[]>([]);
  const [sessions, setSessions] = useState<ScheduledSessionDoc[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    async function load() {
      try {
        const db = getFirebaseDb();
        const [clientsSnap, sessSnap] = await Promise.all([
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
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [profile]);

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
    for (const s of sessions) {
      const list = m.get(s.date) ?? [];
      list.push(s);
      m.set(s.date, list);
    }
    return m;
  }, [sessions]);

  const selectedDaySessions = sessionsByDate.get(selectedDay) ?? [];

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
              Vista global de alumnos y planificación
            </div>
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight mt-1">
              AGENDA DEL ENTRENADOR
            </h1>
          </div>

          <div className="inline-flex rounded-full border border-border bg-card p-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode("week")}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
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
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                viewMode === "month"
                  ? "bg-brand-accent text-black"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Mes completo
            </button>
          </div>
        </div>

        {/* Missing Planning Alerts (This Week & Next Week) */}
        {!loading && (missingThisWeek.length > 0 || missingNextWeek.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-destructive">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Sin asignar esta semana ({missingThisWeek.length})
                </span>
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
              </div>
              {missingNextWeek.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Toda la próxima semana está planificada.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {missingNextWeek.map((c) => (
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
                    className={`rounded-2xl border bg-card p-3.5 space-y-3 min-h-[180px] ${
                      day.isToday
                        ? "border-brand-accent"
                        : "border-border"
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
                      <span className="text-[11px] text-muted-foreground tabular-metrics">
                        {dayList.length} ses.
                      </span>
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
              <div className="border-b border-border pb-3">
                <div className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                  Sesiones del día
                </div>
                <div className="font-display text-2xl font-extrabold tabular-metrics mt-0.5">
                  {selectedDay}
                </div>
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
      </div>
    </AppShell>
  );
}
