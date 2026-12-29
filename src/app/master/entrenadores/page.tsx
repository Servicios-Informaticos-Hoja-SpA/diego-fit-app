"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  Pencil,
  Users,
  X,
} from "lucide-react";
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
  buildBaseSlugCandidate,
  sanitizeLoginSlugInput,
} from "@/lib/branding/slug";
import { copyToClipboard } from "@/lib/clipboard";
import { getFirebaseDb } from "@/lib/firebase/client";
import { DEFAULT_ACCENT_HEX } from "@/lib/theme/color-engine";
import {
  COACH_PLAN_LIMITS,
  type CoachPlanTier,
  type CoachSubscriptionPeriod,
  type PaginatedUsersResponse,
  type UserDoc,
} from "@/types/user";

const PLAN_LABELS: Record<CoachPlanTier, string> = {
  inicial: "Inicial (10 alumnos)",
  pro: "Pro (25 alumnos)",
  club: "Club (60 alumnos)",
  ilimitado: "Ilimitado",
};

function toLocalDateTimeInput(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

function getDefaultDeactivationDateTime(): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return toLocalDateTimeInput(tomorrow);
}

export default function MasterCoachesPage() {
  const { profile, getIdToken } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<PaginatedUsersResponse | null>(null);
  const [clientsByCoach, setClientsByCoach] = useState<
    Record<string, UserDoc[]>
  >({});
  const [logsCountByCoach, setLogsCountByCoach] = useState<
    Record<string, number>
  >({});
  const [expandedCoachId, setExpandedCoachId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credsNotice, setCredsNotice] = useState<string | null>(null);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [brandName, setBrandName] = useState("");
  const [loginSlug, setLoginSlug] = useState("");
  const [accentHex, setAccentHex] = useState(DEFAULT_ACCENT_HEX);
  const [planTier, setPlanTier] = useState<CoachPlanTier>("inicial");
  const [period, setPeriod] = useState<CoachSubscriptionPeriod>("mensual");
  const [nextDueDate, setNextDueDate] = useState("");

  // Edit custom portal link + plan modal state
  const [editingSlugCoach, setEditingSlugCoach] = useState<UserDoc | null>(null);
  const [editSlugValue, setEditSlugValue] = useState("");
  const [editPlanTier, setEditPlanTier] = useState<CoachPlanTier>("inicial");
  const [editMaxClients, setEditMaxClients] = useState<string>("10");
  const [editPeriod, setEditPeriod] =
    useState<CoachSubscriptionPeriod>("mensual");
  const [editNextDueDate, setEditNextDueDate] = useState("");
  const [savingSlug, setSavingSlug] = useState(false);
  const [editSlugError, setEditSlugError] = useState<string | null>(null);

  // Reset / generate password modal state
  const [passwordModalCoach, setPasswordModalCoach] = useState<UserDoc | null>(
    null
  );
  const [customTempPassword, setCustomTempPassword] = useState("");
  const [resettingPassword, setResettingPassword] = useState<
    "temp_password" | "reset_link" | null
  >(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<{
    mode: "temp_password" | "reset_link";
    temporaryPassword: string | null;
    resetLink: string | null;
  } | null>(null);
  const [copiedCredsKey, setCopiedCredsKey] = useState<"value" | "msg" | null>(
    null
  );

  // Deactivate / schedule deactivation double-confirm modal state
  const [togglingCoachId, setTogglingCoachId] = useState<string | null>(null);
  const [deactivateModalCoach, setDeactivateModalCoach] =
    useState<UserDoc | null>(null);
  const [deactivateStep, setDeactivateStep] = useState<"configure" | "confirm">(
    "configure"
  );
  const [deactivateMode, setDeactivateMode] = useState<"now" | "scheduled">(
    "now"
  );
  const [deactivateDateTime, setDeactivateDateTime] = useState("");
  const [deactivateReason, setDeactivateReason] = useState("");
  const [deactivateConfirmedCheck, setDeactivateConfirmedCheck] =
    useState(false);
  const [deactivateError, setDeactivateError] = useState<string | null>(null);
  const [submittingDeactivation, setSubmittingDeactivation] = useState(false);

  const [reloadTick, setReloadTick] = useState(0);

  const triggerReload = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!profile || profile.role !== "master") return;
    let cancelled = false;
    async function load() {
      try {
        let loadedFromApi = false;
        const token = await getIdToken();
        if (token && !cancelled) {
          try {
            const res = await fetch("/api/admin/users?role=coach&limit=50", {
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

        if (!loadedFromApi && !cancelled) {
          const db = getFirebaseDb();
          const snap = await getDocs(
            query(collection(db, "users"), where("role", "==", "coach"))
          );
          if (!cancelled) {
            const items = snap.docs
              .map((d) => ({ ...(d.data() as UserDoc), uid: d.id }))
              .sort((a, b) =>
                (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
              );
            setData({
              items,
              total: items.length,
              page: 1,
              limit: 50,
              totalPages: 1,
            });
          }
        }

        // Load all clients and workoutLogs for Master oversight per coach
        if (!cancelled) {
          const db = getFirebaseDb();
          const [clientsRes, logsRes] = await Promise.allSettled([
            getDocs(
              query(collection(db, "users"), where("role", "==", "client"))
            ),
            getDocs(collection(db, "workoutLogs")),
          ]);

          if (!cancelled && clientsRes.status === "fulfilled") {
            const grouped: Record<string, UserDoc[]> = {};
            for (const d of clientsRes.value.docs) {
              const u = { ...(d.data() as UserDoc), uid: d.id };
              if (!u.coachId) continue;
              if (!grouped[u.coachId]) grouped[u.coachId] = [];
              grouped[u.coachId].push(u);
            }
            setClientsByCoach(grouped);
          }

          if (!cancelled && logsRes.status === "fulfilled") {
            const counts: Record<string, number> = {};
            for (const d of logsRes.value.docs) {
              const cid = String(d.data().coachId || "");
              if (!cid) continue;
              counts[cid] = (counts[cid] || 0) + 1;
            }
            setLogsCountByCoach(counts);
          }
        }
      } catch {
        // Ignore transient permission errors
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [profile, getIdToken, reloadTick]);

  async function handleCreateCoach(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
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
          role: "coach",
          firstName,
          lastName,
          email,
          credentialMode: "temp_password",
          branding: {
            brandName: brandName.trim() || `${firstName} ${lastName}`.trim(),
            loginSlug: loginSlug.trim().replace(/-+$/, "") || null,
            accentHex,
          },
          subscription: {
            period,
            planTier,
            maxActiveClients: COACH_PLAN_LIMITS[planTier],
            nextDueDate: nextDueDate || null,
          },
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || "No se pudo crear el entrenador.");
        return;
      }

      const assignedSlug = payload.user?.branding?.loginSlug;
      setCredsNotice(
        `Entrenador ${payload.user.email} creado${
          assignedSlug ? ` · Portal: /login/${assignedSlug}` : ""
        } · Clave temporal (única vez): ${payload.credentials.temporaryPassword}`
      );
      setFirstName("");
      setLastName("");
      setEmail("");
      setBrandName("");
      setLoginSlug("");
      setNextDueDate("");
      setShowCreate(false);
      toast.success("Entrenador creado con enlace personalizado.");
      triggerReload();
    } finally {
      setCreating(false);
    }
  }

  function openDeactivateModal(coach: UserDoc) {
    setDeactivateModalCoach(coach);
    setDeactivateStep("configure");
    setDeactivateMode(coach.deactivationScheduledAt ? "scheduled" : "now");
    if (coach.deactivationScheduledAt) {
      const dt = new Date(coach.deactivationScheduledAt);
      if (!Number.isNaN(dt.getTime())) {
        setDeactivateDateTime(toLocalDateTimeInput(dt));
      } else {
        setDeactivateDateTime("");
      }
    } else {
      setDeactivateDateTime(getDefaultDeactivationDateTime());
    }
    setDeactivateReason(coach.deactivationReason ?? "");
    setDeactivateConfirmedCheck(false);
    setDeactivateError(null);
  }

  async function handleReactivateCoach(coach: UserDoc) {
    setTogglingCoachId(coach.uid);
    try {
      const token = await getIdToken();
      if (!token) {
        toast.error("Sesión expirada. Vuelve a iniciar sesión.");
        return;
      }
      const res = await fetch(`/api/admin/users/${coach.uid}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ active: true }),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(
          `${coach.firstName} ${coach.lastName} reactivado.`,
          payload.cascadedClientsCount
            ? `Se restauró el acceso de ${payload.cascadedClientsCount} alumno(s) activo(s).`
            : undefined
        );
        triggerReload();
      } else {
        toast.error(
          payload.error || "No se pudo reactivar la cuenta del entrenador."
        );
      }
    } catch {
      toast.error("Error de conexión al reactivar el entrenador.");
    } finally {
      setTogglingCoachId(null);
    }
  }

  async function handleCancelScheduledDeactivation(coach: UserDoc) {
    setTogglingCoachId(coach.uid);
    try {
      const token = await getIdToken();
      if (!token) {
        toast.error("Sesión expirada. Vuelve a iniciar sesión.");
        return;
      }
      const res = await fetch(`/api/admin/users/${coach.uid}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          deactivationScheduledAt: null,
          deactivationReason: null,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(
          `Baja programada de ${coach.firstName} cancelada.`
        );
        triggerReload();
      } else {
        toast.error(
          payload.error || "No se pudo cancelar la desactivación programada."
        );
      }
    } catch {
      toast.error("Error de conexión al cancelar la baja programada.");
    } finally {
      setTogglingCoachId(null);
    }
  }

  function handleContinueDeactivateStep() {
    setDeactivateError(null);
    if (deactivateMode === "scheduled") {
      if (!deactivateDateTime) {
        setDeactivateError(
          "Elige la fecha y hora en la que se desactivará la cuenta."
        );
        return;
      }
      const targetMs = new Date(deactivateDateTime).getTime();
      if (Number.isNaN(targetMs) || targetMs <= Date.now()) {
        setDeactivateError("La fecha programada debe ser futura.");
        return;
      }
    }
    setDeactivateConfirmedCheck(false);
    setDeactivateStep("confirm");
  }

  async function handleConfirmDeactivation() {
    if (!deactivateModalCoach) return;
    if (!deactivateConfirmedCheck) {
      setDeactivateError("Marca la casilla de confirmación para continuar.");
      return;
    }

    setSubmittingDeactivation(true);
    setTogglingCoachId(deactivateModalCoach.uid);
    setDeactivateError(null);
    try {
      const token = await getIdToken();
      if (!token) {
        setDeactivateError("Sesión expirada. Vuelve a iniciar sesión.");
        return;
      }

      const body =
        deactivateMode === "now"
          ? {
              active: false,
              deactivationReason: deactivateReason.trim() || null,
            }
          : {
              deactivationScheduledAt: new Date(
                deactivateDateTime
              ).toISOString(),
              deactivationReason: deactivateReason.trim() || null,
            };

      const res = await fetch(`/api/admin/users/${deactivateModalCoach.uid}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeactivateError(
          payload.error || "No se pudo procesar la desactivación."
        );
        return;
      }

      if (deactivateMode === "now") {
        toast.success(
          `${deactivateModalCoach.firstName} ${deactivateModalCoach.lastName} desactivado.`,
          payload.cascadedClientsCount
            ? `Se pausó también el acceso de ${payload.cascadedClientsCount} alumno(s).`
            : undefined
        );
      } else {
        toast.success(
          `Baja programada para ${deactivateModalCoach.firstName}.`,
          new Date(deactivateDateTime).toLocaleString("es-CL")
        );
      }

      setDeactivateModalCoach(null);
      triggerReload();
    } catch {
      setDeactivateError("Error de conexión al procesar la solicitud.");
    } finally {
      setSubmittingDeactivation(false);
      setTogglingCoachId(null);
    }
  }

  async function handleCopyPortalLink(loginPath: string) {
    if (typeof window === "undefined") return;
    const fullUrl = `${window.location.origin}${loginPath}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      toast.success("Enlace del portal copiado.", fullUrl);
    } catch {
      toast.error("No se pudo copiar el enlace.");
    }
  }

  function openEditSlugModal(coach: UserDoc) {
    setEditingSlugCoach(coach);
    setEditSlugValue(
      coach.branding?.loginSlug ||
        buildBaseSlugCandidate(
          coach.branding?.brandName,
          coach.firstName,
          coach.lastName
        )
    );
    const tier = coach.subscription?.planTier || "inicial";
    setEditPlanTier(tier);
    const maxC =
      coach.subscription?.maxActiveClients !== undefined
        ? coach.subscription.maxActiveClients
        : COACH_PLAN_LIMITS[tier];
    setEditMaxClients(maxC ? String(maxC) : "");
    setEditPeriod(coach.subscription?.period || "mensual");
    setEditNextDueDate(coach.subscription?.nextDueDate || "");
    setEditSlugError(null);
  }

  async function handleSaveCoachSlug(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSlugCoach) return;
    setSavingSlug(true);
    setEditSlugError(null);
    try {
      const token = await getIdToken();
      if (!token) {
        setEditSlugError("Sesión expirada. Vuelve a iniciar sesión.");
        return;
      }
      const parsedMax =
        editPlanTier === "ilimitado"
          ? null
          : Number(editMaxClients) > 0
          ? Math.round(Number(editMaxClients))
          : COACH_PLAN_LIMITS[editPlanTier];
      const res = await fetch(`/api/admin/users/${editingSlugCoach.uid}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          branding: {
            loginSlug: editSlugValue.trim().replace(/-+$/, "") || null,
          },
          subscription: {
            period: editPeriod,
            planTier: editPlanTier,
            maxActiveClients: parsedMax,
            nextDueDate: editNextDueDate || null,
          },
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setEditSlugError(
          payload.error || "No se pudo actualizar la configuración del entrenador."
        );
        return;
      }
      const nextSlug = payload.user?.branding?.loginSlug;
      setEditingSlugCoach(null);
      toast.success(
        nextSlug
          ? `Configuración guardada · Portal /login/${nextSlug}.`
          : "Configuración del entrenador actualizada."
      );
      triggerReload();
    } catch {
      setEditSlugError("Error de conexión al guardar.");
    } finally {
      setSavingSlug(false);
    }
  }

  function openPasswordModal(coach: UserDoc) {
    setPasswordModalCoach(coach);
    setCustomTempPassword("");
    setResetError(null);
    setResetResult(null);
    setCopiedCredsKey(null);
  }

  async function handleResetCoachPassword(
    mode: "temp_password" | "reset_link"
  ) {
    if (!passwordModalCoach) return;
    setResetError(null);
    const trimmedCustom = customTempPassword.trim();
    if (
      mode === "temp_password" &&
      trimmedCustom.length > 0 &&
      trimmedCustom.length < 8
    ) {
      setResetError(
        "La clave personalizada debe tener al menos 8 caracteres (o déjala vacía para generar una automática)."
      );
      return;
    }

    setResettingPassword(mode);
    try {
      const token = await getIdToken();
      if (!token) {
        setResetError("Sesión expirada. Vuelve a iniciar sesión.");
        return;
      }
      const bodyPayload: {
        mode: "temp_password" | "reset_link";
        temporaryPassword?: string;
      } = { mode };
      if (mode === "temp_password" && trimmedCustom.length >= 8) {
        bodyPayload.temporaryPassword = trimmedCustom;
      }

      const res = await fetch(
        `/api/admin/users/${passwordModalCoach.uid}/reset-password`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(bodyPayload),
        }
      );
      const payload = await res.json();
      if (!res.ok) {
        setResetError(
          payload.error || "No se pudo actualizar la contraseña del entrenador."
        );
        return;
      }

      setResetResult({
        mode: payload.mode,
        temporaryPassword: payload.temporaryPassword ?? null,
        resetLink: payload.resetLink ?? null,
      });
      setCopiedCredsKey(null);
      setCustomTempPassword("");
      toast.success(
        mode === "temp_password"
          ? "Nueva clave temporal generada."
          : "Enlace de recuperación generado."
      );
    } catch {
      setResetError("Error de conexión al generar las credenciales.");
    } finally {
      setResettingPassword(null);
    }
  }

  async function copyCoachCreds(kind: "value" | "msg") {
    if (!passwordModalCoach || !resetResult || typeof window === "undefined") {
      return;
    }
    const value =
      resetResult.mode === "temp_password"
        ? resetResult.temporaryPassword || ""
        : resetResult.resetLink || "";
    const loginPath = `/login/${
      passwordModalCoach.branding?.loginSlug || passwordModalCoach.uid
    }`;
    const fullUrl = `${window.location.origin}${loginPath}`;
    const text =
      kind === "value"
        ? value
        : resetResult.mode === "temp_password"
          ? `Hola ${passwordModalCoach.firstName}, te generé una nueva clave temporal para tu cuenta de entrenador:\nPortal: ${fullUrl}\nCorreo: ${passwordModalCoach.email}\nClave temporal: ${value}\nAl ingresar te pedirá cambiarla.`
          : `Hola ${passwordModalCoach.firstName}, usa este enlace para restablecer la contraseña de tu cuenta de entrenador (${passwordModalCoach.email}):\n${value}`;

    const copied = await copyToClipboard(text);
    if (copied) {
      setCopiedCredsKey(kind);
      toast.success(
        kind === "value" ? "Copiado al portapapeles." : "Mensaje listo para enviar."
      );
      window.setTimeout(() => setCopiedCredsKey(null), 2500);
    } else {
      toast.error("No se pudo copiar al portapapeles.");
    }
  }

  return (
    <AppShell allowedRoles={["master"]}>
      <div className="space-y-4 sm:space-y-6">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
            ENTRENADORES
          </h1>
          <Button
            onClick={() => setShowCreate((v) => !v)}
            className="rounded-full font-bold uppercase tracking-wider px-3.5 sm:px-5 h-8 sm:h-10 text-[11px] sm:text-xs shrink-0"
          >
            {showCreate ? "Cerrar" : (
              <>
                <span className="sm:hidden">+ Nuevo</span>
                <span className="hidden sm:inline">+ Nuevo entrenador</span>
              </>
            )}
          </Button>
        </div>

        {credsNotice && (
          <div className="rounded-2xl border border-brand-accent-border bg-card p-4 flex items-center justify-between gap-3">
            <span className="text-xs font-mono select-all">{credsNotice}</span>
            <button
              type="button"
              onClick={() => setCredsNotice(null)}
              className="text-xs text-muted-foreground"
            >
              Cerrar
            </button>
          </div>
        )}

        <FormDrawer
          open={showCreate}
          onClose={() => setShowCreate(false)}
          eyebrow="Subarriendo · Master"
          title="NUEVO ENTRENADOR"
          subtitle="Cada entrenador gestiona su propia submarca, sus alumnos y su enlace personalizado de acceso."
          footer={
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreate(false)}
                className="w-full sm:w-auto rounded-full px-5 h-10 text-xs font-semibold"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                form="create-coach-form"
                disabled={creating}
                className="w-full sm:w-auto rounded-full font-bold uppercase tracking-wider px-6 h-10 text-xs"
              >
                {creating ? "Creando..." : "Crear entrenador"}
              </Button>
            </div>
          }
        >
          <form
            id="create-coach-form"
            onSubmit={handleCreateCoach}
            className="space-y-6"
          >
            <FormSection
              title="1. Datos del entrenador"
              description="Se generará una clave temporal única para su primer ingreso."
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={FIELD_LABEL_CLASS}>Nombre *</label>
                  <input
                    required
                    placeholder="Ej. Matías"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className={FIELD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={FIELD_LABEL_CLASS}>Apellido *</label>
                  <input
                    required
                    placeholder="Ej. Rojas"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className={FIELD_INPUT_CLASS}
                  />
                </div>
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Correo electrónico *
                </label>
                <input
                  required
                  type="email"
                  placeholder="coach@correo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={FIELD_INPUT_CLASS}
                />
              </div>
            </FormSection>

            <FormSection
              title="2. Identidad de submarca"
              description="El entrenador podrá editar su nombre, logo y color desde su perfil."
            >
              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Nombre comercial (opcional)
                </label>
                <input
                  placeholder="Ej. Matías Performance"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Enlace personalizado del portal (opcional)
                </label>
                <div className="flex items-center rounded-xl border border-input bg-secondary/40 overflow-hidden focus-within:ring-2 focus-within:ring-ring">
                  <span className="px-3 text-xs font-mono text-muted-foreground border-r border-border select-none">
                    /login/
                  </span>
                  <input
                    value={loginSlug}
                    onChange={(e) =>
                      setLoginSlug(sanitizeLoginSlugInput(e.target.value))
                    }
                    placeholder={buildBaseSlugCandidate(
                      brandName,
                      firstName,
                      lastName
                    )}
                    maxLength={32}
                    className="w-full bg-transparent px-3 py-2 text-sm font-mono focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Si lo dejas vacío, se genera automáticamente un enlace corto único sin choques.
                </p>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-border bg-secondary/35 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span
                    className="h-7 w-7 rounded-lg border border-border shrink-0"
                    style={{ backgroundColor: accentHex }}
                  />
                  <div>
                    <div className="text-xs font-semibold">
                      Color de acento inicial
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      {accentHex.toUpperCase()}
                    </div>
                  </div>
                </div>
                <input
                  type="color"
                  value={accentHex}
                  onChange={(e) => setAccentHex(e.target.value)}
                  className="h-8 w-10 bg-transparent border-0 cursor-pointer"
                  aria-label="Seleccionar color de acento"
                />
              </div>
            </FormSection>

            <FormSection
              title="3. Plan y Suscripción"
              description="Define el límite de alumnos activos y el ciclo de subarriendo."
            >
              <div>
                <label className={FIELD_LABEL_CLASS}>Plan de cupo *</label>
                <select
                  value={planTier}
                  onChange={(e) => setPlanTier(e.target.value as CoachPlanTier)}
                  className={FIELD_INPUT_CLASS}
                >
                  {(Object.keys(PLAN_LABELS) as CoachPlanTier[]).map((t) => (
                    <option key={t} value={t}>
                      {PLAN_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS}>Período</label>
                <SegmentedControl
                  value={period}
                  onChange={setPeriod}
                  options={[
                    { value: "mensual", label: "Mensual" },
                    { value: "semestral", label: "Semestral" },
                    { value: "anual", label: "Anual" },
                  ]}
                />
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Próximo vencimiento (opcional)
                </label>
                <input
                  type="date"
                  value={nextDueDate}
                  onChange={(e) => setNextDueDate(e.target.value)}
                  className={FIELD_INPUT_CLASS}
                />
              </div>
            </FormSection>

            {error && (
              <p className="text-xs text-destructive border-l-2 border-destructive pl-3 py-1">
                {error}
              </p>
            )}
          </form>
        </FormDrawer>

        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          {loading ? (
            <ListCardSkeleton rows={3} />
          ) : !data || data.items.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Todavía no hay entrenadores subarrendados registrados.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {data.items.map((coach) => {
                const coachClients = clientsByCoach[coach.uid] ?? [];
                const activeClientsCount = coachClients.filter(
                  (c) => c.active
                ).length;
                const completedLogs = logsCountByCoach[coach.uid] ?? 0;
                const isExpanded = expandedCoachId === coach.uid;
                const loginPath = `/login/${
                  coach.branding?.loginSlug || coach.uid
                }`;

                return (
                  <div key={coach.uid} className="p-4 sm:p-5 space-y-3.5">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <span
                          className="h-9 w-9 rounded-xl border border-border shrink-0 flex items-center justify-center text-xs font-black uppercase"
                          style={{
                            backgroundColor:
                              coach.branding?.accentHex || "var(--secondary)",
                            color: "#09090B",
                          }}
                        >
                          {coach.firstName.slice(0, 1)}
                          {coach.lastName.slice(0, 1)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>
                              {coach.firstName} {coach.lastName}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                              <span
                                className="h-1.5 w-1.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor: coach.active
                                    ? "var(--brand-accent)"
                                    : "var(--destructive)",
                                }}
                              />
                              {coach.active ? "Activo" : "Inactivo"}
                            </span>
                            <span className="text-xs font-medium text-muted-foreground">
                              · {coach.branding?.brandName || "Sin submarca"}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{coach.email}</span>
                            <a
                              href={loginPath}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-foreground/80 hover:text-brand-accent underline-offset-2 hover:underline"
                            >
                              {loginPath}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleCopyPortalLink(loginPath)}
                              title="Copiar enlace completo del portal"
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary/40 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                            >
                              <Copy className="h-2.5 w-2.5" />
                              Copiar
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditSlugModal(coach)}
                              title="Configurar enlace corto y plan de alumnos"
                              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                !coach.branding?.loginSlug
                                  ? "border-brand-accent-border bg-brand-accent-soft text-brand-accent hover:bg-brand-accent hover:text-brand-accent-fg"
                                  : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground hover:bg-secondary"
                              }`}
                            >
                              <Pencil className="h-2.5 w-2.5" />
                              Editar enlace / plan
                            </button>
                            {coach.subscription?.nextDueDate && (
                              <span>
                                · Vencimiento ({coach.subscription.period}):{" "}
                                {coach.subscription.nextDueDate}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs mt-1.5 tabular-metrics text-muted-foreground">
                            <span>
                              Alumnos:{" "}
                              <strong className="text-foreground">
                                {activeClientsCount}
                                {coach.subscription?.maxActiveClients
                                  ? `/${coach.subscription.maxActiveClients}`
                                  : ""}
                              </strong>{" "}
                              activos
                              {coach.subscription?.planTier
                                ? ` · Plan ${coach.subscription.planTier.toUpperCase()}`
                                : ""}
                            </span>
                            <span>
                              Entrenamientos registrados:{" "}
                              <strong className="text-foreground">
                                {completedLogs}
                              </strong>
                            </span>
                            {coach.active && coach.deactivationScheduledAt && (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-400">
                                <CalendarClock className="h-3 w-3 shrink-0" />
                                Baja programada:{" "}
                                {new Date(
                                  coach.deactivationScheduledAt
                                ).toLocaleString("es-CL", {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                })}
                                <button
                                  type="button"
                                  disabled={togglingCoachId === coach.uid}
                                  onClick={() =>
                                    void handleCancelScheduledDeactivation(
                                      coach
                                    )
                                  }
                                  className="ml-1 underline hover:text-amber-300 disabled:opacity-50"
                                >
                                  Cancelar
                                </button>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0 w-full lg:w-auto">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openPasswordModal(coach)}
                          title="Reiniciar o generar nueva contraseña"
                          className="h-9 rounded-lg text-xs justify-center gap-1.5 whitespace-nowrap col-span-2 sm:col-span-1"
                        >
                          <KeyRound className="h-3.5 w-3.5 shrink-0" />
                          <span>Clave</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setExpandedCoachId(isExpanded ? null : coach.uid)
                          }
                          className="h-9 rounded-lg text-xs justify-center gap-1.5 whitespace-nowrap"
                        >
                          <Users className="h-3.5 w-3.5 shrink-0" />
                          <span>Alumnos ({coachClients.length})</span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                          )}
                        </Button>
                        <Button
                          variant={coach.active ? "outline" : "default"}
                          size="sm"
                          disabled={togglingCoachId === coach.uid}
                          onClick={() =>
                            coach.active
                              ? openDeactivateModal(coach)
                              : void handleReactivateCoach(coach)
                          }
                          className={`h-9 rounded-lg text-xs justify-center gap-1.5 whitespace-nowrap ${
                            coach.active
                              ? "hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-400"
                              : ""
                          }`}
                        >
                          {togglingCoachId === coach.uid && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                          )}
                          <span>
                            {togglingCoachId === coach.uid
                              ? coach.active
                                ? "Desactivando..."
                                : "Reactivando..."
                              : coach.active
                                ? "Desactivar"
                                : "Reactivar"}
                          </span>
                        </Button>
                      </div>
                    </div>

                    {/* Expandable list of this coach's students */}
                    {isExpanded && (
                      <div className="rounded-xl border border-border bg-secondary/25 overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-border text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                          Alumnos de {coach.firstName} {coach.lastName} (
                          {coachClients.length}) · Supervisión solo lectura
                        </div>
                        {coachClients.length === 0 ? (
                          <div className="p-4 text-xs text-muted-foreground">
                            Este entrenador todavía no tiene alumnos asignados.
                          </div>
                        ) : (
                          <div className="divide-y divide-border">
                            {coachClients.map((client) => (
                              <div
                                key={client.uid}
                                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold flex flex-wrap items-center gap-2">
                                    <span>
                                      {client.firstName} {client.lastName}
                                    </span>
                                    <span className="text-[11px] text-muted-foreground font-normal">
                                      · Alumno de {coach.firstName}{" "}
                                      {coach.lastName}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-muted-foreground truncate">
                                    {client.email}
                                    {client.clientProfile?.goal
                                      ? ` · ${client.clientProfile.goal}`
                                      : ""}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[11px] text-muted-foreground">
                                    {client.active ? "Activo" : "Inactivo"}
                                  </span>
                                  <Link
                                    href={`/coach/alumnos/${client.uid}`}
                                    className="inline-flex h-7 items-center rounded-md border border-border bg-card px-2.5 text-[11px] font-semibold hover:bg-secondary whitespace-nowrap"
                                  >
                                    Ver ficha
                                  </Link>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Customize Coach Portal Link Modal */}
      {editingSlugCoach && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
          style={{
            paddingTop: "calc(env(safe-area-inset-top) + 1rem)",
            paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)",
          }}
          onClick={() => !savingSlug && setEditingSlugCoach(null)}
        >
          <form
            onSubmit={handleSaveCoachSlug}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight">
                  CONFIGURAR ENTRENADOR
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {editingSlugCoach.firstName} {editingSlugCoach.lastName}
                  {editingSlugCoach.branding?.brandName
                    ? ` · ${editingSlugCoach.branding.brandName}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                disabled={savingSlug}
                onClick={() => setEditingSlugCoach(null)}
                aria-label="Cerrar"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={FIELD_LABEL_CLASS}>Plan de alumnos</label>
                  <select
                    value={editPlanTier}
                    onChange={(e) => {
                      const nextTier = e.target.value as CoachPlanTier;
                      setEditPlanTier(nextTier);
                      const defMax = COACH_PLAN_LIMITS[nextTier];
                      setEditMaxClients(defMax ? String(defMax) : "");
                    }}
                    className={FIELD_INPUT_CLASS}
                  >
                    {(Object.keys(PLAN_LABELS) as CoachPlanTier[]).map((t) => (
                      <option key={t} value={t}>
                        {PLAN_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={FIELD_LABEL_CLASS}>
                    Cupo máx. activos
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10000"
                    disabled={editPlanTier === "ilimitado"}
                    value={editPlanTier === "ilimitado" ? "" : editMaxClients}
                    onChange={(e) => setEditMaxClients(e.target.value)}
                    placeholder={
                      editPlanTier === "ilimitado" ? "Sin límite" : "10"
                    }
                    className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={FIELD_LABEL_CLASS}>Período</label>
                  <select
                    value={editPeriod}
                    onChange={(e) =>
                      setEditPeriod(e.target.value as CoachSubscriptionPeriod)
                    }
                    className={FIELD_INPUT_CLASS}
                  >
                    <option value="mensual">Mensual</option>
                    <option value="semestral">Semestral</option>
                    <option value="anual">Anual</option>
                  </select>
                </div>
                <div>
                  <label className={FIELD_LABEL_CLASS}>
                    Próximo vencimiento
                  </label>
                  <input
                    type="date"
                    value={editNextDueDate}
                    onChange={(e) => setEditNextDueDate(e.target.value)}
                    className={FIELD_INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-coach-slug" className={FIELD_LABEL_CLASS}>
                  Enlace corto único
                </label>
                <div className="flex items-center rounded-xl border border-input bg-secondary/40 overflow-hidden focus-within:ring-2 focus-within:ring-ring">
                  <span className="px-3 text-xs font-mono text-muted-foreground border-r border-border select-none">
                    /login/
                  </span>
                  <input
                    id="edit-coach-slug"
                    value={editSlugValue}
                    onChange={(e) =>
                      setEditSlugValue(sanitizeLoginSlugInput(e.target.value))
                    }
                    placeholder="ej. hoja-fit"
                    maxLength={32}
                    className="w-full bg-transparent px-3 py-2 text-sm font-mono focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Solo minúsculas, números y guiones (mín. 3 caracteres).
                </p>
              </div>

              {editSlugError && (
                <p className="text-xs text-destructive border-l-2 border-destructive pl-3 py-0.5">
                  {editSlugError}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={savingSlug}
                onClick={() => setEditingSlugCoach(null)}
                className="rounded-full h-10 px-5 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={savingSlug}
                className="rounded-full h-10 px-6 text-xs font-bold uppercase tracking-wider"
              >
                {savingSlug ? "Guardando..." : "Guardar cambios"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {passwordModalCoach && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!resettingPassword) setPasswordModalCoach(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold uppercase tracking-tight">
                  Acceso de entrenador
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {passwordModalCoach.firstName} {passwordModalCoach.lastName}{" "}
                  · {passwordModalCoach.email}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setPasswordModalCoach(null)}
                disabled={resettingPassword !== null}
                className="rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!resetResult ? (
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="coach-custom-temp-password"
                    className={FIELD_LABEL_CLASS}
                  >
                    Nueva clave temporal (opcional)
                  </label>
                  <input
                    id="coach-custom-temp-password"
                    type="text"
                    value={customTempPassword}
                    onChange={(e) => setCustomTempPassword(e.target.value)}
                    placeholder="Deja vacío para generar una automática"
                    autoComplete="new-password"
                    className={`${FIELD_INPUT_CLASS} font-mono`}
                  />
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Si asignas una clave temporal, se cierran sus sesiones
                    activas y al iniciar sesión deberá cambiarla.
                  </p>
                </div>

                {resetError && (
                  <p className="text-xs text-destructive border-l-2 border-destructive pl-3 py-0.5">
                    {resetError}
                  </p>
                )}

                <div className="space-y-2">
                  <Button
                    type="button"
                    disabled={resettingPassword !== null}
                    onClick={() => void handleResetCoachPassword("temp_password")}
                    className="w-full h-10 rounded-full text-xs font-bold uppercase tracking-wider gap-2"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {resettingPassword === "temp_password"
                      ? "Generando clave..."
                      : customTempPassword.trim().length > 0
                        ? "Asignar clave temporal"
                        : "Generar clave temporal"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={resettingPassword !== null}
                    onClick={() => void handleResetCoachPassword("reset_link")}
                    className="w-full h-10 rounded-full text-xs font-semibold gap-2"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    {resettingPassword === "reset_link"
                      ? "Generando enlace..."
                      : "Generar enlace de recuperación"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-brand-accent-border bg-secondary/40 p-3.5 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-brand-accent">
                    {resetResult.mode === "temp_password"
                      ? "Nueva clave temporal (única vez)"
                      : "Enlace de recuperación"}
                  </div>
                  <div className="text-xs font-mono break-all select-all text-foreground">
                    {resetResult.mode === "temp_password"
                      ? resetResult.temporaryPassword
                      : resetResult.resetLink}
                  </div>
                  {resetResult.mode === "temp_password" && (
                    <p className="text-[11px] text-muted-foreground">
                      Guárdala o cópiala ahora: no vuelve a mostrarse. Al
                      ingresar deberá definir una contraseña nueva.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void copyCoachCreds("value")}
                    className="h-10 rounded-full text-xs font-semibold gap-1.5"
                  >
                    {copiedCredsKey === "value" ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedCredsKey === "value"
                      ? "Copiado"
                      : resetResult.mode === "temp_password"
                        ? "Copiar clave"
                        : "Copiar enlace"}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => void copyCoachCreds("msg")}
                    className="h-10 rounded-full text-xs font-bold uppercase tracking-wider gap-1.5"
                  >
                    {copiedCredsKey === "msg" ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedCredsKey === "msg"
                      ? "Mensaje copiado"
                      : "Copiar mensaje"}
                  </Button>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setPasswordModalCoach(null)}
                    className="rounded-full text-xs"
                  >
                    Listo
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {deactivateModalCoach && (() => {
        const modalClients = clientsByCoach[deactivateModalCoach.uid] ?? [];
        const activeModalClientsCount = modalClients.filter(
          (c) => c.active
        ).length;
        const formattedScheduled = deactivateDateTime
          ? new Date(deactivateDateTime).toLocaleString("es-CL", {
              dateStyle: "medium",
              timeStyle: "short",
            })
          : "";

        return (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => {
              if (!submittingDeactivation) setDeactivateModalCoach(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-destructive/30 bg-destructive/10 text-destructive">
                    <AlertTriangle className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-extrabold uppercase tracking-tight">
                      {deactivateStep === "configure"
                        ? "Desactivar entrenador"
                        : "Confirmar acción"}
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {deactivateModalCoach.firstName}{" "}
                      {deactivateModalCoach.lastName} ·{" "}
                      {deactivateModalCoach.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar"
                  disabled={submittingDeactivation}
                  onClick={() => setDeactivateModalCoach(null)}
                  className="rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {deactivateStep === "configure" ? (
                <div className="space-y-4">
                  <SegmentedControl
                    value={deactivateMode}
                    onChange={(val) => {
                      setDeactivateMode(val);
                      setDeactivateError(null);
                    }}
                    options={[
                      { value: "now", label: "Desactivar ahora" },
                      { value: "scheduled", label: "Programar fecha" },
                    ]}
                  />

                  {deactivateMode === "scheduled" && (
                    <div>
                      <label
                        htmlFor="coach-deactivate-at"
                        className={FIELD_LABEL_CLASS}
                      >
                        Fecha y hora de desactivación
                      </label>
                      <input
                        id="coach-deactivate-at"
                        type="datetime-local"
                        value={deactivateDateTime}
                        onChange={(e) => setDeactivateDateTime(e.target.value)}
                        className={FIELD_INPUT_CLASS}
                      />
                      <p className="text-[11px] text-muted-foreground mt-1">
                        La cuenta seguirá operativa hasta ese momento y luego se
                        pausará automáticamente.
                      </p>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="coach-deactivate-reason"
                      className={FIELD_LABEL_CLASS}
                    >
                      Motivo interno (opcional)
                    </label>
                    <input
                      id="coach-deactivate-reason"
                      type="text"
                      maxLength={300}
                      value={deactivateReason}
                      onChange={(e) => setDeactivateReason(e.target.value)}
                      placeholder="Ej: Suscripción finalizada, pausa acordada..."
                      className={FIELD_INPUT_CLASS}
                    />
                  </div>

                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2 text-xs">
                    <div className="font-bold uppercase tracking-wider text-[11px] text-amber-400">
                      Consecuencias de esta acción
                    </div>
                    <ul className="space-y-1.5 text-muted-foreground list-disc pl-4">
                      <li>
                        <strong className="text-foreground">
                          {deactivateModalCoach.firstName}
                        </strong>{" "}
                        perderá el acceso a su panel y se cerrarán sus sesiones
                        activas.
                      </li>
                      <li>
                        <strong className="text-foreground">
                          {activeModalClientsCount} alumno(s) activo(s)
                        </strong>{" "}
                        también quedarán bloqueados temporalmente por depender
                        de este entrenador (verán un mensaje distinto indicando
                        que el servicio del coach está pausado).
                      </li>
                      <li>
                        No se borra ningún dato, plantilla, pizarra ni historial:
                        todo se restaura al reactivar.
                      </li>
                    </ul>
                  </div>

                  {deactivateError && (
                    <p className="text-xs text-destructive border-l-2 border-destructive pl-3 py-0.5">
                      {deactivateError}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setDeactivateModalCoach(null)}
                      className="rounded-full h-10 text-xs"
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      onClick={handleContinueDeactivateStep}
                      className="rounded-full h-10 text-xs font-bold uppercase tracking-wider"
                    >
                      Continuar
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 space-y-2 text-xs">
                    <p className="text-foreground font-semibold">
                      {deactivateMode === "now"
                        ? `¿Estás seguro de desactivar inmediatamente a ${deactivateModalCoach.firstName} ${deactivateModalCoach.lastName}?`
                        : `¿Confirmas programar la desactivación de ${deactivateModalCoach.firstName} ${deactivateModalCoach.lastName} para el ${formattedScheduled}?`}
                    </p>
                    <p className="text-muted-foreground">
                      Impacto directo:{" "}
                      <strong className="text-foreground">1 entrenador</strong>{" "}
                      y{" "}
                      <strong className="text-foreground">
                        {activeModalClientsCount} alumno(s) activo(s)
                      </strong>
                      .
                    </p>
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl border border-border bg-secondary/35 p-3 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={deactivateConfirmedCheck}
                      onChange={(e) => {
                        setDeactivateConfirmedCheck(e.target.checked);
                        setDeactivateError(null);
                      }}
                      className="mt-0.5 h-4 w-4 accent-brand-accent shrink-0"
                    />
                    <span className="text-muted-foreground leading-relaxed">
                      Entiendo las consecuencias y confirmo que deseo{" "}
                      {deactivateMode === "now"
                        ? "desactivar esta cuenta ahora"
                        : "programar esta desactivación"}
                      .
                    </span>
                  </label>

                  {deactivateError && (
                    <p className="text-xs text-destructive border-l-2 border-destructive pl-3 py-0.5">
                      {deactivateError}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submittingDeactivation}
                      onClick={() => {
                        setDeactivateStep("configure");
                        setDeactivateError(null);
                      }}
                      className="rounded-full h-10 text-xs"
                    >
                      Volver
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={
                        submittingDeactivation || !deactivateConfirmedCheck
                      }
                      onClick={() => void handleConfirmDeactivation()}
                      className="rounded-full h-10 text-xs font-bold uppercase tracking-wider gap-1.5"
                    >
                      {submittingDeactivation && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      {submittingDeactivation
                        ? "Procesando..."
                        : deactivateMode === "now"
                          ? "Sí, desactivar"
                          : "Confirmar baja"}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </AppShell>
  );
}
