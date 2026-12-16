"use client";

import { Compass } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useGuidedTour } from "@/components/tour/GuidedTourProvider";
import { TOUR_DEFINITIONS } from "@/components/tour/tourDefinitions";
import { Button } from "@/components/ui/button";

export function TutorialCenterCard() {
  const { profile } = useAuth();
  const { startTour } = useGuidedTour();

  if (!profile) return null;

  const available = TOUR_DEFINITIONS.filter((t) =>
    t.roles.includes(profile.role)
  );

  return (
    <div
      data-tour="coach-tutorials"
      className="rounded-2xl border border-border bg-card p-5 space-y-4"
    >
      <div>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-brand-accent">
          <Compass className="h-3.5 w-3.5" />
          Tutoriales guiados
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          Elige una guía paso a paso. Te llevará a la pantalla correspondiente y
          destacará cada botón.
        </p>
      </div>

      <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
        {available.map((tour) => (
          <div
            key={tour.id}
            className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-secondary/20"
          >
            <div className="min-w-0">
              <div className="text-sm font-bold">{tour.title}</div>
              <div className="text-xs text-muted-foreground">
                {tour.subtitle}
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => startTour(tour.id)}
              className="rounded-full text-xs font-semibold shrink-0 px-4 h-8"
            >
              Iniciar guía
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
