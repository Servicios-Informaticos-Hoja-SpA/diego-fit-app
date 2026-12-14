"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { ChevronDown, ChevronUp, ExternalLink, Users } from "lucide-react";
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
import { getFirebaseDb } from "@/lib/firebase/client";
import { DEFAULT_ACCENT_HEX } from "@/lib/theme/color-engine";
import type {
  CoachSubscriptionPeriod,
  PaginatedUsersResponse,
  UserDoc,
} from "@/types/user";

export default function MasterCoachesPage() {
  const { profile, getIdToken } = useAuth();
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
  const [accentHex, setAccentHex] = useState(DEFAULT_ACCENT_HEX);
  const [period, setPeriod] = useState<CoachSubscriptionPeriod>("mensual");
  const [nextDueDate, setNextDueDate] = useState("");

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
            accentHex,
          },
          ...(nextDueDate
            ? {
                subscription: {
                  period,
                  nextDueDate,
                },
              }
            : {}),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || "No se pudo crear el entrenador.");
        return;
      }

      setCredsNotice(
        `Entrenador ${payload.user.email} creado · Clave temporal (única vez): ${payload.credentials.temporaryPassword}`
      );
      setFirstName("");
      setLastName("");
      setEmail("");
      setBrandName("");
      setNextDueDate("");
      setShowCreate(false);
      triggerReload();
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleCoach(coach: UserDoc) {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/admin/users/${coach.uid}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ active: !coach.active }),
    });
    if (res.ok) {
      triggerReload();
    }
  }

  return (
    <AppShell allowedRoles={["master"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Subarriendo · Acceso exclusivo Master
            </div>
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight mt-1">
              ENTRENADORES
            </h1>
          </div>
          <Button
            onClick={() => setShowCreate((v) => !v)}
            className="rounded-full font-bold uppercase tracking-wider px-5 h-10"
          >
            {showCreate ? "Cerrar formulario" : "+ Nuevo entrenador"}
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
              title="3. Suscripción / Subarriendo (opcional)"
              description="Referencia interna para tu control de vencimientos."
            >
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
                            <Link
                              href={loginPath}
                              target="_blank"
                              className="inline-flex items-center gap-1 font-mono text-foreground/80 hover:text-brand-accent"
                            >
                              {loginPath}
                              <ExternalLink className="h-3 w-3" />
                            </Link>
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
                                {activeClientsCount}/{coachClients.length}
                              </strong>{" "}
                              activos
                            </span>
                            <span>
                              Entrenamientos registrados:{" "}
                              <strong className="text-foreground">
                                {completedLogs}
                              </strong>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 shrink-0 w-full lg:w-[300px]">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setExpandedCoachId(isExpanded ? null : coach.uid)
                          }
                          className="h-9 w-full rounded-lg text-xs justify-center gap-1.5 whitespace-nowrap"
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
                          variant="outline"
                          size="sm"
                          onClick={() => handleToggleCoach(coach)}
                          className="h-9 w-full rounded-lg text-xs justify-center whitespace-nowrap"
                        >
                          {coach.active ? "Desactivar" : "Reactivar"}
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
    </AppShell>
  );
}
