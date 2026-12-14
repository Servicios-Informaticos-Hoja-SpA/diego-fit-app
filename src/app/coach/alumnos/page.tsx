"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import {
  getSantiagoTodayIso,
  getWeekDays,
  getWeekStartMonday,
} from "@/lib/date/santiago";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { ScheduledSessionDoc } from "@/types/routine";
import type { PaginatedUsersResponse, PaymentPlanType, UserDoc } from "@/types/user";

interface GeneratedCredentials {
  email: string;
  mode: "temp_password" | "reset_link";
  temporaryPassword: string | null;
  resetLink: string | null;
}

export default function CoachClientsPage() {
  const { profile, getIdToken } = useAuth();
  const [data, setData] = useState<PaginatedUsersResponse | null>(null);
  const [weekSessionsByClient, setWeekSessionsByClient] = useState<
    Record<string, ScheduledSessionDoc[]>
  >({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [page, setPage] = useState(1);

  // Create Modal state
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdCreds, setCreatedCreds] = useState<GeneratedCredentials | null>(
    null
  );

  // Form fields
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [goal, setGoal] = useState("");
  const [credentialMode, setCredentialMode] = useState<
    "temp_password" | "reset_link"
  >("temp_password");
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [planType, setPlanType] = useState<PaymentPlanType>("mensual");
  const [nextDueDate, setNextDueDate] = useState("");

  const [reloadTick, setReloadTick] = useState(0);

  const triggerReload = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (
      !profile ||
      (profile.role !== "master" && profile.role !== "coach")
    ) {
      return;
    }
    let cancelled = false;
    async function load() {
      const params = new URLSearchParams({
        role: "client",
        status,
        page: String(page),
        limit: "10",
      });
      if (search.trim()) params.set("search", search.trim());

      try {
        let loadedFromApi = false;
        const token = await getIdToken();
        if (token && !cancelled) {
          try {
            const res = await fetch(`/api/admin/users?${params.toString()}`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok && !cancelled) {
              setData((await res.json()) as PaginatedUsersResponse);
              loadedFromApi = true;
            }
          } catch {
            // Fall through to direct Firestore fallback
          }
        }

        // Direct Firestore fallback if API route failed
        if (!loadedFromApi && !cancelled) {
          const db = getFirebaseDb();
          const usersQ =
            profile!.role === "master"
              ? query(collection(db, "users"), where("role", "==", "client"))
              : query(
                  collection(db, "users"),
                  where("coachId", "==", profile!.uid)
                );
          const usersSnap = await getDocs(usersQ);
          if (!cancelled) {
            let list: Array<UserDoc & { readOnly?: boolean }> = usersSnap.docs
              .map((d) => {
                const u = { ...(d.data() as UserDoc), uid: d.id };
                const readOnly =
                  profile!.role === "master" && u.coachId !== profile!.uid;
                return { ...u, readOnly };
              })
              .filter((u) => u.role === "client");

            if (status === "active") list = list.filter((u) => u.active);
            else if (status === "inactive") list = list.filter((u) => !u.active);

            const qLower = search.trim().toLowerCase();
            if (qLower) {
              list = list.filter((u) =>
                `${u.firstName} ${u.lastName} ${u.email}`
                  .toLowerCase()
                  .includes(qLower)
              );
            }
            list.sort((a, b) =>
              (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
            );

            const limit = 10;
            const total = list.length;
            const totalPages = Math.max(1, Math.ceil(total / limit));
            const safePage = Math.min(page, totalPages);
            const start = (safePage - 1) * limit;

            setData({
              items: list.slice(start, start + limit),
              total,
              page: safePage,
              limit,
              totalPages,
            });
          }
        }

        // Load current week's scheduled sessions summary using single-field index
        if (!cancelled) {
          try {
            const currentWeekStart = getWeekStartMonday(getSantiagoTodayIso());
            const db = getFirebaseDb();
            const sessQ =
              profile!.role === "master"
                ? query(
                    collection(db, "scheduledSessions"),
                    where("weekStartDate", "==", currentWeekStart)
                  )
                : query(
                    collection(db, "scheduledSessions"),
                    where("coachId", "==", profile!.uid)
                  );
            const sessSnap = await getDocs(sessQ);
            if (!cancelled) {
              const grouped: Record<string, ScheduledSessionDoc[]> = {};
              for (const d of sessSnap.docs) {
                const s = { ...(d.data() as ScheduledSessionDoc), id: d.id };
                if (s.weekStartDate !== currentWeekStart) continue;
                if (!grouped[s.clientId]) grouped[s.clientId] = [];
                grouped[s.clientId].push(s);
              }
              setWeekSessionsByClient(grouped);
            }
          } catch {
            // Non-blocking summary
          }
        }
      } catch {
        // Guard against transient errors
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [getIdToken, profile, status, page, search, reloadTick]);

  async function handleCreateClient(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setCreating(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          role: "client",
          firstName,
          lastName,
          email,
          phone: phone || null,
          credentialMode,
          clientProfile: {
            goal: goal || null,
          },
          ...(reminderEnabled
            ? {
                paymentReminder: {
                  enabled: true,
                  planType,
                  nextDueDate: nextDueDate || null,
                },
              }
            : {}),
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setFormError(payload.error || "No se pudo crear el alumno.");
        return;
      }

      setCreatedCreds({
        email: payload.user.email,
        mode: payload.credentials.mode,
        temporaryPassword: payload.credentials.temporaryPassword,
        resetLink: payload.credentials.resetLink,
      });

      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("");
      setGoal("");
      setReminderEnabled(false);
      setNextDueDate("");
      setShowCreate(false);
      triggerReload();
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(client: UserDoc) {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/admin/users/${client.uid}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ active: !client.active }),
    });
    if (res.ok) {
      triggerReload();
    }
  }

  async function handleResetPassword(
    client: UserDoc,
    mode: "temp_password" | "reset_link"
  ) {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/admin/users/${client.uid}/reset-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ mode }),
    });
    if (res.ok) {
      const payload = await res.json();
      setCreatedCreds({
        email: client.email,
        mode: payload.mode,
        temporaryPassword: payload.temporaryPassword,
        resetLink: payload.resetLink,
      });
    }
  }

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Gestión de usuarios
            </div>
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight mt-1">
              ALUMNOS
            </h1>
          </div>
          <Button
            onClick={() => setShowCreate((v) => !v)}
            className="rounded-full font-bold uppercase tracking-wider px-5 h-10"
          >
            {showCreate ? "Cerrar formulario" : "+ Nuevo alumno"}
          </Button>
        </div>

        {/* One-time credentials box (shown once, never stored in DB) */}
        {createdCreds && (
          <div className="rounded-2xl border border-brand-accent-border bg-card p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-accent">
                Credenciales generadas (visibles una sola vez)
              </span>
              <button
                type="button"
                onClick={() => setCreatedCreds(null)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Cerrar
              </button>
            </div>
            <div className="text-xs text-muted-foreground">
              Cuenta: <strong className="text-foreground">{createdCreds.email}</strong>
            </div>
            {createdCreds.temporaryPassword && (
              <div className="text-sm font-mono bg-secondary px-3 py-2 rounded-lg select-all">
                Clave temporal: {createdCreds.temporaryPassword}
              </div>
            )}
            {createdCreds.resetLink && (
              <div className="text-xs font-mono bg-secondary px-3 py-2 rounded-lg break-all select-all">
                {createdCreds.resetLink}
              </div>
            )}
          </div>
        )}

        {/* Create Client Form */}
        {showCreate && (
          <form
            onSubmit={handleCreateClient}
            className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4"
          >
            <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Alta de alumno
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Nombre *
                </label>
                <input
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Apellido *
                </label>
                <input
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Email *
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Teléfono / WhatsApp
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+56 9 ..."
                  className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Objetivo deportivo (solo lectura para el alumno)
              </label>
              <input
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Ej. Potencia de tren inferior y agilidad"
                className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
              <div className="space-y-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Entrega de acceso inicial
                </label>
                <select
                  value={credentialMode}
                  onChange={(e) =>
                    setCredentialMode(
                      e.target.value as "temp_password" | "reset_link"
                    )
                  }
                  className="w-full rounded-xl border border-input bg-secondary px-3 py-2 text-sm"
                >
                  <option value="temp_password">
                    Generar clave temporal única
                  </option>
                  <option value="reset_link">
                    Generar enlace de establecimiento
                  </option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reminderEnabled}
                    onChange={(e) => setReminderEnabled(e.target.checked)}
                  />
                  Activar recordatorio de pago (opcional)
                </label>
                {reminderEnabled && (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={planType}
                      onChange={(e) =>
                        setPlanType(e.target.value as PaymentPlanType)
                      }
                      className="rounded-xl border border-input bg-secondary px-2.5 py-2 text-xs"
                    >
                      <option value="mensual">Mensual</option>
                      <option value="semestral">Semestral</option>
                      <option value="anual">Anual</option>
                      <option value="por_clase">Por clase</option>
                    </select>
                    <input
                      type="date"
                      value={nextDueDate}
                      onChange={(e) => setNextDueDate(e.target.value)}
                      className="rounded-xl border border-input bg-secondary px-2.5 py-2 text-xs"
                    />
                  </div>
                )}
              </div>
            </div>

            {formError && <p className="text-xs text-destructive">{formError}</p>}

            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={creating}
                className="rounded-full font-bold uppercase tracking-wider px-6"
              >
                {creating ? "Creando..." : "Crear alumno"}
              </Button>
            </div>
          </form>
        )}

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Buscar por nombre o email..."
            className="flex-1 rounded-xl border border-input bg-card px-3.5 py-2 text-sm"
          />
          <div className="flex gap-1.5">
            {(["all", "active", "inactive"] as const).map((s) => (
              <Button
                key={s}
                variant={status === s ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setPage(1);
                  setStatus(s);
                }}
                className="text-xs capitalize"
              >
                {s === "all" ? "Todos" : s === "active" ? "Activos" : "Inactivos"}
              </Button>
            ))}
          </div>
        </div>

        {/* Client List */}
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-xs uppercase tracking-widest text-muted-foreground">
              Cargando alumnos...
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No se encontraron alumnos con los filtros seleccionados.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {data.items.map((client) => {
                const clientWeek = weekSessionsByClient[client.uid] ?? [];
                const completedCount = clientWeek.filter(
                  (s) => s.status === "completed"
                ).length;
                const weekDays = getWeekDays(
                  getWeekStartMonday(getSantiagoTodayIso())
                );
                const assignedDayLabels = weekDays
                  .filter((d) => clientWeek.some((s) => s.date === d.dateIso))
                  .map((d) => d.label);

                return (
                <div
                  key={client.uid}
                  className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/coach/alumnos/${client.uid}`}
                        className="text-sm font-semibold hover:text-brand-accent transition-colors"
                      >
                        {client.firstName} {client.lastName}
                      </Link>
                      {client.readOnly && (
                        <span className="text-xs uppercase tracking-wider text-muted-foreground">
                          · Solo lectura
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {client.email}
                      {client.clientProfile?.goal && (
                        <span> · {client.clientProfile.goal}</span>
                      )}
                      {client.paymentReminder?.enabled &&
                        client.paymentReminder.nextDueDate && (
                          <span>
                            {" "}
                            · Pago: {client.paymentReminder.nextDueDate}
                          </span>
                        )}
                    </div>

                    {/* Weekly routine summary directly on the client list */}
                    <div className="text-xs pt-0.5 tabular-metrics">
                      {clientWeek.length > 0 ? (
                        <span className="text-foreground/90">
                          Semana actual:{" "}
                          <strong>{clientWeek.length} sesión(es)</strong> (
                          {assignedDayLabels.join(", ")}) · {completedCount}/
                          {clientWeek.length} completadas
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          Sin sesiones planificadas esta semana
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium mr-2">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: client.active
                            ? "var(--brand-accent)"
                            : "var(--destructive)",
                        }}
                      />
                      {client.active ? "Activo" : "Inactivo"}
                    </span>

                    <Link
                      href={`/coach/alumnos/${client.uid}`}
                      className="inline-flex h-8 items-center justify-center rounded-md bg-brand-accent text-brand-accent-fg px-3 text-xs font-bold uppercase tracking-wider whitespace-nowrap"
                    >
                      {client.readOnly
                        ? "Ver ficha"
                        : clientWeek.length === 0
                        ? "+ Agregar rutina"
                        : "Planificar"}
                    </Link>

                    {!client.readOnly && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            handleResetPassword(client, "temp_password")
                          }
                          className="text-xs"
                        >
                          Nueva clave
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleToggleActive(client)}
                          className="text-xs"
                        >
                          {client.active ? "Desactivar" : "Reactivar"}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pagination */}
        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="tabular-metrics">
              Página {data.page} de {data.totalPages} ({data.total} alumnos)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
