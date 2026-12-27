"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, type CSSProperties } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { signInWithEmailAndPassword } from "firebase/auth";
import { LogOut } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useTheme } from "@/components/theme/ThemeProvider";
import { BackButton } from "@/components/ui/BackButton";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { computeBrandPalette } from "@/lib/theme/color-engine";
import { loginSchema, type LoginInput } from "@/lib/validations/users";

interface PublicCoachBranding {
  coachId: string;
  brandName: string;
  logoUrl: string | null;
  fallbackInitials?: string | null;
  accentHex: string;
  bio: string;
}

function CoachBrandedLoginContent() {
  const params = useParams<{ coachId: string }>();
  const coachId = params.coachId;
  const router = useRouter();
  const { profile, loading, isAccountActive, signOut } = useAuth();
  const { mode, setBrandIdentity } = useTheme();

  const [brandStatus, setBrandStatus] = useState<"loading" | "ready" | "invalid">(
    "loading"
  );
  const [coachBrand, setCoachBrand] = useState<PublicCoachBranding | null>(
    null
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [didSignInHere, setDidSignInHere] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  useEffect(() => {
    let cancelled = false;
    async function loadBranding() {
      if (!coachId) {
        if (!cancelled) setBrandStatus("invalid");
        return;
      }
      setBrandStatus("loading");
      try {
        const res = await fetch(
          `/api/public/coach-branding/${encodeURIComponent(coachId)}`,
          { cache: "no-store" }
        );
        if (cancelled) return;
        if (!res.ok) {
          setCoachBrand(null);
          setBrandStatus("invalid");
          return;
        }
        const data = (await res.json()) as PublicCoachBranding;
        if (!cancelled) {
          setCoachBrand(data);
          setBrandStatus("ready");
        }
      } catch {
        if (!cancelled) {
          setCoachBrand(null);
          setBrandStatus("invalid");
        }
      }
    }
    void loadBranding();
    return () => {
      cancelled = true;
    };
  }, [coachId]);

  // Apply branding globally only when NOT signed in (so previewing as Master/Coach doesn't overwrite their own saved theme)
  useEffect(() => {
    if (!coachBrand || loading || profile) return;
    setBrandIdentity({
      brandName: coachBrand.brandName,
      logoUrl: coachBrand.logoUrl,
      accentHex: coachBrand.accentHex,
    });
  }, [coachBrand, loading, profile, setBrandIdentity]);

  // Redirect already-signed-in clients or anyone who just signed in on this form.
  // Masters/Coaches already signed in can preview the branded trainer portal directly!
  useEffect(() => {
    if (loading || !profile) return;
    const isStaffPreview =
      !didSignInHere && (profile.role === "master" || profile.role === "coach");
    if (isStaffPreview) return;

    if (!isAccountActive) {
      router.replace("/cuenta-inactiva");
      return;
    }
    if (profile.mustChangePassword || !profile.onboardingCompleted) {
      router.replace("/onboarding");
      return;
    }
    router.replace(profile.role === "client" ? "/hoy" : "/coach");
  }, [loading, profile, isAccountActive, didSignInHere, router]);

  const scopedBrandStyle = useMemo<CSSProperties | undefined>(() => {
    if (!coachBrand) return undefined;
    const pal = computeBrandPalette(coachBrand.accentHex, mode);
    return {
      "--brand-accent": pal.accent,
      "--brand-accent-fg": pal.accentForeground,
      "--brand-accent-soft": pal.accentSoft,
      "--brand-accent-border": pal.accentBorder,
      "--brand-complementary": pal.complementary,
      "--brand-complementary-soft": pal.complementarySoft,
      "--primary": pal.accent,
      "--primary-foreground": pal.accentForeground,
      "--ring": pal.accent,
    } as CSSProperties;
  }, [coachBrand, mode]);

  async function onSubmit(data: LoginInput) {
    setServerError(null);
    try {
      const auth = getFirebaseAuth();
      if (profile) {
        await signOut();
      }
      setDidSignInHere(true);
      await signInWithEmailAndPassword(auth, data.email, data.password);
    } catch (err: unknown) {
      setDidSignInHere(false);
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: string }).code)
          : "";

      if (code === "auth/user-disabled") {
        setServerError(
          "Tu cuenta se encuentra inactiva. Consultá con tu entrenador."
        );
      } else if (
        code === "auth/invalid-credential" ||
        code === "auth/wrong-password" ||
        code === "auth/user-not-found"
      ) {
        setServerError("Email o contraseña incorrectos.");
      } else if (code === "auth/too-many-requests") {
        setServerError(
          "Demasiados intentos fallidos. Esperá unos minutos e intentá de nuevo."
        );
      } else {
        setServerError("No se pudo iniciar sesión. Verificá tu conexión.");
      }
    }
  }

  const isStaffPreview =
    !loading &&
    Boolean(profile) &&
    !didSignInHere &&
    (profile?.role === "master" || profile?.role === "coach");

  if (brandStatus === "loading") {
    return (
      <main className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-xl bg-secondary animate-pulse shrink-0" />
            <div className="space-y-2 flex-1">
              <div className="h-5 w-36 rounded bg-secondary animate-pulse" />
              <div className="h-3 w-48 rounded bg-secondary/70 animate-pulse" />
            </div>
          </div>
          <div className="pt-4 border-t border-border space-y-3">
            <div className="h-10 w-full rounded-xl bg-secondary/60 animate-pulse" />
            <div className="h-10 w-full rounded-xl bg-secondary/60 animate-pulse" />
            <div className="h-11 w-full rounded-full bg-secondary animate-pulse" />
          </div>
        </div>
      </main>
    );
  }

  if (brandStatus === "invalid" || !coachBrand) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-destructive">
              <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
              Enlace no disponible
            </div>
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
              PORTAL NO VÁLIDO
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              El enlace de acceso que abriste no corresponde a un portal activo.
              Verificá la dirección o pedile el enlace correcto a tu entrenador.
            </p>
          </div>
          <div className="pt-2 border-t border-border">
            <Link
              href={isStaffPreview ? "/coach" : "/login"}
              className="inline-flex w-full h-11 items-center justify-center rounded-full border border-border bg-secondary/60 text-xs font-bold uppercase tracking-wider hover:bg-secondary transition-colors"
            >
              {isStaffPreview ? "Volver a mi panel" : "Ir al acceso general"}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main
      style={scopedBrandStyle}
      className="min-h-screen flex flex-col items-center justify-center p-4 bg-background gap-4"
    >
      {isStaffPreview && profile && (
        <div className="w-full max-w-sm rounded-2xl border border-brand-accent-border bg-card px-4 py-3 flex flex-col gap-2.5 shadow-sm">
          <div className="text-xs text-muted-foreground leading-snug">
            <span className="font-bold text-brand-accent uppercase tracking-wider">
              Vista previa del portal
            </span>{" "}
            · Sesión activa como{" "}
            <strong className="text-foreground">
              {profile.firstName} {profile.lastName}
            </strong>
          </div>
          <div className="flex items-center justify-between gap-2">
            <BackButton label="Volver al panel" href="/coach" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void signOut()}
              className="rounded-full h-9 px-3.5 text-xs gap-1.5"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cerrar sesión
            </Button>
          </div>
        </div>
      )}

      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-6">
        <div className="space-y-4">
          {coachBrand.logoUrl ? (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={coachBrand.logoUrl}
                alt={coachBrand.brandName}
                className="h-12 w-12 rounded-xl object-cover border border-border shrink-0"
              />
              <div>
                <div className="font-display text-2xl font-extrabold uppercase tracking-tight leading-none">
                  {coachBrand.brandName}
                </div>
                {coachBrand.bio && (
                  <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                    {coachBrand.bio}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <BrandLogo
                brandName={coachBrand.brandName}
                fallbackInitials={coachBrand.fallbackInitials}
                size={32}
              />
              {coachBrand.bio && (
                <p className="text-xs text-muted-foreground line-clamp-2">
                  {coachBrand.bio}
                </p>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-border">
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
              INICIAR SESIÓN
            </h1>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="email"
              className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Correo electrónico
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              {...register("email")}
              className="w-full rounded-xl border border-input bg-secondary/50 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="nombre@correo.com"
            />
            {errors.email && (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="password"
                className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Contraseña
              </label>
              <Link
                href="/recuperar-contrasena"
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                ¿Olvidaste tu contraseña?
              </Link>
            </div>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              {...register("password")}
              className="w-full rounded-xl border border-input bg-secondary/50 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="••••••••"
            />
            {errors.password && (
              <p className="text-xs text-destructive">
                {errors.password.message}
              </p>
            )}
          </div>

          {serverError && (
            <p className="text-xs text-destructive border-l-2 border-destructive pl-3 py-1">
              {serverError}
            </p>
          )}

          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-full font-bold uppercase tracking-wider h-11"
          >
            {isSubmitting ? "Ingresando..." : "Ingresar"}
          </Button>
        </form>
      </div>
    </main>
  );
}

export default function CoachBrandedLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">
            Cargando acceso...
          </div>
        </div>
      }
    >
      <CoachBrandedLoginContent />
    </Suspense>
  );
}
