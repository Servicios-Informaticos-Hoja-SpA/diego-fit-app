"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export function NavigationProgressBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const currentKey = `${pathname}?${searchParams?.toString() ?? ""}`;
  const prevKeyRef = useRef(currentKey);

  const clearTimers = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  // Finish bar smoothly when route actually changes
  useEffect(() => {
    if (prevKeyRef.current === currentKey) return;
    prevKeyRef.current = currentKey;
    clearTimers();
    const raf = window.requestAnimationFrame(() => {
      setProgress(100);
      hideTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 220);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [currentKey]);

  // Start bar immediately on any internal link click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
        return;
      }

      try {
        const nextUrl = new URL(anchor.href, window.location.href);
        if (nextUrl.origin !== window.location.origin) return;
        const nextKey = `${nextUrl.pathname}${nextUrl.search}`;
        const hereKey = `${window.location.pathname}${window.location.search}`;
        if (nextKey === hereKey) return;

        clearTimers();
        setVisible(true);
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          // Offline: flash briefly instead of spinning indefinitely
          setProgress(100);
          hideTimerRef.current = window.setTimeout(() => {
            clearTimers();
            setVisible(false);
            setProgress(0);
          }, 350);
          return;
        }
        setProgress(18);
        timerRef.current = window.setInterval(() => {
          setProgress((prev) => {
            if (prev >= 88) return prev;
            return Math.min(88, prev + Math.max(2, (88 - prev) * 0.16));
          });
        }, 180);

        // Safety timeout so the bar never hangs indefinitely
        hideTimerRef.current = window.setTimeout(() => {
          clearTimers();
          setVisible(false);
          setProgress(0);
        }, 10000);
      } catch {
        // Ignore malformed URLs
      }
    }

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      clearTimers();
    };
  }, []);

  if (!visible && progress === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 inset-x-0 z-[100] h-[3px] pointer-events-none bg-transparent"
    >
      <div
        className="h-full bg-brand-accent transition-[width,opacity] duration-200 ease-out shadow-[0_0_8px_var(--brand-accent)]"
        style={{
          width: `${progress}%`,
          opacity: visible ? 1 : 0,
        }}
      />
    </div>
  );
}
