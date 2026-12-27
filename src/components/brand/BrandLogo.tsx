import { cn } from "@/lib/utils";

interface BrandLogoProps {
  brandName?: string;
  logoUrl?: string | null;
  fallbackInitials?: string | null;
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

/**
 * Kinetic Arc (3A) — Abstract athletic motion mark.
 * Automatically adapts to --brand-accent and --foreground, or renders a coach's
 * custom white-label logo URL when configured.
 */
export function BrandMark({
  size = 28,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <circle cx="43" cy="14" r="5.5" fill="var(--brand-accent)" />
      <path
        d="M14 48C17 31 28 22 47 22C36 28 31 37 30 50H19C20 42 23 36 28 31C22 35 18 41 14 48Z"
        fill="currentColor"
      />
      <path d="M35 38L49 50H39L32 42L35 38Z" fill="var(--brand-accent)" />
    </svg>
  );
}

export function BrandLogo({
  brandName = "Diego Fit",
  logoUrl,
  fallbackInitials,
  size = 28,
  showWordmark = true,
  className,
}: BrandLogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt={brandName}
          width={size}
          height={size}
          className="rounded-lg object-cover shrink-0"
          style={{ width: size, height: size }}
        />
      ) : fallbackInitials ? (
        <span
          className="inline-flex items-center justify-center rounded-lg bg-brand-accent text-brand-accent-fg font-display font-extrabold uppercase leading-none shrink-0"
          style={{
            width: size,
            height: size,
            fontSize: Math.max(11, Math.round(size * 0.46)),
          }}
        >
          {fallbackInitials.slice(0, 2).toUpperCase()}
        </span>
      ) : (
        <BrandMark size={size} />
      )}
      {showWordmark && (
        <span className="font-display text-lg font-extrabold uppercase tracking-tight leading-none text-foreground">
          {brandName}
        </span>
      )}
    </div>
  );
}
