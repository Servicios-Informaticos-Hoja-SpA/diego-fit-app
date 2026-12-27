"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Layers, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SearchableTemplateOption {
  id: string;
  name: string;
  meta?: string;
  searchText?: string;
}

interface TemplateSearchPickerProps {
  options: SearchableTemplateOption[];
  onSelect: (id: string) => void;
  buttonLabel: string;
  searchPlaceholder?: string;
  emptyLabel?: string;
  maxPreviewItems?: number;
  variant?: "primary" | "outline";
  align?: "left" | "right";
  className?: string;
}

export function TemplateSearchPicker({
  options,
  onSelect,
  buttonLabel,
  searchPlaceholder = "Buscar por nombre...",
  emptyLabel = "Sin coincidencias.",
  maxPreviewItems = 8,
  variant = "primary",
  align = "right",
  className,
}: TemplateSearchPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });

    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const hay = `${opt.name} ${opt.meta ?? ""} ${opt.searchText ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  const visible = filtered.slice(0, maxPreviewItems);

  return (
    <div ref={containerRef} className={cn("relative inline-block", className)}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setQuery("");
        }}
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-full h-9 px-4 text-xs font-bold transition-all whitespace-nowrap cursor-pointer",
          variant === "primary"
            ? "bg-brand-accent text-brand-accent-fg shadow-xs hover:opacity-90"
            : "border border-brand-accent-border bg-brand-accent-soft text-foreground hover:bg-brand-accent hover:text-brand-accent-fg"
        )}
      >
        <Layers className="h-3.5 w-3.5 shrink-0" />
        <span>{buttonLabel}</span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 transition-transform",
            open && "rotate-180"
          )}
        />
      </button>

      {open && (
        <div
          className={cn(
            "absolute z-50 mt-2 w-[310px] sm:w-[340px] rounded-2xl border border-brand-accent-border bg-card shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150",
            align === "right" ? "right-0" : "left-0"
          )}
        >
          <div className="p-2.5 border-b border-border bg-secondary/35">
            <div className="relative flex items-center">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full rounded-xl border border-input bg-card pl-8 pr-8 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-border/70">
            {visible.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                {emptyLabel}
              </div>
            ) : (
              visible.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSelect(opt.id);
                    setOpen(false);
                    setQuery("");
                  }}
                  className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 hover:bg-brand-accent-soft transition-colors group"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-foreground truncate group-hover:text-brand-accent transition-colors">
                      {opt.name}
                    </div>
                    {opt.meta && (
                      <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                        {opt.meta}
                      </div>
                    )}
                  </div>
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-accent/15 text-brand-accent group-hover:bg-brand-accent group-hover:text-brand-accent-fg transition-colors">
                    <Plus className="h-3.5 w-3.5" />
                  </span>
                </button>
              ))
            )}
          </div>

          {filtered.length > visible.length && (
            <div className="px-3.5 py-2 border-t border-border bg-secondary/25 text-[11px] text-muted-foreground text-center">
              Mostrando {visible.length} de {filtered.length} — escribe para filtrar más
            </div>
          )}
        </div>
      )}
    </div>
  );
}
