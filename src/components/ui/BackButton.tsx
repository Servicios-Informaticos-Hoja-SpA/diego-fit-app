"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

interface BackButtonProps {
  label: string;
  href?: string;
  onClick?: () => void;
  className?: string;
}

const BASE_CLASSES =
  "inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 h-9 text-xs font-semibold text-foreground shadow-xs hover:bg-secondary hover:border-brand-accent/60 transition-colors shrink-0 whitespace-nowrap";

export function BackButton({ label, href, onClick, className }: BackButtonProps) {
  if (href) {
    return (
      <Link href={href} className={cn(BASE_CLASSES, className)}>
        <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(BASE_CLASSES, className)}
    >
      <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </button>
  );
}
