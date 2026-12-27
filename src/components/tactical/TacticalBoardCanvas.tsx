"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  CircleDot,
  CornerRightUp,
  Download,
  Eraser,
  Film,
  Loader2,
  Maximize2,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Target,
  Trash2,
  Type,
  Undo2,
  Waves,
  X,
} from "lucide-react";
import {
  SvgSportBall,
  SvgSportSurface,
  drawCanvasSportBall,
  drawCanvasSportSurface,
  getSportSurfaceBg,
} from "@/components/tactical/TacticalSportSurfaces";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/ToastProvider";
import {
  SPORT_CONFIG,
  TACTICAL_POSSESSION_RADIUS,
  buildNextStepFromArrows,
  computeStepTimeline,
  evaluateStepPiecesAt,
  getStepActionState,
  isTacticalPlayer,
  reconcileStepArrows,
  tacticalDist,
  type PitchType,
  type TacticalArrow,
  type TacticalArrowKind,
  type TacticalArrowVariant,
  type TacticalFreehandPath,
  type TacticalPiece,
  type TacticalPieceType,
  type TacticalPoint,
  type TacticalSport,
  type TacticalStep,
} from "@/types/tactical";

type EditorTool =
  | "move"
  | "arrow_run"
  | "arrow_screen"
  | "arrow_dribble"
  | "arrow_pass"
  | "arrow_kick"
  | "arrow_shot"
  | "freehand"
  | "label";

interface TacticalBoardCanvasProps {
  title?: string;
  sport?: TacticalSport;
  pitchType: PitchType;
  steps: TacticalStep[];
  durationPerStepMs?: number;
  editable?: boolean;
  showStepNotes?: boolean;
  immersiveOverlay?: boolean;
  controlsHidden?: boolean;
  hideFullscreenButton?: boolean;
  activeStepIndex?: number;
  onActiveStepChange?: (index: number) => void;
  onStepsChange?: (nextSteps: TacticalStep[]) => void;
}

function clampPct(n: number): number {
  return Math.max(2, Math.min(98, Number(n.toFixed(2))));
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function getResolvedBrandColors(): {
  accent: string;
  accentFg: string;
  complementary: string;
} {
  if (typeof window === "undefined") {
    return {
      accent: "#d4ff00",
      accentFg: "#09090b",
      complementary: "#8b5cf6",
    };
  }
  const styles = window.getComputedStyle(document.documentElement);
  return {
    accent: styles.getPropertyValue("--brand-accent").trim() || "#d4ff00",
    accentFg: styles.getPropertyValue("--brand-accent-fg").trim() || "#09090b",
    complementary:
      styles.getPropertyValue("--brand-complementary").trim() || "#8b5cf6",
  };
}

const FREEHAND_COLORS: Array<{ id: string; label: string }> = [
  { id: "#FAFAFA", label: "Blanco" },
  { id: "var(--brand-accent)", label: "Equipo A" },
  { id: "var(--brand-complementary)", label: "Equipo B" },
  { id: "#FACC15", label: "Amarillo" },
  { id: "#EF4444", label: "Rojo" },
  { id: "#38BDF8", label: "Celeste" },
  { id: "#F97316", label: "Naranja" },
];

const FREEHAND_WIDTHS: Array<{ value: number; label: string }> = [
  { value: 0.55, label: "Fino" },
  { value: 0.85, label: "Medio" },
  { value: 1.35, label: "Grueso" },
];

function renderFreehandSvgPath(points: TacticalPoint[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x.toFixed(2)} ${(p.y * 0.66).toFixed(2)} L ${(
      p.x + 0.05
    ).toFixed(2)} ${(p.y * 0.66).toFixed(2)}`;
  }
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(2)} ${(points[0].y * 0.66).toFixed(
      2
    )} L ${points[1].x.toFixed(2)} ${(points[1].y * 0.66).toFixed(2)}`;
  }
  let d = `M ${points[0].x.toFixed(2)} ${(points[0].y * 0.66).toFixed(2)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const cx = points[i].x;
    const cy = points[i].y * 0.66;
    const mx = (points[i].x + points[i + 1].x) / 2;
    const my = ((points[i].y + points[i + 1].y) / 2) * 0.66;
    d += ` Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(
      2
    )}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(2)} ${(last.y * 0.66).toFixed(2)}`;
  return d;
}

function resolveCanvasColor(
  rawColor: string | undefined,
  colors: { accent: string; accentFg: string; complementary: string }
): string {
  if (!rawColor) return colors.accent;
  if (rawColor === "var(--brand-accent)") return colors.accent;
  if (rawColor === "var(--brand-complementary)") return colors.complementary;
  return rawColor;
}

function strokeDribbleWaveCanvas(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  sr: number
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  ctx.beginPath();
  if (len < 2 * sr) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    return;
  }
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const waves = Math.max(2, Math.min(8, Math.floor(len / (4.5 * sr))));
  const amp = 1.4 * sr;
  ctx.moveTo(x1, y1);
  for (let i = 0; i < waves; i++) {
    const t1 = (i + 0.5) / waves;
    const t2 = (i + 1) / waves;
    const sign = i % 2 === 0 ? 1 : -1;
    const cx = x1 + dx * t1 + px * amp * sign;
    const cy = y1 + dy * t1 + py * amp * sign;
    const ex = x1 + dx * t2;
    const ey = y1 + dy * t2;
    ctx.quadraticCurveTo(cx, cy, ex, ey);
  }
  ctx.stroke();
}

function renderTacticalFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: {
    sport: TacticalSport;
    pitchType: PitchType;
    step: TacticalStep;
    pieces: TacticalPiece[];
    title?: string;
    stepLabel: string;
    colors: { accent: string; accentFg: string; complementary: string };
  }
) {
  const { sport, pitchType, step, pieces, title, stepLabel, colors } = opts;
  const sx = width / 100;
  const sy = height / 66;
  // Stored piece/arrow Y coordinates are 0..100 (% of pitch height), mapped onto 0..66 viewBox via * 0.66
  const pyScale = 0.66 * sy;
  const sr = Math.min(sx, sy);

  drawCanvasSportSurface(ctx, width, height, sport, pitchType);

  // Freehand drawings
  for (const fp of step.freehandPaths ?? []) {
    if (!fp.points || fp.points.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = resolveCanvasColor(fp.color, colors);
    ctx.lineWidth = (fp.width ?? 0.75) * sr;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (fp.dashed) {
      ctx.setLineDash([2.1 * sr, 1.4 * sr]);
    }
    ctx.beginPath();
    if (fp.points.length === 2) {
      ctx.moveTo(fp.points[0].x * sx, fp.points[0].y * pyScale);
      ctx.lineTo(fp.points[1].x * sx, fp.points[1].y * pyScale);
    } else {
      ctx.moveTo(fp.points[0].x * sx, fp.points[0].y * pyScale);
      for (let i = 1; i < fp.points.length - 1; i++) {
        const cx = fp.points[i].x * sx;
        const cy = fp.points[i].y * pyScale;
        const mx = ((fp.points[i].x + fp.points[i + 1].x) / 2) * sx;
        const my = ((fp.points[i].y + fp.points[i + 1].y) / 2) * pyScale;
        ctx.quadraticCurveTo(cx, cy, mx, my);
      }
      const last = fp.points[fp.points.length - 1];
      ctx.lineTo(last.x * sx, last.y * pyScale);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  const pieceById = new Map((step.pieces ?? []).map((p) => [p.id, p]));

  // Arrows
  (step.arrows ?? []).forEach((arr) => {
    const x1 = arr.from.x * sx;
    const y1 = arr.from.y * pyScale;
    const x2 = arr.to.x * sx;
    const y2 = arr.to.y * pyScale;
    const sourcePiece = arr.sourcePieceId
      ? pieceById.get(arr.sourcePieceId)
      : undefined;
    const isOpponentRun =
      arr.kind === "run" && sourcePiece?.type === "team_b";

    const color =
      arr.kind === "shot"
        ? "#EF4444"
        : arr.variant === "kick"
        ? "#FACC15"
        : arr.kind === "pass" || arr.kind === "dribble"
        ? colors.accent
        : isOpponentRun
        ? colors.complementary
        : "#FAFAFA";

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = (arr.kind === "shot" ? 1.05 : 0.78) * sr;
    ctx.lineCap = "round";

    let endAngle = Math.atan2(y2 - y1, x2 - x1);

    if (arr.kind === "dribble") {
      strokeDribbleWaveCanvas(ctx, x1, y1, x2, y2, sr);
    } else if (arr.variant === "kick") {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      const lift = Math.min(10 * sr, len * 0.24);
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2 - lift;
      ctx.setLineDash([2.4 * sr, 1.3 * sr]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      endAngle = Math.atan2(y2 - cy, x2 - cx);
    } else {
      if (arr.kind === "run" && arr.variant !== "screen") {
        ctx.setLineDash([1.9 * sr, 1.2 * sr]);
      } else if (arr.kind === "pass") {
        ctx.setLineDash([3.2 * sr, 1.1 * sr, 0.8 * sr, 1.1 * sr]);
      }
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (arr.variant === "screen") {
      // Basketball T-bar screen block at destination
      const barHalf = 2.4 * sr;
      const perp = endAngle + Math.PI / 2;
      ctx.lineWidth = 1.1 * sr;
      ctx.beginPath();
      ctx.moveTo(x2 - barHalf * Math.cos(perp), y2 - barHalf * Math.sin(perp));
      ctx.lineTo(x2 + barHalf * Math.cos(perp), y2 + barHalf * Math.sin(perp));
      ctx.stroke();
    } else {
      const headLen = 2.4 * sr;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(
        x2 - headLen * Math.cos(endAngle - Math.PI / 6),
        y2 - headLen * Math.sin(endAngle - Math.PI / 6)
      );
      ctx.lineTo(
        x2 - headLen * Math.cos(endAngle + Math.PI / 6),
        y2 - headLen * Math.sin(endAngle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  });

  // Labels
  ctx.save();
  ctx.font = `700 ${Math.round(2.4 * sr)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const lbl of step.labels ?? []) {
    ctx.fillStyle = "rgba(9,9,11,0.72)";
    const textW = ctx.measureText(lbl.text).width + 18;
    const lx = lbl.x * sx;
    const ly = lbl.y * pyScale;
    ctx.beginPath();
    ctx.roundRect(lx - textW / 2, ly - 14, textW, 28, 8);
    ctx.fill();
    ctx.fillStyle = "#FAFAFA";
    ctx.fillText(lbl.text, lx, ly);
  }
  ctx.restore();

  // Pieces
  for (const piece of pieces) {
    const px = piece.x * sx;
    const py = piece.y * pyScale;

    ctx.save();
    if (piece.type === "team_a" || piece.type === "team_b") {
      const fill =
        piece.type === "team_a" ? colors.accent : colors.complementary;
      const textFill =
        piece.type === "team_a" ? colors.accentFg : "#FAFAFA";
      ctx.beginPath();
      ctx.arc(px, py, 2.6 * sr, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 0.45 * sr;
      ctx.strokeStyle = "#09090B";
      ctx.stroke();

      if (piece.label) {
        ctx.fillStyle = textFill;
        ctx.font = `800 ${Math.round(2.2 * sr)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(piece.label, px, py + 0.1 * sr);
      }
    } else if (piece.type === "gk") {
      const s = 4.8 * sr;
      ctx.beginPath();
      ctx.roundRect(px - s / 2, py - s / 2, s, s, 1 * sr);
      ctx.fillStyle = "#E4E4E7";
      ctx.fill();
      ctx.lineWidth = 0.45 * sr;
      ctx.strokeStyle = "#09090B";
      ctx.stroke();

      ctx.fillStyle = "#09090B";
      ctx.font = `800 ${Math.round(2.1 * sr)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(piece.label || "1", px, py + 0.1 * sr);
    } else if (piece.type === "ball") {
      drawCanvasSportBall(ctx, px, py, sr, sport);
    } else if (piece.type === "cone") {
      ctx.beginPath();
      ctx.moveTo(px, py - 2.1 * sr);
      ctx.lineTo(px + 2 * sr, py + 1.8 * sr);
      ctx.lineTo(px - 2 * sr, py + 1.8 * sr);
      ctx.closePath();
      ctx.fillStyle = "#F59E0B";
      ctx.fill();
      ctx.lineWidth = 0.35 * sr;
      ctx.strokeStyle = "#09090B";
      ctx.stroke();
    } else if (piece.type === "hurdle") {
      ctx.strokeStyle = "#F59E0B";
      ctx.lineWidth = 0.9 * sr;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(px - 2.5 * sr, py);
      ctx.lineTo(px + 2.5 * sr, py);
      ctx.stroke();
    } else if (piece.type === "ring") {
      ctx.beginPath();
      ctx.arc(px, py, 2.2 * sr, 0, Math.PI * 2);
      ctx.strokeStyle = "#38BDF8";
      ctx.lineWidth = 0.6 * sr;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Subtle corner overlay badge for shared videos
  ctx.save();
  const badgeText = title ? `${title} · ${stepLabel}` : stepLabel;
  ctx.font = `700 ${Math.round(1.9 * sr)}px system-ui, -apple-system, sans-serif`;
  const bw = ctx.measureText(badgeText).width + 28;
  ctx.fillStyle = "rgba(9,9,11,0.68)";
  ctx.beginPath();
  ctx.roundRect(22, 18, bw, 36, 18);
  ctx.fill();
  ctx.fillStyle = colors.accent;
  ctx.beginPath();
  ctx.arc(40, 36, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#FAFAFA";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(badgeText, 52, 36.5);
  ctx.restore();
}

function PieceMiniIcon({
  type,
  jersey,
  sport = "football",
}: {
  type: TacticalPieceType;
  jersey?: string;
  sport?: TacticalSport;
}) {
  return (
    <svg width="22" height="22" viewBox="-5 -5 10 10" className="shrink-0">
      {type === "team_a" && (
        <>
          <circle
            r="3.8"
            fill="var(--brand-accent)"
            stroke="#09090B"
            strokeWidth="0.7"
          />
          {jersey && (
            <text
              y="1.2"
              textAnchor="middle"
              fill="var(--brand-accent-fg)"
              fontSize="3.4"
              fontWeight="800"
            >
              {jersey}
            </text>
          )}
        </>
      )}
      {type === "team_b" && (
        <>
          <circle
            r="3.8"
            fill="var(--brand-complementary)"
            stroke="#09090B"
            strokeWidth="0.7"
          />
          {jersey && (
            <text
              y="1.2"
              textAnchor="middle"
              fill="#FAFAFA"
              fontSize="3.4"
              fontWeight="800"
            >
              {jersey}
            </text>
          )}
        </>
      )}
      {type === "gk" && (
        <>
          <rect
            x="-3.6"
            y="-3.6"
            width="7.2"
            height="7.2"
            rx="1.4"
            fill="#E4E4E7"
            stroke="#09090B"
            strokeWidth="0.7"
          />
          <text
            y="1.2"
            textAnchor="middle"
            fill="#09090B"
            fontSize="3.2"
            fontWeight="800"
          >
            1
          </text>
        </>
      )}
      {type === "ball" && (
        <g transform="scale(1.45)">
          <SvgSportBall sport={sport} />
        </g>
      )}
      {type === "cone" && (
        <polygon
          points="0,-3.5 3.3,3 -3.3,3"
          fill="#F59E0B"
          stroke="#09090B"
          strokeWidth="0.6"
        />
      )}
      {type === "hurdle" && (
        <line
          x1="-3.6"
          y1="0"
          x2="3.6"
          y2="0"
          stroke="#F59E0B"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}
      {type === "ring" && (
        <circle r="3.2" fill="none" stroke="#38BDF8" strokeWidth="1.1" />
      )}
    </svg>
  );
}

/** Collects `arrowId` plus any downstream arrows in the step whose origin chains from `arrowId.to`. */
function collectDownstreamArrowIds(
  arrows: TacticalArrow[],
  startArrowId: string
): Set<string> {
  const idx = arrows.findIndex((a) => a.id === startArrowId);
  const affected = new Set<string>([startArrowId]);
  if (idx < 0) return affected;

  const anchorArrow = arrows[idx];
  const trackedPlayerId =
    anchorArrow.kind === "run" || anchorArrow.kind === "dribble"
      ? anchorArrow.sourcePieceId
      : undefined;
  let tracksBall =
    anchorArrow.kind === "dribble" ||
    anchorArrow.kind === "pass" ||
    anchorArrow.kind === "shot";

  const trackedEndpoints: TacticalPoint[] = [{ ...anchorArrow.to }];

  for (let i = idx + 1; i < arrows.length; i++) {
    const cand = arrows[i];
    const nearTrackedEndpoint = trackedEndpoints.some(
      (ep) => tacticalDist(cand.from, ep) <= 2.2
    );
    const samePlayerChain =
      trackedPlayerId &&
      (cand.kind === "run" || cand.kind === "dribble") &&
      cand.sourcePieceId === trackedPlayerId;
    const chainedBallAction =
      tracksBall && (cand.kind === "pass" || cand.kind === "shot");

    if (samePlayerChain || chainedBallAction || nearTrackedEndpoint) {
      affected.add(cand.id);
      trackedEndpoints.push({ ...cand.to });
      if (
        cand.kind === "dribble" ||
        cand.kind === "pass" ||
        cand.kind === "shot"
      ) {
        tracksBall = true;
      }
    }
  }
  return affected;
}

export function TacticalBoardCanvas({
  title,
  sport = "football",
  pitchType,
  steps,
  durationPerStepMs = 1500,
  editable = false,
  showStepNotes = false,
  immersiveOverlay = false,
  controlsHidden = false,
  hideFullscreenButton = false,
  activeStepIndex: controlledIndex,
  onActiveStepChange,
  onStepsChange,
}: TacticalBoardCanvasProps) {
  const sportCfg = SPORT_CONFIG[sport] ?? SPORT_CONFIG.football;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const toast = useToast();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [internalIndex, setInternalIndex] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);
  const [exportPreview, setExportPreview] = useState<{
    kind: "png" | "video";
    blob: Blob;
    url: string;
    filename: string;
    mimeType: string;
  } | null>(null);

  function closeExportPreview() {
    setExportPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }

  async function handleShareExportPreview() {
    if (!exportPreview) return;
    const file = new File([exportPreview.blob], exportPreview.filename, {
      type: exportPreview.mimeType,
    });
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      "canShare" in navigator &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        // Omit `title`/`text` alongside `files`: iOS standalone PWA can flash & abort share when mixed
        await navigator.share({ files: [file] });
        return;
      } catch (err) {
        const errName = (err as { name?: string })?.name;
        if (errName === "AbortError") return;
        toast.info(
          exportPreview.kind === "png"
            ? "En iPhone PWA: mantén presionada la imagen para guardarla en Fotos."
            : "En iPhone PWA: usa 'Descargar archivo' o abre en Safari para guardar en Fotos."
        );
        return;
      }
    }
    const a = document.createElement("a");
    a.href = exportPreview.url;
    a.download = exportPreview.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast.success("Archivo descargado en tu dispositivo.");
  }
  const stepIndex = Math.max(
    0,
    Math.min(controlledIndex ?? internalIndex, Math.max(0, steps.length - 1))
  );

  const setStepIndex = (idx: number) => {
    const safe = Math.max(0, Math.min(steps.length - 1, idx));
    if (onActiveStepChange) onActiveStepChange(safe);
    else setInternalIndex(safe);
  };

  // Animation playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [animProgress, setAnimProgress] = useState(0);
  const [speedMultiplier, setSpeedMultiplier] = useState<0.5 | 1 | 1.5>(1);

  // Editor state
  const [tool, setTool] = useState<EditorTool>("move");
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [selectedArrowId, setSelectedArrowId] = useState<string | null>(null);
  const [selectedFreehandId, setSelectedFreehandId] = useState<string | null>(
    null
  );
  const [brushColor, setBrushColor] = useState<string>("#FAFAFA");
  const [brushWidth, setBrushWidth] = useState<number>(0.85);
  const [brushDashed, setBrushDashed] = useState<boolean>(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [draggingKind, setDraggingKind] = useState<
    | "piece"
    | "label"
    | "arrow_from"
    | "arrow_to"
    | "arrow_body"
    | "freehand"
    | null
  >(null);

  const pointerDownRawRef = useRef<TacticalPoint | null>(null);
  const pointerDownTapPieceRef = useRef<string | null>(null);
  const carriedBallOffsetRef = useRef<{
    ballId: string;
    dx: number;
    dy: number;
  } | null>(null);
  const arrowBodyDragRef = useRef<{
    startPt: TacticalPoint;
    baseArrows: TacticalArrow[];
    affectedIds: Set<string>;
  } | null>(null);
  const freehandDragRef = useRef<{
    startPt: TacticalPoint;
    basePoints: TacticalPoint[];
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } | null>(null);

  const [paletteDragType, setPaletteDragType] =
    useState<TacticalPieceType | null>(null);
  const [paletteGhostPt, setPaletteGhostPt] = useState<TacticalPoint | null>(
    null
  );

  const [draftArrowStart, setDraftArrowStart] = useState<TacticalPoint | null>(
    null
  );
  const [draftArrowEnd, setDraftArrowEnd] = useState<TacticalPoint | null>(null);
  const [draftArrowSourcePieceId, setDraftArrowSourcePieceId] = useState<
    string | undefined
  >(undefined);
  const [draftFreehand, setDraftFreehand] = useState<TacticalPoint[] | null>(
    null
  );
  const [nextJersey, setNextJersey] = useState(sportCfg.defaultNextJersey);
  const [pendingLabelText, setPendingLabelText] = useState(
    sportCfg.defaultZoneText
  );

  const currentStep = steps[stepIndex] ?? steps[0];

  const actionState = useMemo(
    () =>
      currentStep
        ? getStepActionState(currentStep)
        : {
            playerEndPos: new Map<string, TacticalPoint>(),
            playerChains: new Map<string, TacticalArrow[]>(),
            ballEndPos: null,
            ballMoved: false,
            ballCarrierId: undefined,
            kickerAtBallId: undefined,
            shotCompleted: false,
            shotArrowId: undefined,
          },
    [currentStep]
  );

  // Build playback timeline: if the last step has arrows, synthesize a virtual
  // final keyframe so the last step's arrows ALWAYS animate smoothly too.
  const playbackSteps = useMemo(() => {
    if (steps.length === 0) return [];
    const last = steps[steps.length - 1];
    if (last && last.arrows.length > 0) {
      return [...steps, buildNextStepFromArrows(last, steps.length + 1)];
    }
    return steps;
  }, [steps]);

  const playbackTimelines = useMemo(
    () => playbackSteps.map((st) => computeStepTimeline(st)),
    [playbackSteps]
  );

  const canAnimate = playbackSteps.length >= 2;

  // Keyframe interpolation loop
  useEffect(() => {
    if (!isPlaying || playbackSteps.length < 2) return;

    let rafId = 0;
    const totalSegments = playbackSteps.length - 1;
    const totalDuration = totalSegments * (durationPerStepMs / speedMultiplier);
    const initialProgress = Math.max(0, Math.min(totalSegments, animProgress));
    let startTs: number | null = null;

    const tick = (now: number) => {
      if (startTs === null) {
        startTs = now - (initialProgress / totalSegments) * totalDuration;
      }
      const elapsed = Math.max(0, now - startTs);
      const ratio = Math.max(0, Math.min(1, elapsed / totalDuration));
      const nextVal = ratio * totalSegments;
      setAnimProgress(nextVal);
      if (ratio < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setIsPlaying(false);
        setStepIndex(steps.length - 1);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, playbackSteps.length, durationPerStepMs, speedMultiplier]);

  const renderedPieces: TacticalPiece[] = useMemo(() => {
    if (!isPlaying || playbackSteps.length < 2) {
      return currentStep?.pieces ?? [];
    }

    const clamped = Math.max(
      0,
      Math.min(playbackSteps.length - 1, animProgress)
    );
    const segIndex = Math.max(
      0,
      Math.min(Math.floor(clamped), playbackSteps.length - 2)
    );
    const rawLocalT = Math.max(0, Math.min(1, clamped - segIndex));
    const fromStep = playbackSteps[segIndex];
    const toStep = playbackSteps[segIndex + 1];

    if (!fromStep || !toStep) {
      return currentStep?.pieces ?? [];
    }

    return evaluateStepPiecesAt(
      fromStep,
      rawLocalT,
      playbackTimelines[segIndex],
      toStep
    );
  }, [isPlaying, animProgress, playbackSteps, playbackTimelines, currentStep]);

  const safeAnimStepIndex = Math.max(
    0,
    Math.min(
      Math.floor(Math.max(0, animProgress)),
      Math.max(0, steps.length - 1)
    )
  );
  const displayedStep = isPlaying ? steps[safeAnimStepIndex] : currentStep;

  function updateCurrentStep(
    updater: (step: TacticalStep) => TacticalStep,
    strictBallValidation = true
  ) {
    if (!editable || !onStepsChange) return;
    const next = steps.map((s, idx) =>
      idx === stepIndex
        ? reconcileStepArrows(updater(s), { strictBallValidation })
        : s
    );
    onStepsChange(next);
  }

  function clientToSvgPoint(
    clientX: number,
    clientY: number
  ): TacticalPoint | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }
    const x = ((clientX - rect.left) / rect.width) * 100;
    const y = ((clientY - rect.top) / rect.height) * 100;
    return { x: clampPct(x), y: clampPct(y) };
  }

  function getSvgPoint(e: { clientX: number; clientY: number }): TacticalPoint {
    const svg = svgRef.current;
    if (!svg) return { x: 50, y: 50 };
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    return { x: clampPct(x), y: clampPct(y) };
  }

  function captureSvgPointer(pointerId: number) {
    try {
      svgRef.current?.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic/unsupported pointer capture errors
    }
  }

  function spawnPieceAt(type: TacticalPieceType, pt: TacticalPoint) {
    if (!editable) return;
    setIsPlaying(false);
    // Keep only 1 ball on the pitch by moving existing ball if already present
    if (type === "ball" && currentStep?.pieces.some((p) => p.type === "ball")) {
      const existingBall = currentStep.pieces.find((p) => p.type === "ball")!;
      updateCurrentStep((s) => ({
        ...s,
        pieces: s.pieces.map((p) =>
          p.id === existingBall.id ? { ...p, x: pt.x, y: pt.y } : p
        ),
      }));
      setSelectedPieceId(existingBall.id);
      setSelectedArrowId(null);
      return;
    }

    const label =
      type === "team_a" || type === "team_b"
        ? nextJersey.trim() || ""
        : type === "gk"
        ? "1"
        : undefined;
    const newPiece: TacticalPiece = {
      id: uid("piece"),
      type,
      label,
      x: pt.x,
      y: pt.y,
    };
    updateCurrentStep((s) => ({ ...s, pieces: [...s.pieces, newPiece] }));
    setSelectedPieceId(newPiece.id);
    setSelectedArrowId(null);
  }

  function giveBallToSelectedPlayer() {
    if (!editable || !selectedPieceId || !currentStep) return;
    const player = currentStep.pieces.find(
      (p) => p.id === selectedPieceId && isTacticalPlayer(p)
    );
    if (!player) return;
    const bx = clampPct(player.x + (player.x > 80 ? -2.4 : 2.4));
    const by = clampPct(player.y + 1.4);
    const existingBall = currentStep.pieces.find((p) => p.type === "ball");
    if (existingBall) {
      updateCurrentStep((s) => ({
        ...s,
        pieces: s.pieces.map((p) =>
          p.id === existingBall.id ? { ...p, x: bx, y: by } : p
        ),
      }));
    } else {
      const newBall: TacticalPiece = {
        id: uid("piece"),
        type: "ball",
        x: bx,
        y: by,
      };
      updateCurrentStep((s) => ({ ...s, pieces: [...s.pieces, newBall] }));
    }
    toast.success(
      `Balón asignado a ${
        player.label ? `#${player.label}` : "jugador seleccionado"
      }.`
    );
  }

  // Pointer-based drag & drop from the piece bar onto the pitch (PC & mobile touch)
  useEffect(() => {
    if (!paletteDragType) return;

    const handleMove = (e: PointerEvent) => {
      const pt = clientToSvgPoint(e.clientX, e.clientY);
      setPaletteGhostPt(pt);
    };

    const handleUp = (e: PointerEvent) => {
      const pt = clientToSvgPoint(e.clientX, e.clientY);
      if (pt) {
        spawnPieceAt(paletteDragType, pt);
      }
      setPaletteDragType(null);
      setPaletteGhostPt(null);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paletteDragType, stepIndex, nextJersey, steps]);

  function exportBoardPng() {
    const svg = svgRef.current;
    if (!svg) return;
    const colors = getResolvedBrandColors();
    const xml = new XMLSerializer()
      .serializeToString(svg)
      .replaceAll("var(--brand-accent-fg)", colors.accentFg)
      .replaceAll("var(--brand-accent)", colors.accent)
      .replaceAll("var(--brand-complementary)", colors.complementary);
    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 792;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = getSportSurfaceBg(sport);
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const safeName = (title || "jugada")
          .toLowerCase()
          .replace(/[^a-z0-9-_]+/gi, "_");
        const stepNum = (isPlaying ? safeAnimStepIndex : stepIndex) + 1;
        const filename = `${safeName}_paso_${stepNum}.png`;

        canvas.toBlob((pngBlob) => {
          if (!pngBlob) {
            toast.error("No se pudo generar la imagen PNG.");
            return;
          }
          const downloadUrl = URL.createObjectURL(pngBlob);
          const testFile = new File([pngBlob], filename, { type: "image/png" });
          const supportsFileShare =
            typeof navigator !== "undefined" &&
            "canShare" in navigator &&
            typeof navigator.share === "function" &&
            navigator.canShare({ files: [testFile] });

          if (supportsFileShare) {
            // Open preview modal so tapping "Guardar / Compartir" runs with a fresh user gesture on iOS/PWA
            setExportPreview({
              kind: "png",
              blob: pngBlob,
              url: downloadUrl,
              filename,
              mimeType: "image/png",
            });
            return;
          }

          const a = document.createElement("a");
          a.href = downloadUrl;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 4000);
          toast.success(`Paso ${stepNum} descargado como PNG.`);
        }, "image/png");
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast.error("No se pudo generar la imagen PNG.");
    };
    img.src = url;
  }

  async function exportPlayVideo() {
    if (isRecording) return;
    if (playbackSteps.length < 2) {
      toast.info(
        "Agrega al menos un paso adicional o una flecha para exportar el video de la jugada."
      );
      return;
    }
    if (
      typeof window === "undefined" ||
      typeof MediaRecorder === "undefined" ||
      !("captureStream" in HTMLCanvasElement.prototype)
    ) {
      toast.error(
        "Tu navegador no soporta grabación de video directa. Prueba en Chrome, Edge o Safari actualizado."
      );
      return;
    }

    const mimeCandidates = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    const mimeType =
      mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";

    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 792;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const colors = getResolvedBrandColors();
    const totalSegments = playbackSteps.length - 1;
    const playDurationMs = totalSegments * (durationPerStepMs / speedMultiplier);
    const introHoldMs = 400;
    const outroHoldMs = 700;
    const totalDurationMs = introHoldMs + playDurationMs + outroHoldMs;

    setIsPlaying(false);
    setIsRecording(true);
    setRecordProgress(0);

    try {
      const stream = canvas.captureStream(30);
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 })
        : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const stopped = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          resolve(
            new Blob(chunks, {
              type: recorder.mimeType || mimeType || "video/webm",
            })
          );
        };
        recorder.onerror = () => reject(new Error("MediaRecorder error"));
      });

      renderTacticalFrameToCanvas(ctx, canvas.width, canvas.height, {
        sport,
        pitchType,
        step: playbackSteps[0],
        pieces: playbackSteps[0].pieces,
        title,
        stepLabel: `Paso 1 / ${steps.length}`,
        colors,
      });

      recorder.start();

      const startTs = performance.now();
      await new Promise<void>((resolve) => {
        const tick = (now: number) => {
          const elapsed = now - startTs;
          const pct = Math.min(1, elapsed / totalDurationMs);
          setRecordProgress(Math.round(pct * 100));

          const animElapsed = Math.max(
            0,
            Math.min(playDurationMs, elapsed - introHoldMs)
          );
          const ratio = playDurationMs > 0 ? animElapsed / playDurationMs : 0;
          const animVal = ratio * totalSegments;
          const segIndex = Math.max(
            0,
            Math.min(Math.floor(animVal), totalSegments - 1)
          );
          const rawLocalT = Math.max(0, Math.min(1, animVal - segIndex));
          const fromStep = playbackSteps[segIndex];
          const toStep = playbackSteps[segIndex + 1];
          const pieces =
            fromStep && toStep
              ? evaluateStepPiecesAt(
                  fromStep,
                  rawLocalT,
                  playbackTimelines[segIndex],
                  toStep
                )
              : playbackSteps[0].pieces;
          const visibleStepIdx = Math.min(steps.length - 1, segIndex);

          renderTacticalFrameToCanvas(ctx, canvas.width, canvas.height, {
            sport,
            pitchType,
            step: fromStep || playbackSteps[0],
            pieces,
            title,
            stepLabel: `Paso ${visibleStepIdx + 1} / ${steps.length}`,
            colors,
          });

          if (elapsed < totalDurationMs) {
            window.requestAnimationFrame(tick);
          } else {
            resolve();
          }
        };
        window.requestAnimationFrame(tick);
      });

      recorder.stop();
      const videoBlob = await stopped;
      const ext = videoBlob.type.includes("mp4") ? "mp4" : "webm";
      const safeName = (title || "jugada")
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/gi, "_");
      const filename = `${safeName}.${ext}`;

      const file = new File([videoBlob], filename, { type: videoBlob.type });
      const canShareFile =
        typeof navigator !== "undefined" &&
        "canShare" in navigator &&
        typeof navigator.share === "function" &&
        navigator.canShare({ files: [file] });

      const downloadUrl = URL.createObjectURL(videoBlob);
      if (canShareFile) {
        // Open preview modal so tapping "Guardar / Compartir" runs with a fresh user gesture on iOS/PWA
        setExportPreview({
          kind: "video",
          blob: videoBlob,
          url: downloadUrl,
          filename,
          mimeType: videoBlob.type || (ext === "mp4" ? "video/mp4" : "video/webm"),
        });
        return;
      }

      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 4000);
      toast.success(`Video de la jugada descargado (${ext.toUpperCase()}).`);
    } catch (err) {
      console.error("[TacticalBoardCanvas] Video export failed:", err);
      toast.error("No se pudo exportar el video de la jugada.");
    } finally {
      setIsRecording(false);
      setRecordProgress(0);
    }
  }

  function handleDeleteSelected() {
    if (!editable) return;
    if (selectedFreehandId) {
      updateCurrentStep((s) => ({
        ...s,
        freehandPaths: s.freehandPaths.filter(
          (fp) => fp.id !== selectedFreehandId
        ),
      }));
      setSelectedFreehandId(null);
      return;
    }
    if (selectedArrowId) {
      updateCurrentStep((s) => ({
        ...s,
        arrows: s.arrows.filter((a) => a.id !== selectedArrowId),
      }));
      setSelectedArrowId(null);
      return;
    }
    if (selectedPieceId) {
      updateCurrentStep((s) => ({
        ...s,
        pieces: s.pieces.filter((p) => p.id !== selectedPieceId),
        labels: s.labels.filter((l) => l.id !== selectedPieceId),
        arrows: s.arrows.filter((a) => a.sourcePieceId !== selectedPieceId),
      }));
      setSelectedPieceId(null);
    }
  }

  function handleDeleteArrow(arrowId: string) {
    if (!editable) return;
    updateCurrentStep((s) => ({
      ...s,
      arrows: s.arrows.filter((a) => a.id !== arrowId),
    }));
    if (selectedArrowId === arrowId) {
      setSelectedArrowId(null);
    }
  }

  function handleDeleteFreehand(pathId: string) {
    if (!editable) return;
    updateCurrentStep((s) => ({
      ...s,
      freehandPaths: s.freehandPaths.filter((fp) => fp.id !== pathId),
    }));
    if (selectedFreehandId === pathId) {
      setSelectedFreehandId(null);
    }
  }

  function handleUndoLastArrow() {
    if (!editable || !currentStep || currentStep.arrows.length === 0) return;
    const removed = currentStep.arrows[currentStep.arrows.length - 1];
    updateCurrentStep((s) => ({
      ...s,
      arrows: s.arrows.slice(0, -1),
    }));
    if (selectedArrowId === removed.id) {
      setSelectedArrowId(null);
    }
  }

  function handleUndoLastFreehand() {
    if (!editable || !currentStep || currentStep.freehandPaths.length === 0) {
      return;
    }
    const removed =
      currentStep.freehandPaths[currentStep.freehandPaths.length - 1];
    updateCurrentStep((s) => ({
      ...s,
      freehandPaths: s.freehandPaths.slice(0, -1),
    }));
    if (selectedFreehandId === removed.id) {
      setSelectedFreehandId(null);
    }
  }

  function handleSmartUndo() {
    if (!editable || !currentStep) return;
    if (tool === "freehand" && currentStep.freehandPaths.length > 0) {
      handleUndoLastFreehand();
      return;
    }
    if (currentStep.arrows.length > 0) {
      handleUndoLastArrow();
      return;
    }
    if (currentStep.freehandPaths.length > 0) {
      handleUndoLastFreehand();
    }
  }

  function updateSelectedFreehandStyle(
    patch: Partial<Pick<TacticalFreehandPath, "color" | "width" | "dashed">>
  ) {
    if (!editable || !selectedFreehandId) return;
    updateCurrentStep((s) => ({
      ...s,
      freehandPaths: s.freehandPaths.map((fp) =>
        fp.id === selectedFreehandId ? { ...fp, ...patch } : fp
      ),
    }));
  }

  function handleAddStepInternal() {
    if (!editable || !onStepsChange || steps.length === 0) return;
    setIsPlaying(false);
    const base = steps[stepIndex] ?? steps[steps.length - 1];
    const nextStep = buildNextStepFromArrows(base, steps.length + 1);
    const nextSteps = [...steps, nextStep];
    onStepsChange(nextSteps);
    const nextIdx = nextSteps.length - 1;
    if (onActiveStepChange) onActiveStepChange(nextIdx);
    else setInternalIndex(nextIdx);
  }

  function handleClearFreehandOnly() {
    if (!editable) return;
    updateCurrentStep((s) => ({ ...s, freehandPaths: [] }));
    setSelectedFreehandId(null);
  }

  function handleClearArrowsOnly() {
    if (!editable) return;
    updateCurrentStep((s) => ({ ...s, arrows: [] }));
    setSelectedArrowId(null);
  }

  function findPieceAt(
    pt: TacticalPoint,
    maxDist = 4.5,
    playersOnly = false
  ): TacticalPiece | undefined {
    let best: TacticalPiece | undefined;
    let bestDist = maxDist;
    for (const p of currentStep?.pieces ?? []) {
      if (playersOnly && !isTacticalPlayer(p)) continue;
      const d = tacticalDist(p, pt);
      if (d <= bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  /**
   * Determines which player (`team_a`, `team_b`, or `gk`) should execute a movement arrow (`run` or `dribble`):
   * 1. Touch near currently selected player's chained endpoint -> continues their chain.
   * 2. Touch near any player's chained endpoint (or base position) -> selects & moves that player (fast team switching!).
   * 3. For `dribble`, if nobody is selected, defaults to the current ball carrier if one exists.
   * 4. Otherwise uses the currently selected player (strictly from their chained endpoint).
   */
  function resolveMovementPlayer(
    pt: TacticalPoint,
    forDribble: boolean
  ): TacticalPiece | undefined {
    const players = (currentStep?.pieces ?? []).filter(isTacticalPlayer);
    if (players.length === 0) return undefined;

    const selectedPlayer = selectedPieceId
      ? players.find((p) => p.id === selectedPieceId)
      : undefined;

    if (selectedPlayer) {
      const selTip = actionState.playerEndPos.get(selectedPlayer.id);
      if (selTip && tacticalDist(pt, selTip) <= 6.2) {
        return selectedPlayer;
      }
    }

    // Check if user touched directly near any player's current effective endpoint
    let bestEndpointPlayer: TacticalPiece | undefined;
    let bestEndpointDist = 5.6;
    for (const p of players) {
      const tip = actionState.playerEndPos.get(p.id) ?? p;
      const d = tacticalDist(pt, tip);
      if (d <= bestEndpointDist) {
        bestEndpointDist = d;
        bestEndpointPlayer = p;
      }
    }
    if (bestEndpointPlayer) return bestEndpointPlayer;

    // Check if user touched directly on a player's base icon
    const baseHit = findPieceAt(pt, 4.4, true);
    if (baseHit) return baseHit;

    if (forDribble && !selectedPlayer && actionState.kickerAtBallId) {
      return players.find((p) => p.id === actionState.kickerAtBallId);
    }

    return selectedPlayer;
  }

  function handleSvgPointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (!editable || isPlaying) return;
    const pt = getSvgPoint(e);
    pointerDownRawRef.current = pt;
    pointerDownTapPieceRef.current = findPieceAt(pt, 4.4, false)?.id ?? null;

    if (tool === "move") {
      setSelectedPieceId(null);
      setSelectedArrowId(null);
      setSelectedFreehandId(null);
      return;
    }

    if (tool === "label") {
      const text = pendingLabelText.trim() || "Zona";
      const newLabel = { id: uid("lbl"), text, x: pt.x, y: pt.y };
      updateCurrentStep((s) => ({ ...s, labels: [...s.labels, newLabel] }));
      setTool("move");
      return;
    }

    if (
      tool === "arrow_run" ||
      tool === "arrow_screen" ||
      tool === "arrow_dribble"
    ) {
      const forDribble = tool === "arrow_dribble";
      if (forDribble && actionState.shotCompleted) {
        toast.info(
          "La secuencia del balón en este paso ya finaliza con un disparo al arco. Edita ese tiro o pulsa '+ Agregar paso'."
        );
        return;
      }

      const targetPlayer = resolveMovementPlayer(pt, forDribble);
      if (!targetPlayer) {
        toast.info(
          "Toca o arrastra desde un jugador (propio o rival) para trazar su movimiento."
        );
        return;
      }

      const originPt = actionState.playerEndPos.get(targetPlayer.id) ?? {
        x: targetPlayer.x,
        y: targetPlayer.y,
      };

      if (forDribble) {
        if (!actionState.ballEndPos) {
          toast.info("Agrega una pelota a la cancha para trazar una conducción.");
          return;
        }
        const distToBall = tacticalDist(originPt, actionState.ballEndPos);
        if (distToBall > TACTICAL_POSSESSION_RADIUS) {
          if (!pointerDownTapPieceRef.current) {
            toast.info(
              `#${targetPlayer.label || ""} no tiene el balón en ese momento (la pelota es única). Usa Carrera sin balón o pásasela antes.`
            );
          } else {
            setSelectedPieceId(targetPlayer.id);
            setSelectedArrowId(null);
          }
          return;
        }
      }

      captureSvgPointer(e.pointerId);
      setSelectedPieceId(targetPlayer.id);
      setSelectedArrowId(null);
      setDraftArrowStart({ x: originPt.x, y: originPt.y });
      setDraftArrowEnd(pt);
      setDraftArrowSourcePieceId(targetPlayer.id);
      return;
    }

    if (
      tool === "arrow_pass" ||
      tool === "arrow_kick" ||
      tool === "arrow_shot"
    ) {
      if (!actionState.ballEndPos) {
        toast.info(
          "Agrega una pelota a la cancha antes de trazar un pase o disparo."
        );
        return;
      }
      if (actionState.shotCompleted) {
        toast.info(
          tool === "arrow_shot"
            ? "Ya existe un disparo al arco en este paso. Seleccionamos el tiro actual para que puedas ajustarlo, o usa '+ Agregar paso' para un rebote."
            : "El balón ya fue disparado al arco en este paso. Edita o borra el tiro, o agrega un nuevo paso."
        );
        if (actionState.shotArrowId) {
          setTool("move");
          setSelectedArrowId(actionState.shotArrowId);
        }
        return;
      }
      if (!actionState.kickerAtBallId) {
        toast.info(
          "Ningún jugador está (ni llega) a la posición actual del balón para patearlo. Haz que un jugador corra hasta ahí o usa Conducción."
        );
        return;
      }

      captureSvgPointer(e.pointerId);
      setSelectedPieceId(actionState.kickerAtBallId);
      setSelectedArrowId(null);
      setDraftArrowStart({
        x: actionState.ballEndPos.x,
        y: actionState.ballEndPos.y,
      });
      setDraftArrowEnd(pt);
      setDraftArrowSourcePieceId(actionState.kickerAtBallId);
      return;
    }

    if (tool === "freehand") {
      captureSvgPointer(e.pointerId);
      setSelectedPieceId(null);
      setSelectedArrowId(null);
      setSelectedFreehandId(null);
      setDraftFreehand([pt]);
    }
  }

  function handleSvgPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!editable || isPlaying) return;
    const pt = getSvgPoint(e);

    if (draggingId && draggingKind === "piece") {
      const carriedBall = carriedBallOffsetRef.current;
      updateCurrentStep(
        (s) => ({
          ...s,
          pieces: s.pieces.map((p) => {
            if (p.id === draggingId) return { ...p, x: pt.x, y: pt.y };
            if (carriedBall && p.id === carriedBall.ballId) {
              return {
                ...p,
                x: clampPct(pt.x + carriedBall.dx),
                y: clampPct(pt.y + carriedBall.dy),
              };
            }
            return p;
          }),
        }),
        false
      );
      return;
    }

    if (draggingId && draggingKind === "label") {
      updateCurrentStep(
        (s) => ({
          ...s,
          labels: s.labels.map((l) =>
            l.id === draggingId ? { ...l, x: pt.x, y: pt.y } : l
          ),
        }),
        false
      );
      return;
    }

    if (draggingId && draggingKind === "arrow_to") {
      updateCurrentStep(
        (s) => ({
          ...s,
          arrows: s.arrows.map((a) =>
            a.id === draggingId ? { ...a, to: pt } : a
          ),
        }),
        false
      );
      return;
    }

    if (draggingId && draggingKind === "arrow_from") {
      updateCurrentStep((s) => {
        const idx = s.arrows.findIndex((a) => a.id === draggingId);
        if (idx < 0) return s;
        const targetArrow = s.arrows[idx];

        let prevHingeIdx = -1;
        for (let i = idx - 1; i >= 0; i--) {
          const prev = s.arrows[i];
          const samePlayer =
            (targetArrow.kind === "run" || targetArrow.kind === "dribble") &&
            (prev.kind === "run" || prev.kind === "dribble") &&
            prev.sourcePieceId === targetArrow.sourcePieceId;
          const ballLink =
            (targetArrow.kind === "pass" ||
              targetArrow.kind === "shot" ||
              targetArrow.kind === "dribble") &&
            (prev.kind === "pass" || prev.kind === "dribble") &&
            tacticalDist(prev.to, targetArrow.from) <= 2.2;
          if (samePlayer || ballLink) {
            prevHingeIdx = i;
            break;
          }
        }

        if (prevHingeIdx >= 0) {
          const prevId = s.arrows[prevHingeIdx].id;
          return {
            ...s,
            arrows: s.arrows.map((a) =>
              a.id === prevId ? { ...a, to: pt } : a
            ),
          };
        }

        if (
          (targetArrow.kind === "run" || targetArrow.kind === "dribble") &&
          targetArrow.sourcePieceId
        ) {
          const otherPlayer = s.pieces.find(
            (p) =>
              isTacticalPlayer(p) &&
              p.id !== targetArrow.sourcePieceId &&
              tacticalDist(p, pt) <= 4.0
          );
          if (otherPlayer) {
            return {
              ...s,
              arrows: s.arrows.map((a) =>
                a.id === draggingId ? { ...a, sourcePieceId: otherPlayer.id } : a
              ),
            };
          }
          return {
            ...s,
            pieces: s.pieces.map((p) =>
              p.id === targetArrow.sourcePieceId
                ? { ...p, x: pt.x, y: pt.y }
                : p
            ),
          };
        }

        return {
          ...s,
          pieces: s.pieces.map((p) =>
            p.type === "ball" ? { ...p, x: pt.x, y: pt.y } : p
          ),
        };
      }, false);
      return;
    }

    if (draggingId && draggingKind === "arrow_body" && arrowBodyDragRef.current) {
      const { startPt, baseArrows, affectedIds } = arrowBodyDragRef.current;
      const dx = pt.x - startPt.x;
      const dy = pt.y - startPt.y;
      updateCurrentStep(
        (s) => ({
          ...s,
          arrows: s.arrows.map((a) => {
            if (!affectedIds.has(a.id)) return a;
            const orig = baseArrows.find((ba) => ba.id === a.id);
            if (!orig) return a;
            return {
              ...a,
              to: {
                x: clampPct(orig.to.x + dx),
                y: clampPct(orig.to.y + dy),
              },
            };
          }),
        }),
        false
      );
      return;
    }

    if (draggingId && draggingKind === "freehand" && freehandDragRef.current) {
      const { startPt, basePoints, minX, maxX, minY, maxY } =
        freehandDragRef.current;
      const rawDx = pt.x - startPt.x;
      const rawDy = pt.y - startPt.y;
      const dx = Math.max(2 - minX, Math.min(98 - maxX, rawDx));
      const dy = Math.max(2 - minY, Math.min(98 - maxY, rawDy));
      updateCurrentStep(
        (s) => ({
          ...s,
          freehandPaths: s.freehandPaths.map((fp) =>
            fp.id === draggingId
              ? {
                  ...fp,
                  points: basePoints.map((bp) => ({
                    x: Number((bp.x + dx).toFixed(2)),
                    y: Number((bp.y + dy).toFixed(2)),
                  })),
                }
              : fp
          ),
        }),
        false
      );
      return;
    }

    if (draftArrowStart) {
      setDraftArrowEnd(pt);
      return;
    }

    if (draftFreehand) {
      setDraftFreehand((prev) => {
        if (!prev || prev.length === 0) return [pt];
        const last = prev[prev.length - 1];
        if (tacticalDist(last, pt) < 0.45) return prev;
        return [...prev, pt];
      });
    }
  }

  function handleSvgPointerUp(e: React.PointerEvent<SVGSVGElement>) {
    if (!editable) return;
    const releasePt = getSvgPoint(e);
    const rawDown = pointerDownRawRef.current;
    const tapPieceId = pointerDownTapPieceRef.current;
    pointerDownRawRef.current = null;
    pointerDownTapPieceRef.current = null;

    if (draggingId) {
      // Re-run full physical ball & chain validation once drag settles
      updateCurrentStep((s) => s, true);
      setDraggingId(null);
      setDraggingKind(null);
      carriedBallOffsetRef.current = null;
      arrowBodyDragRef.current = null;
      freehandDragRef.current = null;
      return;
    }

    if (draftArrowStart && draftArrowEnd) {
      const fingerTravel = rawDown ? tacticalDist(rawDown, releasePt) : 99;
      const arrowLen = tacticalDist(draftArrowStart, releasePt);

      // Stationary tap on a player switches selection cleanly instead of creating an accidental arrow
      if (fingerTravel < 2.2) {
        if (tapPieceId) {
          setSelectedPieceId(tapPieceId);
          setSelectedArrowId(null);
        }
        setDraftArrowStart(null);
        setDraftArrowEnd(null);
        setDraftArrowSourcePieceId(undefined);
        return;
      }

      if (arrowLen >= 2.5) {
        const kind: TacticalArrowKind =
          tool === "arrow_run" || tool === "arrow_screen"
            ? "run"
            : tool === "arrow_dribble"
            ? "dribble"
            : tool === "arrow_shot"
            ? "shot"
            : "pass";
        const variant: TacticalArrowVariant | undefined =
          tool === "arrow_screen"
            ? "screen"
            : tool === "arrow_kick"
            ? "kick"
            : undefined;

        let snappedEnd: TacticalPoint = { x: releasePt.x, y: releasePt.y };

        // Soft magnet snap for clean tactical connections:
        // - Pass snaps to target teammate's effective arrival position if close
        // - Off-ball run snaps to ball's effective arrival position if running onto a pass/loose ball
        if (kind === "pass") {
          for (const [pid, pEnd] of actionState.playerEndPos.entries()) {
            if (
              pid !== draftArrowSourcePieceId &&
              tacticalDist(releasePt, pEnd) <= 3.5
            ) {
              snappedEnd = { x: pEnd.x, y: pEnd.y };
              break;
            }
          }
        } else if (
          kind === "run" &&
          variant !== "screen" &&
          actionState.ballEndPos &&
          tacticalDist(releasePt, actionState.ballEndPos) <= 3.5
        ) {
          snappedEnd = {
            x: actionState.ballEndPos.x,
            y: actionState.ballEndPos.y,
          };
        }

        const newArrowId = uid("arr");
        updateCurrentStep((s) => ({
          ...s,
          arrows: [
            ...s.arrows,
            {
              id: newArrowId,
              kind,
              variant,
              from: draftArrowStart,
              to: snappedEnd,
              sourcePieceId: draftArrowSourcePieceId,
            },
          ],
        }));
      }

      setDraftArrowStart(null);
      setDraftArrowEnd(null);
      setDraftArrowSourcePieceId(undefined);
      return;
    }

    if (draftFreehand) {
      const finalPoints =
        draftFreehand.length === 1 &&
        tacticalDist(draftFreehand[0], releasePt) >= 0.8
          ? [draftFreehand[0], releasePt]
          : draftFreehand;
      if (finalPoints.length >= 2) {
        updateCurrentStep((s) => ({
          ...s,
          freehandPaths: [
            ...s.freehandPaths,
            {
              id: uid("fh"),
              points: finalPoints,
              color: brushColor,
              width: brushWidth,
              dashed: brushDashed,
            },
          ],
        }));
      }
    }
    setDraftFreehand(null);
  }

  function handleTogglePlay() {
    if (!canAnimate) return;
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      if (animProgress >= playbackSteps.length - 1 || animProgress < 0) {
        setAnimProgress(0);
      }
      setIsPlaying(true);
    }
  }

  function handleResetPlay() {
    setIsPlaying(false);
    setAnimProgress(0);
    setStepIndex(0);
  }

  const renderArrowPath = (
    from: TacticalPoint,
    to: TacticalPoint,
    kind: TacticalArrowKind,
    variant?: TacticalArrowVariant
  ) => {
    if (variant === "kick") {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy);
      if (len < 2) return `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
      const lift = Math.min(10, len * 0.24);
      const cx = (from.x + to.x) / 2;
      const cy = (from.y + to.y) / 2 - lift;
      return `M ${from.x} ${from.y} Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${to.x} ${to.y}`;
    }
    if (kind === "dribble") {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy);
      if (len < 2) return `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
      const ux = dx / len;
      const uy = dy / len;
      const px = -uy;
      const py = ux;
      const waves = Math.max(2, Math.min(8, Math.floor(len / 4.5)));
      const amp = 1.35;
      let d = `M ${from.x} ${from.y}`;
      for (let i = 0; i < waves; i++) {
        const t1 = (i + 0.5) / waves;
        const t2 = (i + 1) / waves;
        const sign = i % 2 === 0 ? 1 : -1;
        const cx = from.x + dx * t1 + px * amp * sign;
        const cy = from.y + dy * t1 + py * amp * sign;
        const ex = from.x + dx * t2;
        const ey = from.y + dy * t2;
        d += ` Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${ex.toFixed(2)} ${ey.toFixed(2)}`;
      }
      return d;
    }
    return `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
  };

  const piecePalette = useMemo(() => {
    const items: Array<{ type: TacticalPieceType; label: string }> = [
      { type: "team_a", label: "Eq. A" },
      { type: "team_b", label: "Eq. B" },
    ];
    if (sportCfg.hasGoalkeeper) {
      items.push({ type: "gk", label: sportCfg.gkLabel });
    }
    items.push(
      { type: "ball", label: sportCfg.ballLabel },
      { type: "cone", label: "Cono" },
      { type: "hurdle", label: sportCfg.hurdleLabel },
      { type: "ring", label: "Aro" }
    );
    return items;
  }, [sportCfg]);

  const TOOL_BUTTONS = useMemo(() => {
    const list: Array<{
      id: EditorTool;
      label: string;
      title: string;
      icon: typeof MousePointer2;
    }> = [
      {
        id: "move",
        label: "Mover",
        title: "Mover fichas o editar y ajustar flechas y trazos existentes",
        icon: MousePointer2,
      },
      {
        id: "arrow_run",
        label: sportCfg.tools.run,
        title: `${sportCfg.tools.run} sin balón (ataque o equipo rival)`,
        icon: MoveUpRight,
      },
    ];
    if (sportCfg.tools.hasScreen) {
      list.push({
        id: "arrow_screen",
        label: "Cortina",
        title: "Bloqueo / Cortina (Pick & Roll) con tope en T",
        icon: Minus,
      });
    }
    list.push(
      {
        id: "arrow_dribble",
        label: sportCfg.tools.dribble,
        title: `${sportCfg.tools.dribble} trasladando ${sportCfg.ballLabel.toLowerCase()}`,
        icon: Waves,
      },
      {
        id: "arrow_pass",
        label: sportCfg.tools.pass,
        title: `${sportCfg.tools.pass} desde la posición actual`,
        icon: ArrowRight,
      }
    );
    if (sportCfg.tools.hasKick) {
      list.push({
        id: "arrow_kick",
        label: "Kick",
        title: "Patada táctica / Kick aéreo al espacio",
        icon: CornerRightUp,
      });
    }
    list.push(
      {
        id: "arrow_shot",
        label: sportCfg.tools.shot,
        title: `${sportCfg.tools.shot} (cierra la secuencia del balón en el paso)`,
        icon: Target,
      },
      {
        id: "freehand",
        label: "Trazo",
        title: "Dibujo libre táctico",
        icon: Pencil,
      },
      {
        id: "label",
        label: "Texto",
        title: "Etiqueta de zona o indicación",
        icon: Type,
      }
    );
    return list;
  }, [sportCfg]);

  const selectedPieceObj = useMemo(
    () => currentStep?.pieces.find((pc) => pc.id === selectedPieceId),
    [currentStep, selectedPieceId]
  );

  const selectedFreehandObj = useMemo(
    () =>
      selectedFreehandId
        ? (currentStep?.freehandPaths ?? []).find(
            (fp) => fp.id === selectedFreehandId
          )
        : undefined,
    [currentStep, selectedFreehandId]
  );

  const selectedArrowIndex = useMemo(
    () =>
      selectedArrowId
        ? (currentStep?.arrows ?? []).findIndex((a) => a.id === selectedArrowId)
        : -1,
    [currentStep, selectedArrowId]
  );

  const helperHint = useMemo(() => {
    if (!editable) return "";
    if (selectedFreehandObj && tool === "move") {
      return "Trazo seleccionado: arrástralo para moverlo por la cancha, cámbiale color/grosor/estilo arriba o toca × para borrarlo.";
    }
    if (selectedArrowIndex >= 0 && tool === "move") {
      return `Flecha #${
        selectedArrowIndex + 1
      } seleccionada: arrastra sus extremos (o el cuerpo) para editarla, o toca × para eliminarla.`;
    }
    if (tool === "freehand") {
      return "Lápiz activo: elige color, grosor o punteado arriba y dibuja en la cancha. Pasa a 'Mover' para tocar y arrastrar cualquier línea concreta.";
    }
    if (tool === "arrow_run") {
      if (selectedPieceObj && isTacticalPlayer(selectedPieceObj)) {
        const teamTag =
          selectedPieceObj.type === "team_b"
            ? "Rival"
            : selectedPieceObj.type === "gk"
            ? "Arquero"
            : "Jugador";
        const chainLen =
          actionState.playerChains.get(selectedPieceObj.id)?.length ?? 0;
        return chainLen > 0
          ? `${teamTag} #${
              selectedPieceObj.label || ""
            }: arrastra para encadenar su movimiento #${
              chainLen + 1
            } desde donde termina el anterior, o toca otro jugador.`
          : `${teamTag} #${
              selectedPieceObj.label || ""
            }: arrastra hacia donde se desmarca o presiona (sale desde su posición).`;
      }
      return "Toca o arrastra desde cualquier jugador (propio o rival) para trazar su carrera.";
    }
    if (tool === "arrow_dribble") {
      if (actionState.shotCompleted) {
        return "La jugada del balón en este paso ya cierra con un disparo al arco. Puedes editar el tiro o usar '+ Agregar paso'.";
      }
      if (actionState.kickerAtBallId) {
        const carrier = currentStep?.pieces.find(
          (p) => p.id === actionState.kickerAtBallId
        );
        return `Conducción con #${
          carrier?.label || ""
        }: arrastra la ruta con balón (puedes encadenar varios cambios de dirección).`;
      }
      return "Para conducir, un jugador debe tener el balón cerca (usa 'Dar balón' o pásasela antes).";
    }
    if (tool === "arrow_pass" || tool === "arrow_shot") {
      if (actionState.shotCompleted) {
        return "Este paso ya termina con un disparo al arco (un solo balón en juego). Toca el número del tiro para editarlo o agrega otro paso.";
      }
      if (actionState.kickerAtBallId) {
        const kicker = currentStep?.pieces.find(
          (p) => p.id === actionState.kickerAtBallId
        );
        return `${
          tool === "arrow_shot" ? "Tiro" : "Pase"
        } de #${
          kicker?.label || ""
        }: arrastra hacia el destino (se ejecutará recién cuando el jugador y el balón lleguen al punto).`;
      }
      return "Ningún jugador tiene el balón en ese punto. Usa Conducción para trasladarla o acerca un jugador al balón.";
    }
    return "Toca cualquier ficha, flecha o línea dibujada para moverla, editarla o borrarla individualmente.";
  }, [
    editable,
    selectedFreehandObj,
    selectedArrowIndex,
    tool,
    selectedPieceObj,
    actionState,
    currentStep,
  ]);

  const pieceById = useMemo(
    () => new Map((displayedStep?.pieces ?? []).map((p) => [p.id, p])),
    [displayedStep]
  );

  // Keyboard shortcuts (PC): 1..9 switch tools, Ctrl/Cmd+Z undo, Esc -> Mover, Del/Backspace delete
  useEffect(() => {
    if (!editable) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleSmartUndo();
        return;
      }
      if (e.key === "Escape") {
        setTool("move");
        setSelectedPieceId(null);
        setSelectedArrowId(null);
        setSelectedFreehandId(null);
        return;
      }
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        (selectedPieceId || selectedArrowId || selectedFreehandId)
      ) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < TOOL_BUTTONS.length) {
          e.preventDefault();
          setTool(TOOL_BUTTONS[idx].id);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    editable,
    selectedPieceId,
    selectedArrowId,
    selectedFreehandId,
    stepIndex,
    steps,
    TOOL_BUTTONS,
  ]);

  const hasDrawings =
    (currentStep?.arrows.length ?? 0) > 0 ||
    (currentStep?.freehandPaths.length ?? 0) > 0;
  const showPencilOptions = tool === "freehand" || Boolean(selectedFreehandObj);

  const renderPencilOptionsContent = (compactVertical = false) => {
    const isDashed = selectedFreehandObj
      ? Boolean(selectedFreehandObj.dashed)
      : brushDashed;
    return (
      <div className={compactVertical ? "space-y-2" : "flex flex-wrap items-center justify-between gap-2"}>
        <div className={compactVertical ? "space-y-2" : "flex flex-wrap items-center gap-2"}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {selectedFreehandObj ? "Editar trazo" : "Lápiz"}
            </span>
            {compactVertical && selectedFreehandObj && (
              <button
                type="button"
                onClick={() => handleDeleteFreehand(selectedFreehandObj.id)}
                className="text-[10px] font-semibold text-red-400 hover:underline"
              >
                Borrar
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {FREEHAND_COLORS.map((swatch) => {
              const activeColor = selectedFreehandObj
                ? selectedFreehandObj.color
                : brushColor;
              const isActive = activeColor === swatch.id;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  title={`Color: ${swatch.label}`}
                  aria-label={`Color ${swatch.label}`}
                  onClick={() => {
                    setBrushColor(swatch.id);
                    if (selectedFreehandObj) {
                      updateSelectedFreehandStyle({ color: swatch.id });
                    }
                  }}
                  className={`h-5 w-5 rounded-full border transition-transform ${
                    isActive
                      ? "scale-110 ring-2 ring-white border-zinc-950"
                      : "border-white/25 opacity-80 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: swatch.id }}
                />
              );
            })}
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {FREEHAND_WIDTHS.map((w) => {
              const activeWidth = selectedFreehandObj
                ? selectedFreehandObj.width ?? 0.75
                : brushWidth;
              const isActive = Math.abs(activeWidth - w.value) < 0.12;
              return (
                <button
                  key={w.label}
                  type="button"
                  onClick={() => {
                    setBrushWidth(w.value);
                    if (selectedFreehandObj) {
                      updateSelectedFreehandStyle({ width: w.value });
                    }
                  }}
                  className={`h-6 rounded-md px-2 text-[10px] font-semibold transition-colors ${
                    isActive
                      ? "bg-foreground text-background"
                      : "bg-secondary/70 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {w.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                const nextDashed = !isDashed;
                setBrushDashed(nextDashed);
                if (selectedFreehandObj) {
                  updateSelectedFreehandStyle({ dashed: nextDashed });
                }
              }}
              className={`h-6 rounded-md px-2 text-[10px] font-semibold transition-colors ${
                isDashed
                  ? "bg-foreground text-background"
                  : "bg-secondary/70 text-muted-foreground hover:text-foreground"
              }`}
              title="Alternar entre línea continua o punteada"
            >
              {isDashed ? "Punteado" : "Continuo"}
            </button>
          </div>
        </div>

        {!compactVertical && (
          <div className="flex items-center gap-1.5">
            {selectedFreehandObj ? (
              <button
                type="button"
                onClick={() => handleDeleteFreehand(selectedFreehandObj.id)}
                className="flex h-6 items-center gap-1 rounded-md bg-red-500/15 px-2 text-[11px] font-semibold text-red-400 hover:bg-red-500/25"
              >
                <Trash2 className="h-3 w-3" />
                Borrar trazo
              </button>
            ) : (
              (currentStep?.freehandPaths.length ?? 0) > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleUndoLastFreehand}
                    className="flex h-6 items-center gap-1 rounded-md border border-border bg-secondary/70 px-2 text-[11px] font-semibold hover:bg-secondary"
                  >
                    <Undo2 className="h-3 w-3" />
                    Último
                  </button>
                  <button
                    type="button"
                    onClick={handleClearFreehandOnly}
                    className="flex h-6 items-center gap-1 rounded-md bg-red-500/15 px-2 text-[11px] font-semibold text-red-400 hover:bg-red-500/25"
                  >
                    <Eraser className="h-3 w-3" />
                    Todos
                  </button>
                </>
              )
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={
        editable
          ? "flex flex-col lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:items-start gap-2.5 lg:gap-3"
          : "space-y-2.5"
      }
    >
      {/* DESKTOP SIDE RAIL (Always visible next to pitch — zero scrolling to switch tools/pieces) */}
      {editable && (
        <aside className="hidden lg:flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-2.5 shadow-sm max-h-[calc(100vh-10rem)] overflow-y-auto">
          {/* Tools Grid */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Herramientas
              </span>
              <span className="text-[10px] text-muted-foreground/70">1–{TOOL_BUTTONS.length}</span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {TOOL_BUTTONS.map((btn, idx) => {
                const Icon = btn.icon;
                const active = tool === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    title={`${btn.title} (${idx + 1})`}
                    onClick={() => setTool(btn.id)}
                    className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold transition-colors border border-transparent text-left truncate"
                    style={{
                      backgroundColor: active
                        ? "var(--brand-accent)"
                        : "var(--secondary)",
                      color: active
                        ? "var(--brand-accent-fg)"
                        : "var(--foreground)",
                    }}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{btn.label}</span>
                  </button>
                );
              })}
            </div>

            {tool === "label" && (
              <input
                value={pendingLabelText}
                onChange={(e) => setPendingLabelText(e.target.value)}
                placeholder="Texto de etiqueta..."
                className="w-full h-8 rounded-lg border border-input bg-secondary px-2 text-xs"
              />
            )}
          </div>

          {/* Pencil / Stroke Options (contextual) */}
          {showPencilOptions && (
            <div className="rounded-xl border border-border/80 bg-secondary/35 p-2">
              {renderPencilOptionsContent(true)}
            </div>
          )}

          {/* Quick Actions */}
          <div className="space-y-1 border-t border-border/70 pt-2">
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                title="Deshacer (Ctrl+Z)"
                disabled={!hasDrawings}
                onClick={handleSmartUndo}
                className="flex h-7 items-center justify-center gap-1 rounded-lg border border-border/70 bg-secondary/40 text-[11px] font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-35"
              >
                <Undo2 className="h-3 w-3" />
                Deshacer
              </button>
              <button
                type="button"
                title="Borrar elemento seleccionado (Supr)"
                disabled={!selectedPieceId && !selectedArrowId && !selectedFreehandId}
                onClick={handleDeleteSelected}
                className="flex h-7 items-center justify-center gap-1 rounded-lg border border-border/70 bg-secondary/40 text-[11px] font-semibold text-red-400 hover:bg-red-500/10 disabled:opacity-30 disabled:text-muted-foreground"
              >
                <Trash2 className="h-3 w-3" />
                Borrar
              </button>
            </div>
            {((currentStep?.freehandPaths.length ?? 0) > 0 ||
              (currentStep?.arrows.length ?? 0) > 0) && (
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  disabled={(currentStep?.freehandPaths.length ?? 0) === 0}
                  onClick={handleClearFreehandOnly}
                  title="Borrar solo trazos de lápiz"
                  className="flex h-6 items-center justify-center gap-1 rounded-md text-[10px] font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30"
                >
                  <Eraser className="h-3 w-3" />
                  Trazos
                </button>
                <button
                  type="button"
                  disabled={(currentStep?.arrows.length ?? 0) === 0}
                  onClick={handleClearArrowsOnly}
                  title="Borrar solo flechas"
                  className="flex h-6 items-center justify-center gap-1 rounded-md text-[10px] font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30"
                >
                  <Eraser className="h-3 w-3" />
                  Flechas
                </button>
              </div>
            )}
          </div>

          {/* Pieces Palette */}
          <div className="space-y-1.5 border-t border-border/70 pt-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Fichas
              </span>
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-muted-foreground">N°</span>
                <input
                  value={nextJersey}
                  onChange={(e) => setNextJersey(e.target.value.slice(0, 2))}
                  title="Dorsal para nuevas fichas"
                  className="w-8 h-6 rounded-md border border-input bg-secondary text-center text-[11px] font-bold tabular-metrics"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {piecePalette.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  title={`Arrastra o toca para agregar ${item.label}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setPaletteDragType(item.type);
                  }}
                  onClick={() => spawnPieceAt(item.type, { x: 50, y: 50 })}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-border/60 bg-secondary/45 px-1.5 text-[11px] font-medium hover:bg-secondary active:scale-95 transition-transform cursor-grab truncate"
                >
                  <PieceMiniIcon
                    type={item.type}
                    jersey={nextJersey}
                    sport={sport}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Selected Player Quick Controls */}
          {selectedPieceObj && isTacticalPlayer(selectedPieceObj) && (
            <div className="space-y-1.5 border-t border-border/70 pt-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-0.5">
                Ficha seleccionada
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  value={selectedPieceObj.label ?? ""}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, 4);
                    updateCurrentStep((st) => ({
                      ...st,
                      pieces: st.pieces.map((pc) =>
                        pc.id === selectedPieceObj.id
                          ? { ...pc, label: val }
                          : pc
                      ),
                    }));
                  }}
                  placeholder="N°"
                  title="Editar dorsal o rol"
                  className="w-11 h-7 rounded-lg border border-input bg-secondary px-1 text-center text-xs font-bold"
                />
                <button
                  type="button"
                  onClick={giveBallToSelectedPlayer}
                  title={`Colocar ${sportCfg.ballLabel.toLowerCase()} en este jugador`}
                  className="flex-1 flex h-7 items-center justify-center gap-1 rounded-lg border border-border bg-secondary/70 px-2 text-[11px] font-semibold hover:bg-secondary truncate"
                >
                  <CircleDot className="h-3 w-3 text-brand-accent shrink-0" />
                  <span className="truncate">Dar {sportCfg.ballLabel.toLowerCase()}</span>
                </button>
              </div>
            </div>
          )}

          {/* Compact Contextual Tip */}
          <p className="border-t border-border/70 pt-2 text-[10.5px] leading-snug text-muted-foreground">
            {helperHint}
          </p>
        </aside>
      )}

      {/* MOBILE / TABLET COMPACT TOOLBAR (Single tight card above the pitch) */}
      {editable && (
        <div className="lg:hidden rounded-2xl border border-border bg-card p-2 space-y-1.5 shadow-sm">
          {/* Row 1: Scrollable Tools Strip */}
          <div className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1 shrink-0">
              {TOOL_BUTTONS.map((btn) => {
                const Icon = btn.icon;
                const active = tool === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    title={btn.title}
                    onClick={() => setTool(btn.id)}
                    className="flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition-colors"
                    style={{
                      backgroundColor: active
                        ? "var(--brand-accent)"
                        : "transparent",
                      color: active ? "var(--brand-accent-fg)" : "var(--foreground)",
                    }}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{btn.label}</span>
                  </button>
                );
              })}

              {tool === "label" && (
                <input
                  value={pendingLabelText}
                  onChange={(e) => setPendingLabelText(e.target.value)}
                  placeholder="Texto..."
                  className="ml-1 h-7 w-24 rounded-lg border border-input bg-secondary px-2 text-xs"
                />
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0 border-l border-border pl-1.5">
              <button
                type="button"
                title="Deshacer"
                disabled={!hasDrawings}
                onClick={handleSmartUndo}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary disabled:opacity-35"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>

              {(selectedPieceId || selectedArrowId || selectedFreehandId) && (
                <button
                  type="button"
                  title="Eliminar selección"
                  onClick={handleDeleteSelected}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}

              {(currentStep?.freehandPaths.length ?? 0) > 0 && (
                <button
                  type="button"
                  title="Borrar trazos"
                  onClick={handleClearFreehandOnly}
                  className="flex h-8 items-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold text-muted-foreground hover:bg-secondary"
                >
                  <Eraser className="h-3 w-3" />
                  <span>Trazos</span>
                </button>
              )}

              {(currentStep?.arrows.length ?? 0) > 0 && (
                <button
                  type="button"
                  title="Borrar flechas"
                  onClick={handleClearArrowsOnly}
                  className="flex h-8 items-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold text-muted-foreground hover:bg-secondary"
                >
                  <Eraser className="h-3 w-3" />
                  <span>Flechas</span>
                </button>
              )}
            </div>
          </div>

          {showPencilOptions && (
            <div className="rounded-xl border border-border/80 bg-secondary/35 px-2 py-1.5">
              {renderPencilOptionsContent(false)}
            </div>
          )}

          {/* Row 2: Compact Piece Strip */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-t border-border/70 pt-1.5">
            <div className="flex items-center gap-1 pr-1.5 mr-0.5 border-r border-border shrink-0">
              <span className="text-[10px] font-semibold text-muted-foreground">
                N°
              </span>
              <input
                value={nextJersey}
                onChange={(e) => setNextJersey(e.target.value.slice(0, 2))}
                title="Dorsal para nuevas fichas"
                className="w-8 h-7 rounded-md border border-input bg-secondary text-center text-xs font-bold tabular-metrics"
              />
            </div>

            {piecePalette.map((item) => (
              <button
                key={item.type}
                type="button"
                title={`Arrastra o toca para agregar ${item.label}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  setPaletteDragType(item.type);
                }}
                onClick={() => spawnPieceAt(item.type, { x: 50, y: 50 })}
                className="flex h-7 shrink-0 items-center gap-1 rounded-lg border border-border/60 bg-secondary/50 px-1.5 text-[11px] font-medium active:scale-95 transition-transform"
              >
                <PieceMiniIcon
                  type={item.type}
                  jersey={nextJersey}
                  sport={sport}
                />
                <span>{item.label}</span>
              </button>
            ))}

            {selectedPieceObj && isTacticalPlayer(selectedPieceObj) && (
              <div className="flex items-center gap-1 shrink-0 border-l border-border pl-1.5 ml-0.5">
                <input
                  value={selectedPieceObj.label ?? ""}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, 4);
                    updateCurrentStep((st) => ({
                      ...st,
                      pieces: st.pieces.map((pc) =>
                        pc.id === selectedPieceObj.id
                          ? { ...pc, label: val }
                          : pc
                      ),
                    }));
                  }}
                  placeholder="N°"
                  className="w-10 h-7 rounded-md border border-input bg-secondary px-1 text-center text-xs font-bold"
                />
                <button
                  type="button"
                  onClick={giveBallToSelectedPlayer}
                  className="flex h-7 items-center gap-1 rounded-md border border-border bg-secondary/70 px-2 text-[11px] font-semibold"
                >
                  <CircleDot className="h-3 w-3 text-brand-accent" />
                  <span>{sportCfg.ballLabel}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* RIGHT MAIN STAGE (Court sized to fit viewport without scrolling on PC) */}
      <div className="min-w-0 space-y-2">
        <div
          className="relative rounded-2xl overflow-hidden border border-border select-none touch-none flex items-center justify-center"
          style={{ backgroundColor: getSportSurfaceBg(sport) }}
        >
          <svg
            ref={svgRef}
            viewBox="0 0 100 66"
            onPointerDown={handleSvgPointerDown}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
            onPointerCancel={handleSvgPointerUp}
            className={`w-full h-auto block touch-none ${
              editable ? "lg:max-h-[calc(100vh-13.5rem)] lg:w-auto lg:max-w-full" : ""
            } ${editable && tool !== "move" ? "cursor-crosshair" : ""}`}
          >
          <defs>
            <marker
              id="arrow-head-accent"
              markerWidth="5.5"
              markerHeight="5.5"
              refX="4.3"
              refY="2.75"
              orient="auto"
            >
              <path d="M0,0 L5.5,2.75 L0,5.5 Z" fill="var(--brand-accent)" />
            </marker>
            <marker
              id="arrow-head-light"
              markerWidth="5.5"
              markerHeight="5.5"
              refX="4.3"
              refY="2.75"
              orient="auto"
            >
              <path d="M0,0 L5.5,2.75 L0,5.5 Z" fill="#FAFAFA" />
            </marker>
            <marker
              id="arrow-head-comp"
              markerWidth="5.5"
              markerHeight="5.5"
              refX="4.3"
              refY="2.75"
              orient="auto"
            >
              <path
                d="M0,0 L5.5,2.75 L0,5.5 Z"
                fill="var(--brand-complementary)"
              />
            </marker>
            <marker
              id="arrow-head-shot"
              markerWidth="5.5"
              markerHeight="5.5"
              refX="4.3"
              refY="2.75"
              orient="auto"
            >
              <path d="M0,0 L5.5,2.75 L0,5.5 Z" fill="#EF4444" />
            </marker>
            <marker
              id="arrow-head-kick"
              markerWidth="5.5"
              markerHeight="5.5"
              refX="4.3"
              refY="2.75"
              orient="auto"
            >
              <path d="M0,0 L5.5,2.75 L0,5.5 Z" fill="#FACC15" />
            </marker>
            <marker
              id="arrow-head-screen"
              markerWidth="4"
              markerHeight="7"
              refX="1.2"
              refY="3.5"
              orient="auto"
            >
              <line
                x1="1.2"
                y1="0.4"
                x2="1.2"
                y2="6.6"
                stroke="#FAFAFA"
                strokeWidth="1.35"
                strokeLinecap="round"
              />
            </marker>
            <marker
              id="arrow-head-screen-comp"
              markerWidth="4"
              markerHeight="7"
              refX="1.2"
              refY="3.5"
              orient="auto"
            >
              <line
                x1="1.2"
                y1="0.4"
                x2="1.2"
                y2="6.6"
                stroke="var(--brand-complementary)"
                strokeWidth="1.35"
                strokeLinecap="round"
              />
            </marker>
          </defs>

          {/* Sport-specific Court / Field Surface & Markings */}
          <SvgSportSurface sport={sport} pitchType={pitchType} />

          {/* Freehand drawings (selectable, movable, restyleable, and individually deletable) */}
          {(displayedStep?.freehandPaths ?? []).map((fp) => {
            if (!fp.points || fp.points.length === 0) return null;
            const pathD = renderFreehandSvgPath(fp.points);
            const isSelected =
              editable && !isPlaying && selectedFreehandId === fp.id;
            const strokeW = fp.width ?? 0.75;

            let minX = 100;
            let maxX = 0;
            let minY = 100;
            let maxY = 0;
            for (const p of fp.points) {
              if (p.x < minX) minX = p.x;
              if (p.x > maxX) maxX = p.x;
              if (p.y < minY) minY = p.y;
              if (p.y > maxY) maxY = p.y;
            }
            const delBtnX = Math.min(96, Math.max(4, maxX + 1.8));
            const delBtnY = Math.min(62, Math.max(4, minY * 0.66 - 1.8));

            return (
              <g key={fp.id}>
                {/* Wide touch-friendly hit area to select & drag this specific stroke in `Mover` mode */}
                {editable && !isPlaying && tool === "move" && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth="6.0"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="cursor-grab"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      captureSvgPointer(e.pointerId);
                      const pt = getSvgPoint(e);
                      setSelectedPieceId(null);
                      setSelectedArrowId(null);
                      setSelectedFreehandId(fp.id);
                      freehandDragRef.current = {
                        startPt: pt,
                        basePoints: fp.points.map((bp) => ({ ...bp })),
                        minX,
                        maxX,
                        minY,
                        maxY,
                      };
                      setDraggingId(fp.id);
                      setDraggingKind("freehand");
                    }}
                  />
                )}

                {isSelected && (
                  <>
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth={strokeW + 1.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity="0.32"
                      className="pointer-events-none"
                    />
                    <rect
                      x={Math.max(1, minX - 1.4)}
                      y={Math.max(1, minY * 0.66 - 1.4)}
                      width={Math.max(2.8, maxX - minX + 2.8)}
                      height={Math.max(2.8, (maxY - minY) * 0.66 + 2.8)}
                      rx="1.2"
                      fill="none"
                      stroke="rgba(255,255,255,0.45)"
                      strokeWidth="0.32"
                      strokeDasharray="1 0.8"
                      className="pointer-events-none"
                    />
                  </>
                )}

                <path
                  d={pathD}
                  fill="none"
                  stroke={fp.color || "#FAFAFA"}
                  strokeWidth={strokeW}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={fp.dashed ? "2.1 1.4" : undefined}
                  strokeOpacity="0.92"
                  className="pointer-events-none"
                />

                {isSelected && tool === "move" && (
                  <g
                    transform={`translate(${delBtnX}, ${delBtnY})`}
                    className="cursor-pointer"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      handleDeleteFreehand(fp.id);
                    }}
                  >
                    <circle r="4.6" fill="transparent" />
                    <circle
                      r="2.05"
                      fill="#EF4444"
                      stroke="#09090B"
                      strokeWidth="0.4"
                    />
                    <text
                      y="0.82"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="2.6"
                      fontWeight="800"
                    >
                      ×
                    </text>
                  </g>
                )}
              </g>
            );
          })}
          {draftFreehand && draftFreehand.length > 0 && (
            <path
              d={renderFreehandSvgPath(draftFreehand)}
              fill="none"
              stroke={brushColor}
              strokeWidth={brushWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={brushDashed ? "2.1 1.4" : undefined}
              strokeOpacity="0.92"
              className="pointer-events-none"
            />
          )}

          {/* Ghost arrival marker for the single ball when moved by pass/dribble (while editing) */}
          {editable &&
            !isPlaying &&
            actionState.ballMoved &&
            !actionState.shotCompleted &&
            actionState.ballEndPos && (
              <g
                transform={`translate(${actionState.ballEndPos.x}, ${
                  actionState.ballEndPos.y * 0.66
                })`}
                opacity={0.78}
                className="pointer-events-none"
              >
                <circle
                  r="1.85"
                  fill="rgba(255,255,255,0.22)"
                  stroke="#FFFFFF"
                  strokeWidth="0.45"
                  strokeDasharray="0.9 0.7"
                />
                <circle r="0.55" fill="#FFFFFF" />
              </g>
            )}

          {/* Ghost arrival markers for players with chained movements (while editing) */}
          {editable &&
            !isPlaying &&
            Array.from(actionState.playerChains.entries()).map(([pid, chain]) => {
              if (chain.length === 0) return null;
              const p = pieceById.get(pid);
              const tip = actionState.playerEndPos.get(pid);
              if (!p || !tip) return null;
              const isActivePlayer = selectedPieceId === pid;
              const strokeColor =
                p.type === "team_a"
                  ? "var(--brand-accent)"
                  : p.type === "team_b"
                  ? "var(--brand-complementary)"
                  : "#E4E4E7";
              return (
                <g
                  key={`ghost_${pid}`}
                  transform={`translate(${tip.x}, ${tip.y * 0.66})`}
                  opacity={isActivePlayer ? 0.9 : 0.5}
                  className="pointer-events-none"
                >
                  <circle
                    r="2.45"
                    fill="rgba(9,9,11,0.55)"
                    stroke={strokeColor}
                    strokeWidth={isActivePlayer ? "0.55" : "0.4"}
                    strokeDasharray="1.1 0.8"
                  />
                  {p.label && (
                    <text
                      y="0.85"
                      textAnchor="middle"
                      fill={strokeColor}
                      fontSize="2.0"
                      fontWeight="800"
                    >
                      {p.label}
                    </text>
                  )}
                </g>
              );
            })}

          {/* Tactical Arrows (chained, numbered, selectable, and editable) */}
          {(displayedStep?.arrows ?? []).map((arr, idx) => {
            const from = { x: arr.from.x, y: arr.from.y * 0.66 };
            const to = { x: arr.to.x, y: arr.to.y * 0.66 };
            const isSelected = editable && !isPlaying && selectedArrowId === arr.id;
            const pathD = renderArrowPath(from, to, arr.kind, arr.variant);
            const srcPiece = arr.sourcePieceId
              ? pieceById.get(arr.sourcePieceId)
              : undefined;
            const isOpponentRun =
              arr.kind === "run" && srcPiece?.type === "team_b";

            const stroke =
              arr.kind === "shot"
                ? "#EF4444"
                : arr.variant === "kick"
                ? "#FACC15"
                : arr.kind === "pass" || arr.kind === "dribble"
                ? "var(--brand-accent)"
                : isOpponentRun
                ? "var(--brand-complementary)"
                : "#FAFAFA";
            const marker =
              arr.kind === "shot"
                ? "url(#arrow-head-shot)"
                : arr.variant === "kick"
                ? "url(#arrow-head-kick)"
                : arr.variant === "screen"
                ? isOpponentRun
                  ? "url(#arrow-head-screen-comp)"
                  : "url(#arrow-head-screen)"
                : arr.kind === "pass" || arr.kind === "dribble"
                ? "url(#arrow-head-accent)"
                : isOpponentRun
                ? "url(#arrow-head-comp)"
                : "url(#arrow-head-light)";

            const midX = from.x + (to.x - from.x) * 0.48;
            const midY = from.y + (to.y - from.y) * 0.48;
            const angle = Math.atan2(to.y - from.y, to.x - from.x);
            // Offset delete button perpendicular to arrow shaft so it never overlaps midpoint or short-arrow handles
            const delX = midX - Math.sin(angle) * 3.4;
            const delY = midY + Math.cos(angle) * 3.4;

            return (
              <g key={arr.id}>
                {/* Generous touch hit target for selecting & moving the arrow in `Mover` mode */}
                {editable && !isPlaying && tool === "move" && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth="6.5"
                    className="cursor-grab"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      captureSvgPointer(e.pointerId);
                      const pt = getSvgPoint(e);
                      setSelectedPieceId(arr.sourcePieceId ?? null);
                      setSelectedArrowId(arr.id);
                      setSelectedFreehandId(null);
                      const curArrows = currentStep?.arrows ?? [];
                      arrowBodyDragRef.current = {
                        startPt: pt,
                        baseArrows: curArrows.map((a) => ({
                          ...a,
                          from: { ...a.from },
                          to: { ...a.to },
                        })),
                        affectedIds: collectDownstreamArrowIds(
                          curArrows,
                          arr.id
                        ),
                      };
                      setDraggingId(arr.id);
                      setDraggingKind("arrow_body");
                    }}
                  />
                )}

                {/* Selection glow */}
                {isSelected && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2.3"
                    strokeOpacity="0.38"
                    strokeLinecap="round"
                  />
                )}

                {arr.kind === "pass" && (
                  <circle
                    cx={from.x}
                    cy={from.y}
                    r="1.1"
                    fill="#FFFFFF"
                    stroke="var(--brand-accent)"
                    strokeWidth="0.45"
                  />
                )}

                <path
                  d={pathD}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={arr.kind === "shot" ? "1.1" : "0.78"}
                  strokeDasharray={
                    arr.variant === "screen"
                      ? undefined
                      : arr.variant === "kick"
                      ? "2.3 1.2"
                      : arr.kind === "run"
                      ? "1.9 1.2"
                      : arr.kind === "pass"
                      ? "3.2 1.1 0.8 1.1"
                      : undefined
                  }
                  markerEnd={marker}
                  className="pointer-events-none"
                />

                {/* Sequence Number Pill (tapping it in ANY tool jumps directly into editing this arrow!) */}
                {editable && !isPlaying && (
                  <g
                    transform={`translate(${midX}, ${midY})`}
                    className="cursor-pointer"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setTool("move");
                      setSelectedPieceId(arr.sourcePieceId ?? null);
                      setSelectedArrowId(arr.id);
                      setSelectedFreehandId(null);
                    }}
                  >
                    <circle r="3.4" fill="transparent" />
                    <circle
                      r="1.65"
                      fill={isSelected ? "var(--brand-accent)" : "#09090B"}
                      stroke={isSelected ? "#09090B" : stroke}
                      strokeWidth="0.38"
                    />
                    <text
                      y="0.65"
                      textAnchor="middle"
                      fill={
                        isSelected ? "var(--brand-accent-fg)" : "#FAFAFA"
                      }
                      fontSize="1.85"
                      fontWeight="800"
                    >
                      {idx + 1}
                    </text>
                  </g>
                )}

                {/* Large Touch-Friendly Edit Handles + Delete Badge when selected in `Mover` mode */}
                {isSelected && tool === "move" && (
                  <>
                    {/* Origin / Elbow Hinge Handle */}
                    <g
                      transform={`translate(${from.x}, ${from.y})`}
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        captureSvgPointer(e.pointerId);
                        setDraggingId(arr.id);
                        setDraggingKind("arrow_from");
                      }}
                    >
                      <circle r="5.2" fill="transparent" />
                      <circle
                        r="2.1"
                        fill="#FFFFFF"
                        stroke="#09090B"
                        strokeWidth="0.5"
                      />
                    </g>

                    {/* Destination Handle */}
                    <g
                      transform={`translate(${to.x}, ${to.y})`}
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        captureSvgPointer(e.pointerId);
                        setDraggingId(arr.id);
                        setDraggingKind("arrow_to");
                      }}
                    >
                      <circle r="5.5" fill="transparent" />
                      <circle
                        r="2.35"
                        fill="var(--brand-accent)"
                        stroke="#09090B"
                        strokeWidth="0.5"
                      />
                    </g>

                    {/* Offset × Delete Button */}
                    <g
                      transform={`translate(${delX}, ${delY})`}
                      className="cursor-pointer"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        handleDeleteArrow(arr.id);
                      }}
                    >
                      <circle r="4.8" fill="transparent" />
                      <circle
                        r="2.15"
                        fill="#EF4444"
                        stroke="#09090B"
                        strokeWidth="0.4"
                      />
                      <text
                        y="0.85"
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize="2.7"
                        fontWeight="800"
                      >
                        ×
                      </text>
                    </g>
                  </>
                )}
              </g>
            );
          })}

          {/* Live Draft Arrow Preview */}
          {draftArrowStart && draftArrowEnd && (
            <path
              d={renderArrowPath(
                { x: draftArrowStart.x, y: draftArrowStart.y * 0.66 },
                { x: draftArrowEnd.x, y: draftArrowEnd.y * 0.66 },
                tool === "arrow_run" || tool === "arrow_screen"
                  ? "run"
                  : tool === "arrow_dribble"
                  ? "dribble"
                  : tool === "arrow_shot"
                  ? "shot"
                  : "pass",
                tool === "arrow_screen"
                  ? "screen"
                  : tool === "arrow_kick"
                  ? "kick"
                  : undefined
              )}
              fill="none"
              stroke={
                tool === "arrow_shot"
                  ? "#EF4444"
                  : tool === "arrow_kick"
                  ? "#FACC15"
                  : tool === "arrow_run" || tool === "arrow_screen"
                  ? "#FAFAFA"
                  : "var(--brand-accent)"
              }
              strokeWidth="0.8"
              strokeDasharray={
                tool === "arrow_dribble" || tool === "arrow_screen"
                  ? undefined
                  : "1.6 1"
              }
              markerEnd={
                tool === "arrow_shot"
                  ? "url(#arrow-head-shot)"
                  : tool === "arrow_kick"
                  ? "url(#arrow-head-kick)"
                  : tool === "arrow_screen"
                  ? "url(#arrow-head-screen)"
                  : tool === "arrow_run"
                  ? "url(#arrow-head-light)"
                  : "url(#arrow-head-accent)"
              }
              className="pointer-events-none"
            />
          )}

          {/* Text labels */}
          {(displayedStep?.labels ?? []).map((lbl) => (
            <g
              key={lbl.id}
              transform={`translate(${lbl.x}, ${lbl.y * 0.66})`}
              onPointerDown={(e) => {
                if (!editable || tool !== "move") return;
                e.stopPropagation();
                captureSvgPointer(e.pointerId);
                setSelectedPieceId(lbl.id);
                setSelectedArrowId(null);
                setSelectedFreehandId(null);
                setDraggingId(lbl.id);
                setDraggingKind("label");
              }}
              className={editable && tool === "move" ? "cursor-grab" : ""}
            >
              <text
                textAnchor="middle"
                fill="#FAFAFA"
                fontSize="2.7"
                fontWeight="700"
                style={{
                  paintOrder: "stroke",
                  stroke: "#09090B",
                  strokeWidth: "0.7px",
                }}
              >
                {lbl.text}
              </text>
            </g>
          ))}

          {/* Ghost Preview when dragging a piece from the piece bar */}
          {paletteDragType && paletteGhostPt && (
            <g
              transform={`translate(${paletteGhostPt.x}, ${
                paletteGhostPt.y * 0.66
              })`}
              opacity="0.75"
              className="pointer-events-none"
            >
              <circle
                r="3.2"
                fill="none"
                stroke="var(--brand-accent)"
                strokeWidth="0.5"
                strokeDasharray="1 0.8"
              />
            </g>
          )}

          {/* Pieces */}
          {renderedPieces.map((piece) => {
            const py = piece.y * 0.66;
            const isSelected = editable && !isPlaying && selectedPieceId === piece.id;

            return (
              <g
                key={piece.id}
                transform={`translate(${piece.x}, ${py})`}
                onPointerDown={(e) => {
                  if (!editable || isPlaying) return;
                  if (tool === "move") {
                    e.stopPropagation();
                    captureSvgPointer(e.pointerId);
                    if (isTacticalPlayer(piece) && currentStep) {
                      const ball = currentStep.pieces.find(
                        (bp) => bp.type === "ball"
                      );
                      if (ball && tacticalDist(piece, ball) <= 4.2) {
                        carriedBallOffsetRef.current = {
                          ballId: ball.id,
                          dx: ball.x - piece.x,
                          dy: ball.y - piece.y,
                        };
                      } else {
                        carriedBallOffsetRef.current = null;
                      }
                    } else {
                      carriedBallOffsetRef.current = null;
                    }
                    setSelectedPieceId(piece.id);
                    setSelectedArrowId(null);
                    setSelectedFreehandId(null);
                    setDraggingId(piece.id);
                    setDraggingKind("piece");
                  }
                }}
                className={editable && tool === "move" ? "cursor-grab" : ""}
              >
                {/* Generous invisible touch hit area for mobile fingers */}
                {editable && tool === "move" && (
                  <circle r="4.6" fill="transparent" />
                )}

                {isSelected && (
                  <circle
                    r="3.8"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="0.5"
                    strokeDasharray="1.1 0.8"
                  />
                )}

                {piece.type === "team_a" && (
                  <>
                    <circle
                      r="2.6"
                      fill="var(--brand-accent)"
                      stroke="#09090B"
                      strokeWidth="0.45"
                    />
                    {piece.label && (
                      <text
                        y="0.95"
                        textAnchor="middle"
                        fill="var(--brand-accent-fg)"
                        fontSize="2.4"
                        fontWeight="800"
                      >
                        {piece.label}
                      </text>
                    )}
                  </>
                )}

                {piece.type === "team_b" && (
                  <>
                    <circle
                      r="2.6"
                      fill="var(--brand-complementary)"
                      stroke="#09090B"
                      strokeWidth="0.45"
                    />
                    {piece.label && (
                      <text
                        y="0.95"
                        textAnchor="middle"
                        fill="#FAFAFA"
                        fontSize="2.4"
                        fontWeight="800"
                      >
                        {piece.label}
                      </text>
                    )}
                  </>
                )}

                {piece.type === "gk" && (
                  <>
                    <rect
                      x="-2.4"
                      y="-2.4"
                      width="4.8"
                      height="4.8"
                      rx="1"
                      fill="#E4E4E7"
                      stroke="#09090B"
                      strokeWidth="0.45"
                    />
                    <text
                      y="0.95"
                      textAnchor="middle"
                      fill="#09090B"
                      fontSize="2.3"
                      fontWeight="800"
                    >
                      {piece.label || "1"}
                    </text>
                  </>
                )}

                {piece.type === "ball" && <SvgSportBall sport={sport} />}

                {piece.type === "cone" && (
                  <polygon
                    points="0,-2.1 2,1.8 -2,1.8"
                    fill="#F59E0B"
                    stroke="#09090B"
                    strokeWidth="0.35"
                  />
                )}

                {piece.type === "hurdle" && (
                  <line
                    x1="-2.5"
                    y1="0"
                    x2="2.5"
                    y2="0"
                    stroke="#F59E0B"
                    strokeWidth="0.9"
                    strokeLinecap="round"
                  />
                )}

                {piece.type === "ring" && (
                  <circle
                    r="2.2"
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="0.6"
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Slide & Animation Playback Bar */}
      {!(immersiveOverlay && controlsHidden) && (
      <div
        className={
          immersiveOverlay
            ? "fixed left-1/2 -translate-x-1/2 z-[110] max-w-[calc(100vw-1rem)] rounded-2xl border border-white/20 bg-black/80 backdrop-blur-md px-2.5 sm:px-3 py-1.5 flex flex-wrap items-center justify-center gap-1.5 shadow-2xl"
            : "rounded-xl border border-border bg-card px-2.5 sm:px-3 py-2 flex flex-wrap items-center justify-between gap-2"
        }
        style={
          immersiveOverlay
            ? { bottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }
            : undefined
        }
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={speedMultiplier}
            onChange={(e) =>
              setSpeedMultiplier(Number(e.target.value) as 0.5 | 1 | 1.5)
            }
            title="Velocidad de animación"
            className="h-7 rounded-lg border border-border bg-secondary px-1.5 text-xs font-semibold tabular-metrics"
          >
            <option value={0.5}>0.5×</option>
            <option value={1}>1×</option>
            <option value={1.5}>1.5×</option>
          </select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isRecording}
            onClick={exportBoardPng}
            title="Descargar el paso actual como imagen PNG"
            className="h-7 text-xs px-2 gap-1"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">PNG</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!canAnimate || isRecording}
            onClick={() => void exportPlayVideo()}
            title="Exportar la jugada completa como video para compartir"
            className="h-7 text-xs px-2 gap-1"
          >
            {isRecording ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {recordProgress}%
              </>
            ) : (
              <>
                <Film className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Video</span>
              </>
            )}
          </Button>
          <div className="h-4 w-px bg-border hidden sm:block mx-0.5" />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={stepIndex <= 0 || isPlaying}
            onClick={() => setStepIndex(stepIndex - 1)}
            className="text-xs h-7 px-2"
          >
            ‹
          </Button>
          <span className="text-xs font-semibold tabular-metrics px-0.5 whitespace-nowrap">
            {(isPlaying ? safeAnimStepIndex : stepIndex) + 1} / {steps.length}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={stepIndex >= steps.length - 1 || isPlaying}
            onClick={() => setStepIndex(stepIndex + 1)}
            className="text-xs h-7 px-2"
          >
            ›
          </Button>
          {editable && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isPlaying}
              onClick={handleAddStepInternal}
              title="Crear nuevo paso desde las posiciones finales actuales"
              className="text-xs h-7 px-2 gap-1 font-semibold"
            >
              <Plus className="h-3 w-3" />
              Paso
            </Button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            disabled={!canAnimate}
            onClick={handleTogglePlay}
            className="rounded-full text-xs font-bold uppercase tracking-wider h-7 px-3.5"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5 mr-1" /> Pausar
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 mr-1 fill-current" /> Animar
              </>
            )}
          </Button>
          {canAnimate && (
            <Button
              type="button"
              size="icon"
              variant="outline"
              onClick={handleResetPlay}
              aria-label="Reiniciar animación"
              className="h-7 w-7"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          )}
          {!editable && !isFullscreen && !hideFullscreenButton && (
            <Button
              type="button"
              size="icon"
              variant="outline"
              onClick={() => setIsFullscreen(true)}
              aria-label="Ver pizarra en pantalla completa"
              title="Vista completa"
              className="h-7 w-7"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
      )}

      {/* Step Note Display (Viewer mode) */}
      {(!editable || showStepNotes) &&
        displayedStep &&
        !(immersiveOverlay && controlsHidden) &&
        !immersiveOverlay && (
        <div className="rounded-xl border border-border bg-card px-4 py-3 space-y-1">
          <div className="text-xs font-bold uppercase tracking-wider text-brand-accent">
            {displayedStep.title}
          </div>
          {displayedStep.coachNote && (
            <p className="text-sm text-muted-foreground leading-relaxed">
              {displayedStep.coachNote}
            </p>
          )}
        </div>
      )}
      </div>

      {/* Fullscreen Presentation Modal (ideal for showing plays on mobile/tablet at the pitch) */}
      {!editable && isFullscreen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black overflow-hidden tactical-immersive-fit">
          <div className="w-full h-[100dvh] flex items-center justify-center px-1 py-1 sm:px-2 sm:py-2">
            <div className="w-full flex items-center justify-center">
              <TacticalBoardCanvas
                title={title}
                sport={sport}
                pitchType={pitchType}
                steps={steps}
                durationPerStepMs={durationPerStepMs}
                editable={false}
                immersiveOverlay
                hideFullscreenButton
                activeStepIndex={stepIndex}
                onActiveStepChange={setStepIndex}
              />
            </div>
          </div>

          <div
            className="fixed z-[115] flex items-center gap-1.5"
            style={{
              top: "max(0.5rem, env(safe-area-inset-top, 0px))",
              right: "max(0.5rem, env(safe-area-inset-right, 0px))",
            }}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsFullscreen(false)}
              className="h-8 rounded-full border-white/20 bg-black/75 text-white hover:bg-black/90 gap-1.5 backdrop-blur-md"
            >
              <X className="h-3.5 w-3.5" />
              Cerrar
            </Button>
          </div>
        </div>
      )}
      {/* Export Preview Modal (ensures fresh user gesture for iOS/Android PWA Share Sheet → Save to Gallery) */}
      {exportPreview &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[130] bg-black/85 flex items-center justify-center p-4"
            onClick={closeExportPreview}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-extrabold uppercase tracking-tight">
                  {exportPreview.kind === "png"
                    ? "Imagen lista"
                    : "Video listo"}
                </h3>
                <button
                  type="button"
                  onClick={closeExportPreview}
                  aria-label="Cerrar"
                  className="rounded-full p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl overflow-hidden border border-border bg-black">
                {exportPreview.kind === "png" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={exportPreview.url}
                    alt={exportPreview.filename}
                    className="w-full h-auto block"
                  />
                ) : (
                  <video
                    src={exportPreview.url}
                    controls
                    playsInline
                    autoPlay
                    muted
                    loop
                    className="w-full h-auto block"
                  />
                )}
              </div>

              <p className="text-xs text-muted-foreground leading-relaxed">
                {exportPreview.kind === "png" ? (
                  <>
                    Toca{" "}
                    <strong className="text-foreground">
                      Guardar / Compartir
                    </strong>{" "}
                    o{" "}
                    <strong className="text-foreground">
                      mantén presionada la imagen
                    </strong>{" "}
                    → Guardar en Fotos.
                  </>
                ) : (
                  <>
                    Toca{" "}
                    <strong className="text-foreground">
                      Guardar / Compartir
                    </strong>{" "}
                    y elige{" "}
                    <strong className="text-foreground">Guardar video</strong>.
                  </>
                )}
              </p>

              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  onClick={() => void handleShareExportPreview()}
                  className="w-full h-10 rounded-full text-xs font-bold uppercase tracking-wider gap-2"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Guardar en galería / Compartir
                </Button>
                <a
                  href={exportPreview.url}
                  download={exportPreview.filename}
                  className="inline-flex w-full h-9 items-center justify-center gap-1.5 rounded-full border border-border bg-secondary/40 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar archivo
                </a>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
