"use client";

import Link from "next/link";
import { ChevronRight, Compass, Play } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useGuidedTour } from "@/components/tour/GuidedTourProvider";
import { TOUR_DEFINITIONS } from "@/components/tour/tourDefinitions";
import { Button } from "@/components/ui/button";

export function TutorialCenterCard() {
  const { profile } = useAuth();
  const { startTour } = useGuidedTour();

  if (!profile) return null;

  const generalTour = TOUR_DEFINITIONS.find(
    (t) => t.featured && t.roles.includes(profile.role)
  );
  const count = TOUR_DEFINITIONS.filter((t) =>
    t.roles.includes(profile.role)
  ).length;

  return (
    <div
      data-tour="coach-tutorials"
      className="rounded-2xl border border-border bg-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="flex items-start gap-3 min-w-0">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent-soft border border-brand-accent-border text-brand-accent">
          <Compass className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-bold">Tutoriales y guías</div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {count} guías interactivas paso a paso para dominar la app.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {generalTour && (
          <Button
            type="button"
            size="sm"
            onClick={() => startTour(generalTour.id)}
            className="rounded-full text-xs font-bold uppercase tracking-wider gap-1.5 h-9 px-4"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Tour general
          </Button>
        )}
        <Link
          href={profile.role === "client" ? "/tutoriales" : "/coach/guias"}
          className="inline-flex h-9 items-center justify-center gap-1 rounded-full border border-border bg-secondary/40 px-4 text-xs font-semibold hover:bg-secondary transition-colors whitespace-nowrap"
        >
          {profile.role === "client" ? "Ver todos" : "Manual y guías"}
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
