"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastVariant = "success" | "error" | "info";

export interface ToastInput {
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
}

interface ToastItem extends Required<Pick<ToastInput, "title" | "variant" | "durationMs">> {
  id: string;
  description?: string;
}

interface ToastContextValue {
  toast: (input: ToastInput) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const MAX_VISIBLE_TOASTS = 4;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismiss = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const toast = useCallback(
    ({ title, description, variant = "success", durationMs }: ToastInput) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const timeout = durationMs ?? (variant === "error" ? 5500 : 4000);

      setItems((prev) => {
        const next = [...prev, { id, title, description, variant, durationMs: timeout }];
        if (next.length > MAX_VISIBLE_TOASTS) {
          const dropped = next.shift();
          if (dropped) {
            const droppedTimer = timersRef.current.get(dropped.id);
            if (droppedTimer !== undefined) {
              window.clearTimeout(droppedTimer);
              timersRef.current.delete(dropped.id);
            }
          }
        }
        return next;
      });

      if (typeof window !== "undefined") {
        const timerId = window.setTimeout(() => {
          dismiss(id);
        }, timeout);
        timersRef.current.set(id, timerId);
      }
    },
    [dismiss]
  );

  const success = useCallback(
    (title: string, description?: string) =>
      toast({ title, description, variant: "success" }),
    [toast]
  );

  const error = useCallback(
    (title: string, description?: string) =>
      toast({ title, description, variant: "error" }),
    [toast]
  );

  const info = useCallback(
    (title: string, description?: string) =>
      toast({ title, description, variant: "info" }),
    [toast]
  );

  const value = useMemo<ToastContextValue>(
    () => ({ toast, success, error, info }),
    [toast, success, error, info]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}

      {/* Floating Toast Viewport */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed z-[90] bottom-24 lg:bottom-5 inset-x-4 sm:left-auto sm:right-5 sm:w-[380px] flex flex-col gap-2.5 pointer-events-none"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {items.map((item) => {
          const isError = item.variant === "error";
          const isInfo = item.variant === "info";

          return (
            <div
              key={item.id}
              role={isError ? "alert" : "status"}
              className={`pointer-events-auto rounded-2xl border bg-card/95 backdrop-blur-md shadow-2xl px-4 py-3.5 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-200 ${
                isError
                  ? "border-destructive/50"
                  : isInfo
                  ? "border-border"
                  : "border-brand-accent-border"
              }`}
            >
              <span className="mt-0.5 shrink-0">
                {isError ? (
                  <AlertCircle className="h-4 w-4 text-destructive" />
                ) : isInfo ? (
                  <Info className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-brand-accent" />
                )}
              </span>

              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-xs font-semibold leading-snug text-foreground">
                  {item.title}
                </p>
                {item.description && (
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {item.description}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Cerrar notificación"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/70 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used inside ToastProvider");
  }
  return ctx;
}
