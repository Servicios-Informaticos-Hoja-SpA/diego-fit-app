"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Pencil,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { TacticalBoardCanvas } from "@/components/tactical/TacticalBoardCanvas";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SPORT_CONFIG, type TacticalBoardDoc } from "@/types/tactical";

interface TacticalBoardViewerModalProps {
  board: TacticalBoardDoc;
  onClose: () => void;
  onAssign?: (board: TacticalBoardDoc) => void;
  onEdit?: (board: TacticalBoardDoc) => void;
  onDelete?: (boardId: string) => void;
  initialFullscreen?: boolean;
}

export function TacticalBoardViewerModal({
  board,
  onClose,
  onAssign,
  onEdit,
  onDelete,
  initialFullscreen = false,
}: TacticalBoardViewerModalProps) {
  const bSport = SPORT_CONFIG[board.sport ?? "football"];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(initialFullscreen);
  const [isMobileLandscape, setIsMobileLandscape] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hasActions = Boolean(onAssign || onEdit || onDelete);

  const isImmersive = isFullscreen || isMobileLandscape;

  // Detect mobile landscape orientation reliably
  useEffect(() => {
    const mq = window.matchMedia(
      "(orientation: landscape) and (max-height: 540px) and (max-width: 1023px)"
    );
    const update = () => setIsMobileLandscape(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Keep local state in sync with native browser Fullscreen API
  useEffect(() => {
    const onFsChange = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as Document & { webkitFullscreenElement?: Element | null })
          .webkitFullscreenElement;
      setIsFullscreen(Boolean(fsEl));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
    };
  }, []);

  // Exit native fullscreen cleanly on unmount if active
  useEffect(() => {
    return () => {
      const docWithWebkit = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void>;
      };
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      } else if (
        docWithWebkit.webkitFullscreenElement &&
        docWithWebkit.webkitExitFullscreen
      ) {
        void docWithWebkit.webkitExitFullscreen().catch(() => {});
      }
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current as
      | (HTMLDivElement & {
          webkitRequestFullscreen?: () => Promise<void>;
        })
      | null;
    const docWithWebkit = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void>;
    };

    const currentlyNativeFs = Boolean(
      document.fullscreenElement || docWithWebkit.webkitFullscreenElement
    );

    if (currentlyNativeFs || isFullscreen) {
      if (document.fullscreenElement && document.exitFullscreen) {
        try {
          await document.exitFullscreen();
        } catch {
          // Ignore exit rejection
        }
      } else if (
        docWithWebkit.webkitFullscreenElement &&
        docWithWebkit.webkitExitFullscreen
      ) {
        try {
          await docWithWebkit.webkitExitFullscreen();
        } catch {
          // Ignore exit rejection
        }
      }
      setIsFullscreen(false);
      return;
    }

    // Try real browser Fullscreen API (hides mobile Chrome address bar!)
    if (el?.requestFullscreen) {
      try {
        await el.requestFullscreen();
        setIsFullscreen(true);
        return;
      } catch {
        // Fall through to CSS fullscreen fallback (e.g. iOS Safari)
      }
    } else if (el?.webkitRequestFullscreen) {
      try {
        await el.webkitRequestFullscreen();
        setIsFullscreen(true);
        return;
      } catch {
        // Fall through to CSS fullscreen fallback
      }
    }
    setIsFullscreen(true);
  }, [isFullscreen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isFullscreen && !initialFullscreen) {
          void toggleFullscreen();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, isFullscreen, initialFullscreen, toggleFullscreen]);

  // Lock body scroll while viewer is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return createPortal(
    <div
      ref={containerRef}
      className={cn(
        "fixed inset-0 z-[100] flex items-center justify-center",
        isImmersive
          ? "bg-black p-0 overflow-hidden"
          : "bg-black/80 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
      )}
      onClick={() => {
        if (!isImmersive) onClose();
      }}
    >
      {/* Immersive / Fullscreen Pitch View with floating collapsible overlay controls */}
      {isImmersive ? (
        <div className="relative w-full h-[100dvh] flex items-center justify-center overflow-hidden bg-black tactical-immersive-fit">
          {/* Unobstructed Pitch taking 100% of available space */}
          <div className="w-full h-full flex items-center justify-center px-1 py-1 sm:px-2 sm:py-2">
            <div className="w-full flex items-center justify-center">
              <TacticalBoardCanvas
                title={board.title}
                sport={board.sport}
                pitchType={board.pitchType}
                steps={board.steps}
                durationPerStepMs={board.durationPerStepMs}
                editable={false}
                immersiveOverlay
                controlsHidden={!controlsVisible}
                hideFullscreenButton
              />
            </div>
          </div>

          {/* Always-accessible tiny floating corner controls */}
          <div
            className="fixed z-[115] flex items-center gap-1.5"
            style={{
              top: "max(0.5rem, env(safe-area-inset-top, 0px))",
              right: "max(0.5rem, env(safe-area-inset-right, 0px))",
            }}
          >
            <button
              type="button"
              onClick={() => setControlsVisible((v) => !v)}
              title={controlsVisible ? "Ocultar controles" : "Mostrar controles"}
              aria-label={
                controlsVisible ? "Ocultar controles" : "Mostrar controles"
              }
              className="inline-flex h-8 items-center gap-1 rounded-full border border-white/20 bg-black/70 px-2.5 text-[11px] font-semibold text-white backdrop-blur-md hover:bg-black/90 transition-colors"
            >
              {controlsVisible ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Ocultar</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>Controles</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title={
                isFullscreen
                  ? "Salir de pantalla completa"
                  : "Pantalla completa"
              }
              aria-label={
                isFullscreen
                  ? "Salir de pantalla completa"
                  : "Pantalla completa"
              }
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/70 text-white backdrop-blur-md hover:bg-black/90 transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Cerrar"
              aria-label="Cerrar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/70 text-white backdrop-blur-md hover:bg-black/90 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Collapsible Floating Top Info + Coach Actions Bar */}
          {controlsVisible && (
            <div
              className="fixed z-[110] flex items-center gap-2 rounded-2xl border border-white/15 bg-black/75 backdrop-blur-md px-3 py-1.5 text-white shadow-2xl max-w-[calc(100vw-10rem)]"
              style={{
                top: "max(0.5rem, env(safe-area-inset-top, 0px))",
                left: "max(0.5rem, env(safe-area-inset-left, 0px))",
              }}
            >
              <div className="min-w-0">
                <div className="font-display text-sm sm:text-base font-extrabold uppercase tracking-tight truncate leading-none">
                  {board.title}
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-white/70 truncate mt-0.5">
                  {bSport.shortName} · {board.steps.length} paso(s)
                </div>
              </div>
              {hasActions && (
                <div className="flex items-center gap-1 border-l border-white/15 pl-2 shrink-0">
                  {onAssign && (
                    <button
                      type="button"
                      title="Asignar"
                      onClick={() => {
                        onClose();
                        onAssign(board);
                      }}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-white/85 hover:bg-white/15 hover:text-white"
                    >
                      <Users className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {onEdit && (
                    <button
                      type="button"
                      title="Editar"
                      onClick={() => {
                        onClose();
                        onEdit(board);
                      }}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-white/85 hover:bg-white/15 hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      title="Eliminar"
                      onClick={() => {
                        onClose();
                        onDelete(board.id);
                      }}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-red-400 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Normal Portrait / Desktop Modal View */
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-4xl max-h-[92dvh] overflow-y-auto rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-2xl flex flex-col gap-4"
        >
          <div className="flex items-start justify-between gap-2 shrink-0">
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight truncate leading-none">
                {board.title}
              </h2>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mt-1">
                <span>{bSport.name}</span>
                <span>·</span>
                <span>
                  {board.pitchType === "full"
                    ? bSport.fullCourtLabel
                    : bSport.halfCourtLabel}
                </span>
                <span>·</span>
                <span>{board.steps.length} paso(s)</span>
              </div>
              {board.description && (
                <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                  {board.description}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label="Ver en pantalla completa"
                title="Pantalla completa"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/60 px-2.5 py-1.5 text-xs font-semibold text-foreground hover:border-brand-accent transition-colors"
              >
                <Maximize2 className="h-4 w-4" />
                <span className="hidden sm:inline">Pantalla completa</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 flex flex-col justify-center">
            <TacticalBoardCanvas
              title={board.title}
              sport={board.sport}
              pitchType={board.pitchType}
              steps={board.steps}
              durationPerStepMs={board.durationPerStepMs}
              editable={false}
              hideFullscreenButton
            />
          </div>

          {hasActions && (
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border shrink-0">
              {onAssign && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onClose();
                    onAssign(board);
                  }}
                  className="text-xs gap-1.5"
                >
                  <Users className="h-3.5 w-3.5" />
                  Asignar
                </Button>
              )}
              {onEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onClose();
                    onEdit(board);
                  }}
                  className="text-xs gap-1.5"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </Button>
              )}
              {onDelete && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onClose();
                    onDelete(board.id);
                  }}
                  className="text-xs gap-1.5 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>,
    document.body
  );
}
