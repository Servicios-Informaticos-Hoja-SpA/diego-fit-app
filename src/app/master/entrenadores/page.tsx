"use client";

import { useCallback, useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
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

        {showCreate && (
          <form
            onSubmit={handleCreateCoach}
            className="rounded-2xl border border-border bg-card p-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                required
                placeholder="Nombre *"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="Apellido *"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
              <input
                required
                type="email"
                placeholder="Email *"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
              <input
                placeholder="Nombre de submarca (opcional)"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                className="rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
              <div className="flex items-center justify-between rounded-xl border border-input px-3 py-2">
                <span className="text-xs text-muted-foreground">Color acento</span>
                <input
                  type="color"
                  value={accentHex}
                  onChange={(e) => setAccentHex(e.target.value)}
                  className="h-6 w-6 bg-transparent border-0 cursor-pointer"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={period}
                  onChange={(e) =>
                    setPeriod(e.target.value as CoachSubscriptionPeriod)
                  }
                  className="rounded-xl border border-input bg-secondary px-2.5 py-2 text-xs"
                >
                  <option value="mensual">Mensual</option>
                  <option value="semestral">Semestral</option>
                  <option value="anual">Anual</option>
                </select>
                <input
                  type="date"
                  value={nextDueDate}
                  onChange={(e) => setNextDueDate(e.target.value)}
                  className="rounded-xl border border-input bg-secondary px-2.5 py-2 text-xs"
                />
              </div>
            </div>

            {error && <p className="text-xs text-destructive">{error}</p>}

            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={creating}
                className="rounded-full font-bold uppercase tracking-wider px-6"
              >
                {creating ? "Creando..." : "Crear entrenador"}
              </Button>
            </div>
          </form>
        )}

        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-xs uppercase tracking-widest text-muted-foreground">
              Cargando entrenadores...
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Todavía no hay entrenadores subarrendados registrados.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {data.items.map((coach) => (
                <div
                  key={coach.uid}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold">
                      {coach.firstName} {coach.lastName} ·{" "}
                      <span className="text-muted-foreground font-normal">
                        {coach.branding?.brandName || "Sin submarca"}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {coach.email}
                      {coach.subscription?.nextDueDate && (
                        <span>
                          {" "}
                          · Vencimiento opcional: {coach.subscription.nextDueDate}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1.5 text-xs font-medium">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: coach.active
                            ? "var(--brand-accent)"
                            : "var(--destructive)",
                        }}
                      />
                      {coach.active ? "Activo" : "Inactivo"}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleToggleCoach(coach)}
                      className="text-xs"
                    >
                      {coach.active ? "Desactivar (en cascada)" : "Reactivar"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
