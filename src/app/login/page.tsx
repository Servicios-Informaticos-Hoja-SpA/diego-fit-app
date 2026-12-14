"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { signInWithEmailAndPassword } from "firebase/auth";
import { useAuth } from "@/components/auth/AuthProvider";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { loginSchema, type LoginInput } from "@/lib/validations/users";

export default function LoginPage() {
  const router = useRouter();
  const { profile, loading, isAccountActive } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  useEffect(() => {
    if (loading || !profile) return;
    if (!isAccountActive) {
      router.replace("/cuenta-inactiva");
      return;
    }
    if (profile.mustChangePassword || !profile.onboardingCompleted) {
      router.replace("/onboarding");
      return;
    }
    router.replace(profile.role === "client" ? "/hoy" : "/coach");
  }, [loading, profile, isAccountActive, router]);

  async function onSubmit(data: LoginInput) {
    setServerError(null);
    try {
      const auth = getFirebaseAuth();
      await signInWithEmailAndPassword(auth, data.email, data.password);
    } catch (err: unknown) {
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

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-6">
        <div className="space-y-4">
          <BrandLogo size={30} />
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
              Acceso privado
            </div>
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight mt-1">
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

        <p className="text-xs text-muted-foreground text-center border-t border-border pt-4">
          Plataforma privada por invitación. Si no tenés credenciales, solicitalas
          a tu entrenador.
        </p>
      </div>
    </main>
  );
}
