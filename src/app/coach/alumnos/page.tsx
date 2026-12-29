"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { Check, Copy, MoreHorizontal, X } from "lucide-react";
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
import { useToast } from "@/components/ui/ToastProvider";
import {
  getSantiagoTodayIso,
  getWeekDays,
  getWeekStartMonday,
} from "@/lib/date/santiago";
import { copyToClipboard } from "@/lib/clipboard";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { ScheduledSessionDoc } from "@/types/routine";
import type { PaginatedUsersResponse, PaymentPlanType, UserDoc } from "@/types/user";

interface GeneratedCredentials {
  uid?: string;
  fullName?: string;
  email: string;
  mode: "temp_password" | "reset_link";
  temporaryPassword: string | null;
  resetLink: string | null;
  isNewClient?: boolean;
}

export default function CoachClientsPage() {
  const { profile, getIdToken } = useAuth();
  const toast = useToast();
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
  const [resettingUid, setResettingUid] = useState<string | null>(null);
  const [openActionsUid, setOpenActionsUid] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<"pass" | "msg" | null>(null);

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
        toast.success("Datos del alumno actualizados.");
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
        fullName: `${payload.user.firstName} ${payload.user.lastName}`.trim(),
        email: payload.user.email,
        mode: payload.credentials.mode,
        temporaryPassword: payload.credentials.temporaryPassword,
        resetLink: payload.credentials.resetLink,
        isNewClient: true,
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
      toast.success(
        client.active
          ? `${client.firstName} desactivado.`
          : `${client.firstName} reactivado.`
      );
      triggerReload();
    } else {
      toast.error("No se pudo actualizar el estado del alumno.");
    }
  }

  async function handleResetPassword(
    client: UserDoc,
    mode: "temp_password" | "reset_link"
  ) {
    setResettingUid(client.uid);
    try {
      const token = await getIdToken();
      if (!token) {
        toast.error("Sesión expirada. Vuelve a iniciar sesión.");
        return;
      }
      const res = await fetch(`/api/admin/users/${client.uid}/reset-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode }),
      });
      const payload = await res.json();
      if (!res.ok) {
        toast.error(
          payload.error || "No se pudo generar la nueva contraseña."
        );
        return;
      }
      setCopiedKey(null);
      setCreatedCreds({
        uid: client.uid,
        fullName: `${client.firstName} ${client.lastName}`.trim(),
        email: client.email,
        mode: payload.mode,
        temporaryPassword: payload.temporaryPassword,
        resetLink: payload.resetLink,
        isNewClient: false,
      });
    } catch {
      toast.error("Error de conexión al generar la nueva contraseña.");
    } finally {
      setResettingUid(null);
    }
  }

  async function copyCredsText(kind: "pass" | "msg") {
    if (!createdCreds || typeof window === "undefined") return;
    const loginSlug = profile?.branding?.loginSlug || profile?.uid || "";
    const loginUrl = loginSlug
      ? `${window.location.origin}/login/${loginSlug}`
      : `${window.location.origin}/login`;
    const text =
      kind === "pass"
        ? createdCreds.temporaryPassword || createdCreds.resetLink || ""
        : createdCreds.temporaryPassword
        ? `Hola${createdCreds.fullName ? ` ${createdCreds.fullName}` : ""}, aquí tienes tus datos de acceso:\n\nPortal: ${loginUrl}\nEmail: ${createdCreds.email}\nClave temporal: ${createdCreds.temporaryPassword}\n\nAl ingresar te va a pedir crear tu contraseña personal.`
        : `Hola${createdCreds.fullName ? ` ${createdCreds.fullName}` : ""}, usa este enlace para definir tu contraseña:\n${createdCreds.resetLink}`;

    const copied = await copyToClipboard(text);
    if (copied) {
      setCopiedKey(kind);
      toast.success(
        kind === "pass"
          ? "Clave copiada al portapapeles."
          : "Mensaje copiado listo para WhatsApp."
      );
      window.setTimeout(() => setCopiedKey(null), 2500);
    } else {
      toast.error("No se pudo copiar automáticamente. Selecciónala manualmente.");
    }
  }

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
            ALUMNOS
          </h1>
          <Button
            onClick={openCreateDrawer}
            className="rounded-full font-bold uppercase tracking-wider px-5 h-10"
          >
            + Nuevo alumno
          </Button>
        </div>

        {/* One-time credentials modal (impossible to miss on mobile/desktop) */}
        {createdCreds && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
            style={{
              paddingTop: "calc(env(safe-area-inset-top) + 1rem)",
              paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)",
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-brand-accent-border bg-card p-5 sm:p-6 space-y-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
                <div>
                  <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight">
                    {createdCreds.isNewClient
                      ? "ALUMNO CREADO"
                      : "NUEVA CLAVE GENERADA"}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setCreatedCreds(null)}
                  aria-label="Cerrar"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1 text-xs">
                {createdCreds.fullName && (
                  <div className="font-semibold text-sm text-foreground">
                    {createdCreds.fullName}
                  </div>
                )}
                <div className="text-muted-foreground">
                  Email:{" "}
                  <strong className="text-foreground select-all">
                    {createdCreds.email}
                  </strong>
                </div>
              </div>

              {createdCreds.temporaryPassword && (
                <div className="rounded-xl border border-border bg-secondary/60 p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    Clave temporal
                  </div>
                  <div className="text-lg font-mono font-bold tracking-wider text-brand-accent select-all">
                    {createdCreds.temporaryPassword}
                  </div>
                </div>
              )}

              {createdCreds.resetLink && (
                <div className="rounded-xl border border-border bg-secondary/60 p-3 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    Enlace de establecimiento
                  </div>
                  <div className="text-xs font-mono break-all select-all">
                    {createdCreds.resetLink}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => copyCredsText("pass")}
                  className="rounded-full text-xs font-semibold h-10 gap-1.5"
                >
                  {copiedKey === "pass" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-brand-accent" />
                      Copiada
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar clave
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  onClick={() => copyCredsText("msg")}
                  className="rounded-full text-xs font-bold uppercase tracking-wider h-10 gap-1.5"
                >
                  {copiedKey === "msg" ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Mensaje copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar p/ WhatsApp
                    </>
                  )}
                </Button>
              </div>

              {createdCreds.isNewClient && createdCreds.uid && (
                <div className="pt-3 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    Opcional: cargar medidas y ROM inicial.
                  </span>
                  <Link
                    href={`/coach/alumnos/${createdCreds.uid}?tab=assessment&newAssessment=1`}
                    className="inline-flex h-9 items-center justify-center rounded-full border border-brand-accent/60 px-4 text-xs font-bold uppercase tracking-wider text-brand-accent hover:bg-brand-accent hover:text-brand-accent-fg transition-colors whitespace-nowrap"
                  >
                    Evaluación inicial →
                  </Link>
                </div>
              )}
            </div>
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
              ? "Actualiza los datos personales, objetivos deportivos y plan/recordatorio de pago."
              : "Crea el acceso privado para tu alumno. Podrá completar su perfil y cambiar su contraseña al ingresar."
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
                      ? "Activo — elige modalidad, monto y fecha"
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
              setLoading(true);
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Buscar por nombre o email..."
            className="flex-1 rounded-xl border border-input bg-card px-3.5 py-2 text-sm"
          />
          <div className="grid grid-cols-3 gap-1.5 w-full sm:w-[270px] shrink-0">
            {(["all", "active", "inactive"] as const).map((s) => (
              <Button
                key={s}
                variant={status === s ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  if (status === s) return;
                  setLoading(true);
                  setPage(1);
                  setStatus(s);
                }}
                className="h-9 w-full rounded-lg text-xs justify-center capitalize"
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
                  className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <Link
                      href={`/coach/alumnos/${client.uid}`}
                      className="w-10 h-10 rounded-full bg-primary/15 border border-primary/30 text-primary flex items-center justify-center font-display font-bold text-xs uppercase shrink-0 overflow-hidden mt-0.5"
                    >
                      {client.photoUrl ? (
                        <img
                          src={client.photoUrl}
                          alt={`${client.firstName} ${client.lastName}`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        `${client.firstName?.[0] ?? ""}${client.lastName?.[0] ?? ""}` ||
                        "AL"
                      )}
                    </Link>
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/coach/alumnos/${client.uid}`}
                        className="text-sm font-semibold hover:text-brand-accent transition-colors"
                      >
                        {client.firstName} {client.lastName}
                      </Link>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: client.active
                              ? "var(--brand-accent)"
                              : "var(--destructive)",
                          }}
                        />
                        {client.active ? "Activo" : "Inactivo"}
                      </span>
                      {client.readOnly && (
                        <span className="text-xs uppercase tracking-wider text-muted-foreground">
                          · Solo lectura
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground break-words">
                      <span className="hidden sm:inline">{client.email}</span>
                      {client.clientProfile?.goal && (
                        <span>
                          <span className="hidden sm:inline"> · </span>
                          {client.clientProfile.goal}
                        </span>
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
                          <span className="hidden sm:inline">Semana actual: </span>
                          <strong>
                            {completedCount}/{clientWeek.length} sesiones
                          </strong>
                          {assignedDayLabels.length > 0 && (
                            <span className="text-muted-foreground">
                              {" "}
                              ({assignedDayLabels.join(", ")})
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          Sin sesiones esta semana
                        </span>
                      )}
                    </div>
                    </div>
                  </div>

                  {/* Mobile Compact Action Bar (1 primary CTA + "..." overflow) */}
                  <div className="sm:hidden space-y-2 w-full">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/coach/alumnos/${client.uid}`}
                        className="inline-flex h-9 flex-1 items-center justify-center rounded-xl bg-brand-accent text-brand-accent-fg px-3 text-xs font-bold uppercase tracking-wider whitespace-nowrap text-center"
                      >
                        {client.readOnly ? "Ver ficha" : "Planificar"}
                      </Link>
                      {!client.readOnly && (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label="Más acciones"
                          onClick={() =>
                            setOpenActionsUid((prev) =>
                              prev === client.uid ? null : client.uid
                            )
                          }
                          className="h-9 w-9 rounded-xl shrink-0"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    {!client.readOnly && openActionsUid === client.uid && (
                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setOpenActionsUid(null);
                            openEditDrawer(client);
                          }}
                          className="h-8 rounded-lg text-xs"
                        >
                          Editar
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={resettingUid === client.uid}
                          onClick={() => {
                            setOpenActionsUid(null);
                            handleResetPassword(client, "temp_password");
                          }}
                          className="h-8 rounded-lg text-xs"
                        >
                          {resettingUid === client.uid ? "..." : "Clave"}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setOpenActionsUid(null);
                            handleToggleActive(client);
                          }}
                          className="h-8 rounded-lg text-xs"
                        >
                          {client.active ? "Desactivar" : "Reactivar"}
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Desktop/Tablet Full Action Bar */}
                  <div
                    className={
                      client.readOnly
                        ? "hidden sm:grid grid-cols-1 shrink-0 w-full lg:w-[140px]"
                        : "hidden sm:grid grid-cols-4 gap-2 shrink-0 w-full lg:w-[440px]"
                    }
                  >
                    <Link
                      href={`/coach/alumnos/${client.uid}`}
                      className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-brand-accent text-brand-accent-fg px-2.5 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap text-center"
                    >
                      {client.readOnly ? "Ver ficha" : "Planificar"}
                    </Link>

                    {!client.readOnly && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditDrawer(client)}
                          className="h-9 w-full rounded-lg px-2.5 text-xs font-medium justify-center whitespace-nowrap"
                        >
                          Editar
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={resettingUid === client.uid}
                          onClick={() =>
                            handleResetPassword(client, "temp_password")
                          }
                          className="h-9 w-full rounded-lg px-2.5 text-xs font-medium justify-center whitespace-nowrap"
                        >
                          {resettingUid === client.uid
                            ? "Generando..."
                            : "Nueva clave"}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleToggleActive(client)}
                          className="h-9 w-full rounded-lg px-2.5 text-xs font-medium justify-center whitespace-nowrap"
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
                disabled={page <= 1 || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p - 1);
                }}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= data.totalPages || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p + 1);
                }}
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
