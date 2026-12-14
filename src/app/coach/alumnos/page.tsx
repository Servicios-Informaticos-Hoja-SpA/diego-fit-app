"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
  FormSection,
  SegmentedControl,
} from "@/components/ui/FormDrawer";
import { ListCardSkeleton } from "@/components/ui/Skeletons";
import {
  getSantiagoTodayIso,
  getWeekDays,
  getWeekStartMonday,
} from "@/lib/date/santiago";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { ScheduledSessionDoc } from "@/types/routine";
import type { PaginatedUsersResponse, PaymentPlanType, UserDoc } from "@/types/user";

interface GeneratedCredentials {
  uid?: string;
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

  // Create / Edit Drawer state
  const [showCreate, setShowCreate] = useState(false);
  const [editingClient, setEditingClient] = useState<UserDoc | null>(null);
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
  const [injuriesNotes, setInjuriesNotes] = useState("");
  const [credentialMode, setCredentialMode] = useState<
    "temp_password" | "reset_link"
  >("temp_password");
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [planType, setPlanType] = useState<PaymentPlanType>("mensual");
  const [planAmount, setPlanAmount] = useState("");
  const [nextDueDate, setNextDueDate] = useState("");

  function openCreateDrawer() {
    setEditingClient(null);
    setFirstName("");
    setLastName("");
    setEmail("");
    setPhone("");
    setGoal("");
    setInjuriesNotes("");
    setCredentialMode("temp_password");
    setReminderEnabled(false);
    setPlanType("mensual");
    setPlanAmount("");
    setNextDueDate("");
    setFormError(null);
    setShowCreate(true);
  }

  function openEditDrawer(client: UserDoc) {
    setEditingClient(client);
    setFirstName(client.firstName || "");
    setLastName(client.lastName || "");
    setEmail(client.email || "");
    setPhone(client.phone || "");
    setGoal(client.clientProfile?.goal || "");
    setInjuriesNotes(client.clientProfile?.injuriesNotes || "");
    setReminderEnabled(Boolean(client.paymentReminder?.enabled));
    setPlanType(client.paymentReminder?.planType || "mensual");
    setPlanAmount(
      client.paymentReminder?.amount ? String(client.paymentReminder.amount) : ""
    );
    setNextDueDate(client.paymentReminder?.nextDueDate || "");
    setFormError(null);
    setShowCreate(true);
  }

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
        coachId: profile!.uid,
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

        // Direct Firestore fallback if API route failed (always scoped to this coach/master's own students)
        if (!loadedFromApi && !cancelled) {
          const db = getFirebaseDb();
          const usersQ = query(
            collection(db, "users"),
            where("coachId", "==", profile!.uid)
          );
          const usersSnap = await getDocs(usersQ);
          if (!cancelled) {
            let list: Array<UserDoc & { readOnly?: boolean }> = usersSnap.docs
              .map((d) => ({
                ...(d.data() as UserDoc),
                uid: d.id,
                readOnly: false,
              }))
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

      const parsedAmount = planAmount.trim() ? Number(planAmount) : null;
      const paymentReminderPayload = reminderEnabled
        ? {
            enabled: true,
            planType,
            amount:
              parsedAmount !== null && Number.isFinite(parsedAmount)
                ? parsedAmount
                : null,
            nextDueDate: nextDueDate || null,
          }
        : {
            enabled: false,
            planType,
            amount: null,
            nextDueDate: null,
          };

      if (editingClient) {
        const res = await fetch(`/api/admin/users/${editingClient.uid}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            phone: phone.trim() || null,
            clientProfile: {
              goal: goal.trim() || null,
              injuriesNotes: injuriesNotes.trim() || null,
            },
            paymentReminder: paymentReminderPayload,
          }),
        });

        const payload = await res.json();
        if (!res.ok) {
          setFormError(
            payload.error || "No se pudieron guardar los cambios del alumno."
          );
          return;
        }

        setShowCreate(false);
        setEditingClient(null);
        triggerReload();
        return;
      }

      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          role: "client",
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          credentialMode,
          clientProfile: {
            goal: goal.trim() || null,
            injuriesNotes: injuriesNotes.trim() || null,
          },
          ...(reminderEnabled ? { paymentReminder: paymentReminderPayload } : {}),
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setFormError(payload.error || "No se pudo crear el alumno.");
        return;
      }

      setCreatedCreds({
        uid: payload.user.uid,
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
            onClick={openCreateDrawer}
            className="rounded-full font-bold uppercase tracking-wider px-5 h-10"
          >
            + Nuevo alumno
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
            {createdCreds.uid && (
              <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  Siguiente paso opcional: registrar medidas, movilidad (ROM) y
                  marcas base.
                </span>
                <Link
                  href={`/coach/alumnos/${createdCreds.uid}?tab=assessment&newAssessment=1`}
                  className="inline-flex h-8 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg px-4 text-xs font-bold uppercase tracking-wider whitespace-nowrap"
                >
                  Realizar evaluación inicial →
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Create / Edit Client Slide-Over Drawer */}
        <FormDrawer
          open={showCreate}
          onClose={() => {
            setShowCreate(false);
            setEditingClient(null);
          }}
          eyebrow={editingClient ? "Editar alumno" : "Gestión de alumnos"}
          title={
            editingClient
              ? `${editingClient.firstName} ${editingClient.lastName}`
              : "NUEVO ALUMNO"
          }
          subtitle={
            editingClient
              ? "Actualizá los datos personales, objetivos deportivos y plan/recordatorio de pago."
              : "Creá el acceso privado para tu alumno. Podrá completar su perfil y cambiar su contraseña al ingresar."
          }
          footer={
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowCreate(false);
                  setEditingClient(null);
                }}
                className="w-full sm:w-auto rounded-full px-5 h-10 text-xs font-semibold"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                form="create-client-form"
                disabled={creating}
                className="w-full sm:w-auto rounded-full font-bold uppercase tracking-wider px-6 h-10 text-xs"
              >
                {creating
                  ? "Guardando..."
                  : editingClient
                  ? "Guardar cambios"
                  : "Crear alumno"}
              </Button>
            </div>
          }
        >
          <form
            id="create-client-form"
            onSubmit={handleCreateClient}
            className="space-y-6"
          >
            <FormSection
              title="1. Identidad y contacto"
              description="Datos básicos de acceso del alumno."
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={FIELD_LABEL_CLASS}>Nombre *</label>
                  <input
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Ej. Lucas"
                    className={FIELD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={FIELD_LABEL_CLASS}>Apellido *</label>
                  <input
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Ej. Silva"
                    className={FIELD_INPUT_CLASS}
                  />
                </div>
              </div>

              {!editingClient && (
                <div>
                  <label className={FIELD_LABEL_CLASS}>
                    Correo electrónico *
                  </label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alumno@correo.com"
                    className={FIELD_INPUT_CLASS}
                  />
                </div>
              )}

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Teléfono / WhatsApp (opcional)
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+56 9 1234 5678"
                  className={FIELD_INPUT_CLASS}
                />
              </div>
            </FormSection>

            <FormSection
              title="2. Perfil deportivo y acceso"
              description="El objetivo se muestra al alumno en modo solo lectura."
            >
              <div>
                <label className={FIELD_LABEL_CLASS}>Objetivo principal</label>
                <input
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="Ej. Potencia de tren inferior, agilidad y prevención"
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Lesiones / observaciones médicas (opcional)
                </label>
                <textarea
                  rows={2}
                  value={injuriesNotes}
                  onChange={(e) => setInjuriesNotes(e.target.value)}
                  placeholder="Ej. Molestia en tobillo derecho, evitar impacto alto..."
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              {!editingClient && (
                <div>
                  <label className={FIELD_LABEL_CLASS}>
                    Método de entrega de credenciales
                  </label>
                  <SegmentedControl
                    value={credentialMode}
                    onChange={setCredentialMode}
                    options={[
                      { value: "temp_password", label: "Clave temporal" },
                      { value: "reset_link", label: "Enlace de acceso" },
                    ]}
                  />
                </div>
              )}
            </FormSection>

            <FormSection
              title="3. Plan y recordatorio de pago (opcional)"
              description="Informativo para el alumno y tu control de mensualidades."
            >
              <button
                type="button"
                onClick={() => setReminderEnabled((v) => !v)}
                className="w-full flex items-center justify-between rounded-xl border border-border bg-secondary/35 px-4 py-3 text-left hover:bg-secondary/60 transition-colors"
              >
                <div>
                  <div className="text-xs font-semibold">
                    Activar recordatorio de vencimiento
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    {reminderEnabled
                      ? "Activo — elegí modalidad, monto y fecha"
                      : "Desactivado por defecto"}
                  </div>
                </div>
                <span
                  className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                    reminderEnabled ? "bg-brand-accent" : "bg-secondary border border-border"
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full transition-transform ${
                      reminderEnabled
                        ? "translate-x-4 bg-brand-accent-fg"
                        : "translate-x-0 bg-muted-foreground"
                    }`}
                  />
                </span>
              </button>

              {reminderEnabled && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className={FIELD_LABEL_CLASS}>Modalidad</label>
                    <SegmentedControl
                      value={planType}
                      onChange={setPlanType}
                      options={[
                        { value: "mensual", label: "Mensual" },
                        { value: "semestral", label: "Semestral" },
                        { value: "anual", label: "Anual" },
                        { value: "por_clase", label: "Por clase" },
                      ]}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={FIELD_LABEL_CLASS}>
                        Monto (opcional)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={planAmount}
                        onChange={(e) => setPlanAmount(e.target.value)}
                        placeholder="Ej. 45000"
                        className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                      />
                    </div>
                    <div>
                      <label className={FIELD_LABEL_CLASS}>
                        Próximo vencimiento
                      </label>
                      <input
                        type="date"
                        value={nextDueDate}
                        onChange={(e) => setNextDueDate(e.target.value)}
                        className={FIELD_INPUT_CLASS}
                      />
                    </div>
                  </div>
                </div>
              )}
            </FormSection>

            {formError && (
              <p className="text-xs text-destructive border-l-2 border-destructive pl-3 py-1">
                {formError}
              </p>
            )}
          </form>
        </FormDrawer>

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
            <ListCardSkeleton rows={4} />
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
                          onClick={() => openEditDrawer(client)}
                          className="text-xs"
                        >
                          Editar
                        </Button>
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
