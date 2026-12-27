"use client";

import { Compass, Play } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { useGuidedTour } from "@/components/tour/GuidedTourProvider";
import { TOUR_DEFINITIONS } from "@/components/tour/tourDefinitions";
import { BackButton } from "@/components/ui/BackButton";
import { Button } from "@/components/ui/button";

export default function TutorialsPage() {
  const { profile } = useAuth();
  const { startTour } = useGuidedTour();

  const role = profile?.role ?? "client";
  const backHref = role === "client" ? "/perfil" : "/coach/guias";
  const backLabel = role === "client" ? "Volver al perfil" : "Volver a guías";
  const available = TOUR_DEFINITIONS.filter((t) => t.roles.includes(role));
  const featured = available.filter((t) => t.featured);
  const specific = available.filter((t) => !t.featured);

  return (
    <AppShell allowedRoles={["master", "coach", "client"]}>
      <div className="w-full max-w-3xl mx-auto space-y-6">
        <div className="space-y-3">
          <BackButton label={backLabel} href={backHref} />
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
            TUTORIALES
          </h1>
        </div>

        {/* Featured General Tour */}
        {featured.map((tour) => (
          <div
            key={tour.id}
            className="rounded-2xl border border-brand-accent-border bg-brand-accent-soft p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5 min-w-0">
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-accent text-brand-accent-fg">
                <Compass className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-widest text-brand-accent">
                  Recomendado · {tour.steps.length} pasos
                </div>
                <h2 className="text-base font-extrabold mt-0.5">{tour.title}</h2>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  {tour.subtitle}
                </p>
              </div>
            </div>
            <Button
              type="button"
              onClick={() => startTour(tour.id)}
              className="rounded-full font-bold uppercase tracking-wider text-xs h-10 px-5 gap-1.5 shrink-0"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Iniciar
            </Button>
          </div>
        ))}

        {/* Specific Module Guides */}
        {specific.length > 0 && (
          <div className="space-y-3">
            <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Guías por módulo
            </div>
            <div className="rounded-2xl border border-border bg-card divide-y divide-border overflow-hidden">
              {specific.map((tour) => (
                <div
                  key={tour.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold">{tour.title}</div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {tour.subtitle} · {tour.steps.length}{" "}
                      {tour.steps.length === 1 ? "paso" : "pasos"}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => startTour(tour.id)}
                    className="rounded-full text-xs font-semibold gap-1.5 px-4 h-9 shrink-0"
                  >
                    <Play className="h-3 w-3" />
                    Iniciar guía
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
