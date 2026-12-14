"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface FormDrawerProps {
  open: boolean;
  onClose: () => void;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  size?: "md" | "lg";
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Athletic-editorial slide-over drawer (desktop) / full-height sheet (mobile)
 * with sticky header, scrollable body, sticky footer, and PWA safe-area insets.
 */
export function FormDrawer({
  open,
  onClose,
  eyebrow,
  title,
  subtitle,
  size = "md",
  footer,
  children,
}: FormDrawerProps) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex justify-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          "w-full h-full bg-card border-l border-border flex flex-col shadow-2xl",
          size === "lg" ? "max-w-2xl" : "max-w-lg"
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div
          className="px-5 sm:px-6 pb-4 border-b border-border flex items-start justify-between gap-4 shrink-0 bg-card"
          style={{ paddingTop: "calc(env(safe-area-inset-top) + 1.15rem)" }}
        >
          <div className="min-w-0">
            {eyebrow && (
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-accent shrink-0" />
                <span>{eyebrow}</span>
              </div>
            )}
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight mt-0.5 leading-none">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
          {children}
        </div>

        {/* Sticky Footer */}
        {footer && (
          <div
            className="px-5 sm:px-6 pt-3.5 border-t border-border bg-card/95 backdrop-blur-md shrink-0"
            style={{
              paddingBottom: "calc(env(safe-area-inset-bottom) + 0.9rem)",
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

interface FormSectionProps {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}

export function FormSection({
  title,
  description,
  children,
  className,
}: FormSectionProps) {
  return (
    <section className={cn("space-y-3.5", className)}>
      <div className="border-b border-border/70 pb-2">
        <div className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
          {title}
        </div>
        {description && (
          <p className="text-xs text-muted-foreground/90 mt-0.5">
            {description}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: Array<SegmentedOption<T>>;
  className?: string;
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      className={cn(
        "grid p-1 rounded-xl bg-secondary/70 border border-border gap-1",
        className
      )}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              "py-2 px-2.5 rounded-lg text-xs font-semibold transition-all text-center truncate",
              active
                ? "bg-card text-foreground shadow-xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export const FIELD_INPUT_CLASS =
  "w-full rounded-xl border border-input bg-secondary/40 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 transition-colors focus:outline-none focus:bg-secondary/70 focus:border-brand-accent/70 focus:ring-2 focus:ring-brand-accent/20";

export const FIELD_LABEL_CLASS =
  "block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5";
