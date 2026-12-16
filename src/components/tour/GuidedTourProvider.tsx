"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  TOUR_DEFINITIONS,
  type TourDefinition,
} from "@/components/tour/tourDefinitions";

interface TourContextValue {
  activeTour: TourDefinition | null;
  stepIndex: number;
  startTour: (tourId: string) => void;
  stopTour: () => void;
}

const TourContext = createContext<TourContextValue>({
  activeTour: null,
  stepIndex: 0,
  startTour: () => {},
  stopTour: () => {},
});

export function useGuidedTour() {
  return useContext(TourContext);
}

interface HighlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function GuidedTourProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [activeTour, setActiveTour] = useState<TourDefinition | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<HighlightRect | null>(null);

  const currentStep = activeTour?.steps[stepIndex] ?? null;

  const stopTour = useCallback(() => {
    setActiveTour(null);
    setStepIndex(0);
    setRect(null);
  }, []);

  useEffect(() => {
    if (!activeTour) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") stopTour();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTour, stopTour]);

  const startTour = useCallback(
    (tourId: string) => {
      const found = TOUR_DEFINITIONS.find((t) => t.id === tourId);
      if (!found || found.steps.length === 0) return;
      setActiveTour(found);
      setStepIndex(0);
      if (found.steps[0].route && pathname !== found.steps[0].route) {
        router.push(found.steps[0].route);
      }
    },
    [pathname, router]
  );

  // Navigate when step changes route
  useEffect(() => {
    if (!currentStep?.route) return;
    if (pathname !== currentStep.route) {
      router.push(currentStep.route);
    }
  }, [currentStep, pathname, router]);

  // Measure target element [data-tour="..."]
  useEffect(() => {
    if (!currentStep) {
      setRect(null);
      return;
    }

    let cancelled = false;
    let attempts = 0;

    function measure() {
      if (cancelled || !currentStep) return;
      if (!currentStep.target) {
        setRect(null);
        return;
      }
      const el = document.querySelector(
        `[data-tour="${currentStep.target}"]`
      ) as HTMLElement | null;

      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        const r = el.getBoundingClientRect();
        const pad = 8;
        setRect({
          top: Math.max(4, r.top - pad),
          left: Math.max(4, r.left - pad),
          width: r.width + pad * 2,
          height: r.height + pad * 2,
        });
      } else if (attempts < 15) {
        attempts++;
        setTimeout(measure, 150);
      } else {
        setRect(null);
      }
    }

    const timer = setTimeout(measure, 120);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [currentStep, pathname]);

  const total = activeTour?.steps.length ?? 0;
  const isLast = stepIndex >= total - 1;

  return (
    <TourContext.Provider value={{ activeTour, stepIndex, startTour, stopTour }}>
      {children}

      {activeTour && currentStep && (
        <div className="fixed inset-0 z-[100] pointer-events-auto">
          {/* Backdrop with spotlight cutout */}
          {rect ? (
            <div
              className="fixed rounded-2xl border-2 border-brand-accent pointer-events-none transition-all duration-200"
              style={{
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: rect.height,
                boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.78)",
              }}
            />
          ) : (
            <div className="fixed inset-0 bg-black/78" />
          )}

          {/* Tooltip Card */}
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-3 z-[101]">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-brand-accent">
              <span>{activeTour.title}</span>
              <span className="tabular-metrics">
                Paso {stepIndex + 1} / {total}
              </span>
            </div>

            <h3 className="text-base font-extrabold">{currentStep.title}</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {currentStep.description}
            </p>

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={stopTour}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Cerrar tutorial
              </button>

              <div className="flex items-center gap-2">
                {stepIndex > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                    className="h-8 text-xs rounded-full px-3"
                  >
                    Anterior
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (isLast) stopTour();
                    else setStepIndex((i) => i + 1);
                  }}
                  className="h-8 text-xs font-bold uppercase rounded-full px-4"
                >
                  {isLast ? "Finalizar" : "Siguiente"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </TourContext.Provider>
  );
}
