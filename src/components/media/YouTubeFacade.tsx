"use client";

import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useTheme } from "@/components/theme/ThemeProvider";
import {
  buildYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
} from "@/lib/media/youtube";
import { cn } from "@/lib/utils";

interface BrandMediaPlaceholderProps {
  compact?: boolean;
  className?: string;
}

/**
 * Clean branded placeholder using the coach's custom logo or the Kinetic Arc mark
 * whenever an exercise has no video and no photo assigned.
 */
export function BrandMediaPlaceholder({
  compact = false,
  className,
}: BrandMediaPlaceholderProps) {
  const { brand } = useTheme();
  return (
    <div
      className={cn(
        "flex h-full w-full items-center justify-center bg-secondary/40 select-none",
        className
      )}
    >
      <div className="opacity-70">
        <BrandLogo
          brandName={brand.brandName}
          logoUrl={brand.logoUrl}
          size={compact ? 22 : 40}
          showWordmark={false}
        />
      </div>
    </div>
  );
}

interface YouTubeFacadeProps {
  videoId?: string | null;
  title: string;
  startSec?: number | null;
  endSec?: number | null;
  fallbackMediaUrl?: string | null;
  autoPlayWhenVisible?: boolean;
  className?: string;
}

function shouldRespectDataSaver(): boolean {
  if (typeof window === "undefined") return true;
  const reducedMotion = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean };
  };
  return Boolean(reducedMotion || nav.connection?.saveData);
}

/**
 * Resource-efficient media facade:
 * - Priority: YouTube video > fallbackMediaUrl (photo/GIF) > Brand Logo placeholder.
 * - Renders a lightweight thumbnail by default; mounts iframe only on tap or
 *   when `autoPlayWhenVisible` is true and in viewport.
 */
export function YouTubeFacade({
  videoId,
  title,
  startSec,
  endSec,
  fallbackMediaUrl,
  autoPlayWhenVisible = false,
  className,
}: YouTubeFacadeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [manualPlay, setManualPlay] = useState(false);
  const [inView, setInView] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (!autoPlayWhenVisible || !videoId) return;

    const handleVisibility = () => {
      setTabVisible(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", handleVisibility);

    const observer = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.5 }
    );

    if (containerRef.current) {
      observer.observe(containerRef.current);
    }

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      observer.disconnect();
    };
  }, [autoPlayWhenVisible, videoId]);

  const shouldMountIframe =
    Boolean(videoId) &&
    (manualPlay ||
      (autoPlayWhenVisible && inView && tabVisible && !shouldRespectDataSaver()));

  if (!videoId) {
    if (fallbackMediaUrl && !imgFailed) {
      return (
        <div
          className={cn(
            "relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-secondary",
            className
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={fallbackMediaUrl}
            alt={title}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        </div>
      );
    }

    return (
      <div
        className={cn(
          "aspect-video w-full overflow-hidden rounded-xl border border-border",
          className
        )}
      >
        <BrandMediaPlaceholder />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-black",
        className
      )}
    >
      {shouldMountIframe ? (
        <iframe
          src={buildYouTubeEmbedUrl({
            videoId,
            autoPlay: true,
            muted: true,
            loop: true,
            startSec,
            endSec,
          })}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="h-full w-full border-0"
        />
      ) : (
        <button
          type="button"
          onClick={() => setManualPlay(true)}
          aria-label={`Reproducir video de ${title}`}
          className="group relative h-full w-full text-left"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getYouTubeThumbnailUrl(videoId)}
            alt={title}
            loading="lazy"
            className="h-full w-full object-cover opacity-85 transition-opacity group-hover:opacity-100"
          />
          <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/15">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg shadow-lg transition-transform group-hover:scale-105">
              <Play className="h-5 w-5 fill-current ml-0.5" />
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
