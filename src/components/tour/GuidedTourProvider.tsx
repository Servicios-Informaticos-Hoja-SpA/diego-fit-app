"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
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

function computeRect(el: HTMLElement): HighlightRect {
  const r = el.getBoundingClientRect();
  const pad = 8;
  return {
    top: Math.max(4, r.top - pad),
    left: Math.max(4, r.left - pad),
    width: Math.max(0, r.width + pad * 2),
    height: Math.max(0, r.height + pad * 2),
  };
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
  const [isStepping, setIsStepping] = useState(false);

  const currentStep = activeTour?.steps[stepIndex] ?? null;
  const scrolledForStepRef = useRef<string | null>(null);

  const stopTour = useCallback(() => {
    setActiveTour(null);
    setStepIndex(0);
    setRect(null);
    scrolledForStepRef.current = null;
  }, []);

  const startTour = useCallback(
    (tourId: string) => {
      const found = TOUR_DEFINITIONS.find((t) => t.id === tourId);
      if (!found || found.steps.length === 0) return;
      scrolledForStepRef.current = null;
      setRect(null);
      setActiveTour(found);
      setStepIndex(0);
      if (found.steps[0].route && pathname !== found.steps[0].route) {
        router.push(found.steps[0].route);
      }
    },
    [pathname, router]
  );

  // Keyboard navigation: Escape to close, Left/Right arrows to step
  useEffect(() => {
    if (!activeTour) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        stopTour();
      } else if (e.key === "ArrowRight") {
        setStepIndex((i) => Math.min(activeTour!.steps.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        setStepIndex((i) => Math.max(0, i - 1));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTour, stopTour]);

  // Navigate immediately when a step belongs to a different route
  useEffect(() => {
    if (!currentStep?.route) return;
    if (pathname !== currentStep.route) {
      router.push(currentStep.route);
    }
  }, [currentStep, pathname, router]);

  // Fast, jitter-free target measurement:
  // - Uses MutationObserver + rAF so spotlight attaches the instant the element mounts.
  // - Calls scrollIntoView ONLY ONCE per step (instant, no smooth feedback loop!).
  // - On scroll/resize, updates rect via rAF with zero transition lag.
  useEffect(() => {
    if (!currentStep) return;

    const targetSelector = currentStep.target
      ? `[data-tour="${currentStep.target}"]`
      : null;

    if (!targetSelector || pathname !== currentStep.route) {
      const clearRaf = window.requestAnimationFrame(() => setRect(null));
      return () => window.cancelAnimationFrame(clearRaf);
    }

    const stepKey = `${activeTour?.id ?? ""}:${currentStep.id}`;
    let cancelled = false;
    let rafId = 0;
    let observer: MutationObserver | null = null;
    let activeEl: HTMLElement | null = null;

    const updateRectOnly = () => {
      if (cancelled || !activeEl) return;
      if (!document.body.contains(activeEl)) {
        activeEl = null;
        setRect(null);
        return;
      }
      setRect(computeRect(activeEl));
    };

    const attachToElement = (el: HTMLElement) => {
      activeEl = el;
      // Scroll into view ONCE per step using instant positioning so it never fights user or lags
      if (scrolledForStepRef.current !== stepKey) {
        scrolledForStepRef.current = stepKey;
        const r = el.getBoundingClientRect();
        const isInView =
          r.top >= 16 && r.bottom <= window.innerHeight - 16;
        if (!isInView) {
          el.scrollIntoView({ behavior: "auto", block: "center" });
        }
      }
      setIsStepping(true);
      setRect(computeRect(el));
      window.setTimeout(() => {
        if (!cancelled) setIsStepping(false);
      }, 180);
    };

    const findAndAttach = () => {
      if (cancelled) return false;
      const el = document.querySelector(targetSelector) as HTMLElement | null;
      if (el) {
        attachToElement(el);
        return true;
      }
      return false;
    };

    const initialFound = findAndAttach();
    if (!initialFound) {
      setRect(null);
      observer = new MutationObserver(() => {
        if (findAndAttach() && observer) {
          observer.disconnect();
          observer = null;
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }

    const onViewportChange = () => {
      if (!activeEl) {
        findAndAttach();
        return;
      }
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(updateRectOnly);
    };

    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (observer) observer.disconnect();
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [activeTour?.id, currentStep, pathname]);

  const total = activeTour?.steps.length ?? 0;
  const isLast = stepIndex >= total - 1;
  const isNavigating = Boolean(currentStep?.route && pathname !== currentStep.route);

  return (
    <TourContext.Provider value={{ activeTour, stepIndex, startTour, stopTour }}>
      {children}

      {activeTour && currentStep && (
        <div className="fixed inset-0 z-[100] pointer-events-none">
          {/* Dimmed backdrop with instant spotlight cutout */}
          {rect && !isNavigating ? (
            <div
              className={`fixed rounded-2xl border-2 border-brand-accent pointer-events-none ${
                isStepping ? "transition-all duration-150 ease-out" : ""
              }`}
              style={{
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: rect.height,
                boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.72)",
              }}
            />
          ) : (
            <div className="fixed inset-0 bg-black/68 pointer-events-none" />
          )}

          {/* Crisp Floating Tooltip Card */}
          <div className="pointer-events-auto fixed bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md rounded-2xl border border-brand-accent-border bg-card/95 backdrop-blur-md p-5 shadow-2xl space-y-3 z-[101]">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-brand-accent">
              <span className="truncate pr-2">{activeTour.title}</span>
              <span className="tabular-metrics shrink-0">
                Paso {stepIndex + 1} / {total}
              </span>
            </div>

            <div className="space-y-1">
              <h3 className="text-base font-extrabold leading-snug">
                {currentStep.title}
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {isNavigating
                  ? "Abriendo sección..."
                  : currentStep.description}
              </p>
            </div>

            {/* Subtle step progress bar */}
            <div className="h-1 w-full rounded-full bg-secondary overflow-hidden">
              <div
                className="h-full bg-brand-accent transition-[width] duration-150 ease-out"
                style={{ width: `${((stepIndex + 1) / total) * 100}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={stopTour}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Cerrar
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
