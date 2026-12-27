"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { updatePassword } from "firebase/auth";
import { doc, updateDoc } from "firebase/firestore";
import { useAuth } from "@/components/auth/AuthProvider";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useTheme } from "@/components/theme/ThemeProvider";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth, getFirebaseDb } from "@/lib/firebase/client";
import { DEFAULT_ACCENT_HEX } from "@/lib/theme/color-engine";

const CLIENT_TOUR_STEPS = [
  {
    title: "1 · Programación semanal (Hoy)",
    body: "Cada lunes a las 00:00 se habilita tu semana actual. Puedes tocar cualquier día de la barra semanal para revisar o completar tus sesiones.",
  },
  {
    title: "2 · Dos vistas al entrenar",
    body: "Durante tu sesión puedes alternar entre 'Ejercicio actual' (paso a paso) y 'Rutina completa', registrando pesos reales y usando el cronómetro de descanso en ambas.",
  },
  {
    title: "3 · Confirmación e historial",
    body: "Al finalizar revisarás el resumen antes de cerrar definitivamente. Una vez cerrada, puedes agregar notas o consultar tu calendario mensual y récords personales.",
  },
  {
    title: "4 · Entrenamiento presencial y offline",
    body: "Si entrenas en vivo con tu entrenador, él puede registrar tus cargas bloqueando tu sesión para evitar duplicados. Además puedes entrenar sin señal con sincronización automática.",
  },
];

const COACH_TOUR_STEPS = [
  {
    title: "1 · Gestión de alumnos y pagos",
    body: "Crea alumnos con clave temporal o enlace de acceso, controla su estado activo/inactivo y configura recordatorios de pago opcionales.",
  },
  {
    title: "2 · Biblioteca y pizarras tácticas",
    body: "Combina el catálogo global en español con tus ejercicios propios, videos de YouTube y pizarras tácticas animadas de cancha.",
  },
  {
    title: "3 · Planificador reutilizable",
    body: "Arma semanas futuras por adelantado (tus alumnos solo ven la semana vigente) y reutiliza bloques, rutinas, días o semanas completas.",
  },
  {
    title: "4 · Modo presencial y reportes",
    body: "Desde tu celular puedes dirigir sesiones en vivo registrando cargas por el alumno, y desde PC exportar reportes a PDF o Excel.",
  },
];

export default function OnboardingPage() {
  const { profile, loading, isAccountActive, refreshProfile } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!profile) {
      router.replace("/login");
      return;
    }
    if (!isAccountActive) {
      router.replace("/cuenta-inactiva");
      return;
    }
    if (!profile.mustChangePassword && profile.onboardingCompleted) {
      router.replace(profile.role === "client" ? "/hoy" : "/coach");
    }
  }, [loading, profile, isAccountActive, router]);

  if (
    loading ||
    !profile ||
    !isAccountActive ||
    (!profile.mustChangePassword && profile.onboardingCompleted)
  ) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-xs uppercase tracking-widest text-muted-foreground">
          Preparando perfil...
        </div>
      </div>
    );
  }

  return (
    <OnboardingFlow
      key={profile.uid}
      profile={profile}
      refreshProfile={refreshProfile}
    />
  );
}

function OnboardingFlow({
  profile,
  refreshProfile,
}: {
  profile: NonNullable<ReturnType<typeof useAuth>["profile"]>;
  refreshProfile: () => Promise<void>;
}) {
  const { setAccentHex, setBrandIdentity } = useTheme();
  const router = useRouter();

  const [step, setStep] = useState<"password" | "profile" | "tour">(
    profile.mustChangePassword ? "password" : "profile"
  );
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [heightCm, setHeightCm] = useState(
    profile.clientProfile?.heightCm ? String(profile.clientProfile.heightCm) : ""
  );
  const [weightKg, setWeightKg] = useState(
    profile.clientProfile?.initialWeightKg
      ? String(profile.clientProfile.initialWeightKg)
      : ""
  );
  const [brandName, setBrandName] = useState(
    profile.branding?.brandName ||
      `${profile.firstName} ${profile.lastName}`.trim()
  );
  const [accentHex, setLocalAccent] = useState(
    profile.branding?.accentHex || DEFAULT_ACCENT_HEX
  );
  const [tourIndex, setTourIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isClient = profile.role === "client";
  const tourSteps = isClient ? CLIENT_TOUR_STEPS : COACH_TOUR_STEPS;

  async function handlePasswordStep(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setSaving(true);
    try {
      const user = getFirebaseAuth().currentUser;
      if (!user) throw new Error("No active session");
      await updatePassword(user, newPassword);
      // Refresh ID token after password change so Firestore write uses fresh credentials
      await user.getIdToken(true);
      await updateDoc(doc(getFirebaseDb(), "users", user.uid), {
        mustChangePassword: false,
        updatedAt: new Date().toISOString(),
      });
      await refreshProfile();
      if (profile.onboardingCompleted) {
        router.replace(isClient ? "/hoy" : "/coach");
      } else {
        setStep("profile");
      }
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: string }).code)
          : "";
      if (code === "auth/requires-recent-login") {
        setError(
          "Tu sesión lleva demasiado tiempo abierta. Cierra sesión, vuelve a entrar con tu clave temporal e inténtalo de nuevo."
        );
      } else if (code === "auth/weak-password") {
        setError(
          "La contraseña es muy débil. Usa al menos 8 caracteres combinando letras y números."
        );
      } else {
        setError(
          "No se pudo actualizar la contraseña. Cierra sesión e ingresa nuevamente."
        );
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleProfileStep(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const db = getFirebaseDb();
      const nowIso = new Date().toISOString();
      if (isClient) {
        await updateDoc(doc(db, "users", profile!.uid), {
          phone: phone.trim() || null,
          clientProfile: {
            ...(profile!.clientProfile ?? {}),
            heightCm: heightCm ? Number(heightCm) : null,
            initialWeightKg: weightKg ? Number(weightKg) : null,
          },
          updatedAt: nowIso,
        });
      } else {
        const finalBrandName =
          brandName.trim() || `${profile!.firstName} ${profile!.lastName}`.trim();
        await updateDoc(doc(db, "users", profile!.uid), {
          phone: phone.trim() || null,
          branding: {
            ...(profile!.branding ?? {}),
            brandName: finalBrandName,
            accentHex,
            whatsappNumber: phone.trim(),
          },
          updatedAt: nowIso,
        });
        setBrandIdentity({ brandName: finalBrandName, accentHex });
      }
      setStep("tour");
    } catch {
      setError("No se pudieron guardar tus datos iniciales.");
    } finally {
      setSaving(false);
    }
  }

  async function handleFinishOnboarding() {
    setSaving(true);
    try {
      await updateDoc(doc(getFirebaseDb(), "users", profile!.uid), {
        onboardingCompleted: true,
        tourCompleted: true,
        updatedAt: new Date().toISOString(),
      });
      await refreshProfile();
      router.replace(isClient ? "/hoy" : "/coach");
    } catch {
      setError("Error al finalizar la configuración inicial.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <BrandLogo size={26} />
          <span className="text-xs uppercase tracking-widest text-muted-foreground tabular-metrics">
            {step === "password"
              ? "Paso 1 / 3"
              : step === "profile"
              ? "Datos iniciales"
              : `Recorrido ${tourIndex + 1} / ${tourSteps.length}`}
          </span>
        </div>

        {step === "password" && (
          <form onSubmit={handlePasswordStep} className="space-y-4">
            <div>
              <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
                ACTUALIZA TU CONTRASEÑA
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                Ingresaste con una clave temporal. Define tu contraseña personal
                para continuar.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Nueva contraseña
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-input bg-secondary/50 px-3.5 py-2.5 text-sm"
                placeholder="Mínimo 8 caracteres"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Confirmar contraseña
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-input bg-secondary/50 px-3.5 py-2.5 text-sm"
                placeholder="Repetí tu contraseña"
              />
            </div>

            {error && <p className="text-xs text-destructive">{error}</p>}

            <Button
              type="submit"
              disabled={saving}
              className="w-full rounded-full h-11 font-bold uppercase tracking-wider"
            >
              {saving ? "Guardando..." : "Guardar y continuar"}
            </Button>
          </form>
        )}

        {step === "profile" && (
          <form onSubmit={handleProfileStep} className="space-y-4">
            <div>
              <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
                {isClient ? "DATOS INICIALES" : "CONFIGURA TU SUBMARCA"}
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                {isClient
                  ? "Completa estos datos opcionales para personalizar tus registros."
                  : "Tus alumnos verán este nombre y color de marca al iniciar sesión."}
              </p>
            </div>

            {!isClient && (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Nombre de tu marca
                  </label>
                  <input
                    type="text"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    className="w-full rounded-xl border border-input bg-secondary/50 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="flex items-center justify-between border border-border rounded-xl p-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Color acento principal
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={accentHex}
                      onChange={(e) => {
                        setLocalAccent(e.target.value);
                        setAccentHex(e.target.value);
                      }}
                      className="h-7 w-7 cursor-pointer bg-transparent border-0"
                    />
                    <span className="text-xs font-mono tabular-metrics">
                      {accentHex.toUpperCase()}
                    </span>
                  </div>
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Teléfono / WhatsApp (opcional)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+56 9 1234 5678"
                className="w-full rounded-xl border border-input bg-secondary/50 px-3.5 py-2.5 text-sm"
              />
            </div>

            {isClient && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Altura (cm)
                  </label>
                  <input
                    type="number"
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    placeholder="175"
                    className="w-full rounded-xl border border-input bg-secondary/50 px-3.5 py-2.5 text-sm tabular-metrics"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Peso actual (kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    placeholder="72.5"
                    className="w-full rounded-xl border border-input bg-secondary/50 px-3.5 py-2.5 text-sm tabular-metrics"
                  />
                </div>
              </div>
            )}

            {error && <p className="text-xs text-destructive">{error}</p>}

            <Button
              type="submit"
              disabled={saving}
              className="w-full rounded-full h-11 font-bold uppercase tracking-wider"
            >
              {saving ? "Guardando..." : "Continuar al recorrido"}
            </Button>
          </form>
        )}

        {step === "tour" && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-widest text-brand-accent">
                Recorrido guiado
              </div>
              <h1 className="font-display text-2xl font-extrabold uppercase tracking-tight">
                {tourSteps[tourIndex].title}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {tourSteps[tourIndex].body}
              </p>
            </div>

            {/* Progress Bars */}
            <div className="grid grid-cols-4 gap-1.5">
              {tourSteps.map((_, idx) => (
                <div
                  key={idx}
                  className="h-1 rounded-full transition-colors"
                  style={{
                    backgroundColor:
                      idx <= tourIndex
                        ? "var(--brand-accent)"
                        : "var(--border)",
                  }}
                />
              ))}
            </div>

            {error && <p className="text-xs text-destructive">{error}</p>}

            <div className="flex items-center justify-between gap-3">
              <Button
                variant="outline"
                disabled={tourIndex === 0}
                onClick={() => setTourIndex((i) => Math.max(0, i - 1))}
                className="rounded-full px-5"
              >
                Anterior
              </Button>

              {tourIndex < tourSteps.length - 1 ? (
                <Button
                  onClick={() => setTourIndex((i) => i + 1)}
                  className="rounded-full px-6 font-bold uppercase tracking-wider"
                >
                  Siguiente
                </Button>
              ) : (
                <Button
                  disabled={saving}
                  onClick={handleFinishOnboarding}
                  className="rounded-full px-6 font-bold uppercase tracking-wider"
                >
                  {saving ? "Entrando..." : "Comenzar"}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
