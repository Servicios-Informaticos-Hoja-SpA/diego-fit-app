"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";

export default function InactiveAccountPage() {
  const { coachBranding, signOut } = useAuth();
  const router = useRouter();

  const whatsappClean = coachBranding?.whatsappNumber?.replace(/[^\d]/g, "");

  async function handleExit() {
    await signOut();
    router.replace("/login");
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-6">
        <BrandLogo
          brandName={coachBranding?.brandName || "Diego Fit"}
          logoUrl={coachBranding?.logoUrl}
          size={30}
        />

        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-destructive">
            <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
            Acceso restringido
          </div>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
            CUENTA INACTIVA
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Tu acceso a la plataforma se encuentra temporalmente desactivado. Tu
            historial de entrenamientos permanece guardado y se restaurará al
            reactivar tu cuenta.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 pt-2">
          {whatsappClean && (
            <a
              href={`https://wa.me/${whatsappClean}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg text-xs font-bold uppercase tracking-wider"
            >
              Contactar al entrenador por WhatsApp
            </a>
          )}
          <Button
            variant="outline"
            onClick={handleExit}
            className="w-full rounded-full h-11 text-xs font-semibold uppercase tracking-wider"
          >
            Cerrar sesión
          </Button>
        </div>
      </div>
    </main>
  );
}
