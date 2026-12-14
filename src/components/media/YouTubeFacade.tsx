"use client";

import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import {
  buildYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
} from "@/lib/media/youtube";
import { cn } from "@/lib/utils";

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
 * Resource-efficient YouTube video facade:
 * - Renders a lightweight thumbnail (~15KB) by default (zero iframe cost).
 * - Only mounts a single youtube-nocookie iframe when clicked OR when
 *   `autoPlayWhenVisible` is true, element is in viewport, tab is visible,
 *   and data-saver / reduced-motion are off.
 * - Priority: YouTube video > fallbackMediaUrl (API GIF/image) > clean placeholder.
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
    if (fallbackMediaUrl) {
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
            className="h-full w-full object-cover"
          />
        </div>
      );
    }

    return (
      <div
        className={cn(
          "flex aspect-video w-full items-center justify-center rounded-xl border border-border bg-secondary/40 text-xs uppercase tracking-widest text-muted-foreground",
          className
        )}
      >
        Sin video asignado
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
