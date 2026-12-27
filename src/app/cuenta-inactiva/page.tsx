"use client";

import { useRouter } from "next/navigation";
import { PauseCircle, ShieldAlert, UserX } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";

export default function InactiveAccountPage() {
  const { profile, coachBranding, inactiveReason, signOut } = useAuth();
  const router = useRouter();

  const whatsappClean = coachBranding?.whatsappNumber?.replace(/[^\d]/g, "");
  const isCoachAccount = profile?.role === "coach";
  const isClientBlockedByCoach =
    profile?.role === "client" && inactiveReason === "coach_inactive";
  const brandLabel = coachBranding?.brandName || "tu entrenador";

  async function handleExit() {
    await signOut();
    router.replace("/login");
  }

  let title = "CUENTA INACTIVA";
  let description =
    "Tu cuenta personal de alumno se encuentra temporalmente desactivada por tu entrenador. Tu historial de entrenamientos permanece guardado y se restaurará cuando la reactiven.";
  let contactLabel = "Contactar al entrenador por WhatsApp";
  let icon = <UserX className="h-5 w-5 text-destructive" />;
  let iconWrapperClass =
    "bg-destructive/10 border-destructive/25 text-destructive";

  if (isCoachAccount) {
    title = "CUENTA DE ENTRENADOR PAUSADA";
    description =
      "Tu acceso como entrenador y el de tus alumnos se encuentran temporalmente desactivados. Todos tus datos, plantillas, pizarras y el historial de tus alumnos siguen guardados y se restaurarán al reactivar tu suscripción.";
    contactLabel = "Contactar a administración";
    icon = <ShieldAlert className="h-5 w-5 text-destructive" />;
  } else if (isClientBlockedByCoach) {
    title = "SERVICIO DEL ENTRENADOR PAUSADO";
    description = `Tu cuenta personal de alumno sigue activa, pero temporalmente no puedes ingresar porque la cuenta de ${brandLabel} está pausada en la plataforma. No perdiste tu historial ni tus rutinas.`;
    contactLabel = `Escribir a ${brandLabel} por WhatsApp`;
    icon = <PauseCircle className="h-5 w-5 text-amber-400" />;
    iconWrapperClass = "bg-amber-500/10 border-amber-500/30 text-amber-400";
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-6">
        <BrandLogo
          brandName={coachBranding?.brandName || "Diego Fit"}
          logoUrl={coachBranding?.logoUrl}
          size={30}
        />

        <div className="space-y-3">
          <div
            className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${iconWrapperClass}`}
          >
            {icon}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight">
            {title}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {description}
          </p>
          {isCoachAccount && (
            <p className="text-xs text-muted-foreground border-l-2 border-border pl-3">
              Si crees que esto es un error o quieres reactivar tu plan,
              comunícate con el administrador de Diego Fit.
            </p>
          )}
          {isClientBlockedByCoach && (
            <p className="text-xs text-muted-foreground border-l-2 border-amber-500/40 pl-3">
              Esta pausa depende de la cuenta de tu entrenador, no de tu perfil
              de alumno. En cuanto {brandLabel} vuelva a estar activo, podrás
              entrar con normalidad.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2.5 pt-2">
          {!isCoachAccount && whatsappClean && (
            <a
              href={`https://wa.me/${whatsappClean}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg text-xs font-bold uppercase tracking-wider"
            >
              {contactLabel}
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
