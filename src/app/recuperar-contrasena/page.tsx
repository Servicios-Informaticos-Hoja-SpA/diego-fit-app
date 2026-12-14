"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { sendPasswordResetEmail } from "firebase/auth";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { resetPasswordRequestSchema } from "@/lib/validations/users";

export default function ResetPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<{ email: string }>({
    resolver: zodResolver(resetPasswordRequestSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(data: { email: string }) {
    setError(null);
    try {
      const auth = getFirebaseAuth();
      await sendPasswordResetEmail(auth, data.email);
      // Always display neutral confirmation to avoid user-enumeration
      setSent(true);
    } catch {
      setError("No se pudo procesar la solicitud. Intentá nuevamente.");
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-6">
        <div className="space-y-4">
          <BrandLogo size={28} />
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Recuperación de acceso
            </div>
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight mt-1">
              RESTABLECER CLAVE
            </h1>
          </div>
        </div>

        {sent ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground leading-relaxed">
              Si el correo está registrado en la plataforma, recibirás un enlace
              para establecer una nueva contraseña en los próximos minutos.
            </p>
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg h-10 text-xs font-bold uppercase tracking-wider"
            >
              Volver al inicio de sesión
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="email"
                className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Correo registrado
              </label>
              <input
                id="email"
                type="email"
                {...register("email")}
                className="w-full rounded-xl border border-input bg-secondary/50 px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="nombre@correo.com"
              />
              {errors.email && (
                <p className="text-xs text-destructive">{errors.email.message}</p>
              )}
            </div>

            {error && (
              <p className="text-xs text-destructive border-l-2 border-destructive pl-3">
                {error}
              </p>
            )}

            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-full font-bold uppercase tracking-wider h-11"
            >
              {isSubmitting ? "Enviando..." : "Enviar enlace"}
            </Button>

            <div className="text-center">
              <Link
                href="/login"
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                ← Volver al inicio de sesión
              </Link>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
