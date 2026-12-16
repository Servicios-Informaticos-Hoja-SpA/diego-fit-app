"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Eraser,
  Maximize2,
  MousePointer2,
  MoveUpRight,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Target,
  Trash2,
  Type,
  Waves,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  buildNextStepFromArrows,
  type PitchType,
  type TacticalArrowKind,
  type TacticalPiece,
  type TacticalPieceType,
  type TacticalPoint,
  type TacticalStep,
} from "@/types/tactical";

type EditorTool =
  | "move"
  | "arrow_pass"
  | "arrow_run"
  | "arrow_dribble"
  | "arrow_shot"
  | "freehand"
  | "label";

interface TacticalBoardCanvasProps {
  title?: string;
  pitchType: PitchType;
  steps: TacticalStep[];
  durationPerStepMs?: number;
  editable?: boolean;
  activeStepIndex?: number;
  onActiveStepChange?: (index: number) => void;
  onStepsChange?: (nextSteps: TacticalStep[]) => void;
}

function easeInOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

function clampPct(n: number): number {
  return Math.max(2, Math.min(98, Number(n.toFixed(2))));
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

const PIECE_PALETTE: Array<{
  type: TacticalPieceType;
  label: string;
}> = [
  { type: "team_a", label: "Eq. A" },
  { type: "team_b", label: "Eq. B" },
  { type: "gk", label: "Arq." },
  { type: "ball", label: "Pelota" },
  { type: "cone", label: "Cono" },
  { type: "hurdle", label: "Valla" },
  { type: "ring", label: "Aro" },
];

function PieceMiniIcon({
  type,
  jersey,
}: {
  type: TacticalPieceType;
  jersey?: string;
}) {
  return (
    <svg width="24" height="24" viewBox="-5 -5 10 10" className="shrink-0">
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
        <g>
          <circle r="3" fill="#FFFFFF" stroke="#09090B" strokeWidth="0.7" />
          <polygon
            points="0,-1.2 1.1,-0.35 0.7,0.95 -0.7,0.95 -1.1,-0.35"
            fill="#09090B"
          />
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

export function TacticalBoardCanvas({
  title,
  pitchType,
  steps,
  durationPerStepMs = 1400,
  editable = false,
  activeStepIndex: controlledIndex,
  onActiveStepChange,
  onStepsChange,
}: TacticalBoardCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [internalIndex, setInternalIndex] = useState(0);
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

  // Excalidraw-style editor state
  const [tool, setTool] = useState<EditorTool>("move");
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [selectedArrowId, setSelectedArrowId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [draggingKind, setDraggingKind] = useState<
    "piece" | "label" | "arrow_from" | "arrow_to" | null
  >(null);
  const [paletteDragType, setPaletteDragType] =
    useState<TacticalPieceType | null>(null);
  const [paletteGhostPt, setPaletteGhostPt] = useState<TacticalPoint | null>(
    null
  );
  const [mobileTrayOpen, setMobileTrayOpen] = useState(false);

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
  const [nextJersey, setNextJersey] = useState("11");
  const [pendingLabelText, setPendingLabelText] = useState("Presión");

  const currentStep = steps[stepIndex] ?? steps[0];

  // Build playback timeline: if the last step has arrows, synthesize a virtual
  // final keyframe so the last step's arrows ALWAYS animate smoothly too!
  const playbackSteps = useMemo(() => {
    if (steps.length === 0) return [];
    const last = steps[steps.length - 1];
    if (last && last.arrows.length > 0) {
      return [...steps, buildNextStepFromArrows(last, steps.length + 1)];
    }
    return steps;
  }, [steps]);

  const canAnimate = playbackSteps.length >= 2;

  // Safe keyframe interpolation loop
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
    const localT = easeInOutCubic(clamped - segIndex);
    const fromStep = playbackSteps[segIndex];
    const toStep = playbackSteps[segIndex + 1];

    if (!fromStep || !toStep) {
      return currentStep?.pieces ?? [];
    }

    // Sequence all ball arrows in this step: passes/dribbles in order, then shots!
    const orderedBallArrows = [
      ...fromStep.arrows.filter(
        (a) => a.kind === "pass" || a.kind === "dribble"
      ),
      ...fromStep.arrows.filter((a) => a.kind === "shot"),
    ];

    const rawT = Math.max(0, Math.min(1, clamped - segIndex));
    const totalBallSlots = orderedBallArrows.length;

    // Map any dribbling player to their exact dribble slot so player & ball move
    // in lockstep during the dribble, and hold position while a subsequent shot fires.
    const dribbleSlotByPieceId = new Map<
      string,
      { slotIdx: number; arrow: (typeof orderedBallArrows)[number] }
    >();
    if (totalBallSlots > 0) {
      orderedBallArrows.forEach((arrow, slotIdx) => {
        if (arrow.kind !== "dribble") return;
        let carrierId = arrow.sourcePieceId;
        if (!carrierId) {
          let bestDist = 12;
          for (const p of fromStep.pieces) {
            if (
              p.type === "ball" ||
              p.type === "cone" ||
              p.type === "hurdle" ||
              p.type === "ring"
            ) {
              continue;
            }
            const dist = Math.hypot(p.x - arrow.from.x, p.y - arrow.from.y);
            if (dist < bestDist) {
              bestDist = dist;
              carrierId = p.id;
            }
          }
        }
        if (carrierId && !dribbleSlotByPieceId.has(carrierId)) {
          dribbleSlotByPieceId.set(carrierId, { slotIdx, arrow });
        }
      });
    }

    const toById = new Map(toStep.pieces.map((p) => [p.id, p]));
    return fromStep.pieces.map((fromPiece) => {
      if (fromPiece.type === "ball" && totalBallSlots > 0) {
        const scaled = rawT * totalBallSlots;
        const subIdx = Math.min(Math.floor(scaled), totalBallSlots - 1);
        const subT = easeInOutCubic(scaled - subIdx);
        const activeBallArrow = orderedBallArrows[subIdx];
        return {
          ...fromPiece,
          x:
            activeBallArrow.from.x +
            (activeBallArrow.to.x - activeBallArrow.from.x) * subT,
          y:
            activeBallArrow.from.y +
            (activeBallArrow.to.y - activeBallArrow.from.y) * subT,
        };
      }

      // Synchronize dribbling player with the ball's dribble time window
      const dribbleInfo = dribbleSlotByPieceId.get(fromPiece.id);
      if (dribbleInfo && totalBallSlots > 0) {
        const slotStart = dribbleInfo.slotIdx / totalBallSlots;
        const slotEnd = (dribbleInfo.slotIdx + 1) / totalBallSlots;
        const slotProgress =
          rawT <= slotStart
            ? 0
            : rawT >= slotEnd
            ? 1
            : easeInOutCubic((rawT - slotStart) / (slotEnd - slotStart));
        const target = toById.get(fromPiece.id);
        const destX = target ? target.x : dribbleInfo.arrow.to.x;
        const destY = target ? target.y : dribbleInfo.arrow.to.y;
        return {
          ...fromPiece,
          x: fromPiece.x + (destX - fromPiece.x) * slotProgress,
          y: fromPiece.y + (destY - fromPiece.y) * slotProgress,
        };
      }

      const target = toById.get(fromPiece.id);
      if (!target) return fromPiece;
      return {
        ...fromPiece,
        x: fromPiece.x + (target.x - fromPiece.x) * localT,
        y: fromPiece.y + (target.y - fromPiece.y) * localT,
      };
    });
  }, [isPlaying, animProgress, playbackSteps, currentStep]);

  const safeAnimStepIndex = Math.max(
    0,
    Math.min(Math.floor(Math.max(0, animProgress)), Math.max(0, steps.length - 1))
  );
  const displayedStep = isPlaying ? steps[safeAnimStepIndex] : currentStep;

  function updateCurrentStep(updater: (step: TacticalStep) => TacticalStep) {
    if (!editable || !onStepsChange) return;
    const next = steps.map((s, idx) => (idx === stepIndex ? updater(s) : s));
    onStepsChange(next);
  }

  function clientToSvgPoint(clientX: number, clientY: number): TacticalPoint | null {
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

  function getSvgPoint(e: React.PointerEvent<SVGSVGElement>): TacticalPoint {
    const svg = svgRef.current;
    if (!svg) return { x: 50, y: 50 };
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    return { x: clampPct(x), y: clampPct(y) };
  }

  function spawnPieceAt(type: TacticalPieceType, pt: TacticalPoint) {
    if (!editable) return;
    setIsPlaying(false);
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
    setTool("move");
  }

  // Pointer-based drag & drop from the floating piece palette onto the pitch (works on BOTH PC & mobile touch!)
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
    const xml = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 760;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#0b1f13";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const a = document.createElement("a");
        a.href = canvas.toDataURL("image/png");
        a.download = `${(title || "jugada").toLowerCase().replace(/\s+/g, "_")}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  function handleDeleteSelected() {
    if (!editable) return;
    if (selectedPieceId) {
      updateCurrentStep((s) => ({
        ...s,
        pieces: s.pieces.filter((p) => p.id !== selectedPieceId),
        labels: s.labels.filter((l) => l.id !== selectedPieceId),
      }));
      setSelectedPieceId(null);
    }
    if (selectedArrowId) {
      updateCurrentStep((s) => ({
        ...s,
        arrows: s.arrows.filter((a) => a.id !== selectedArrowId),
      }));
      setSelectedArrowId(null);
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

  // Keyboard Delete / Backspace shortcut for selected piece or arrow
  useEffect(() => {
    if (!editable || (!selectedPieceId && !selectedArrowId)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        handleDeleteSelected();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, selectedPieceId, selectedArrowId, stepIndex, steps]);

  function handleClearDrawings() {
    if (!editable) return;
    updateCurrentStep((s) => ({ ...s, arrows: [], freehandPaths: [] }));
  }

  function findNearestPiece(pt: TacticalPoint): TacticalPiece | undefined {
    let best: TacticalPiece | undefined;
    let bestDist = 7;
    for (const p of currentStep?.pieces ?? []) {
      const d = Math.hypot(p.x - pt.x, p.y - pt.y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  function handleSvgPointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (!editable || isPlaying) return;
    const pt = getSvgPoint(e);

    if (tool === "move") {
      setSelectedPieceId(null);
      setSelectedArrowId(null);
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
      tool === "arrow_pass" ||
      tool === "arrow_run" ||
      tool === "arrow_dribble" ||
      tool === "arrow_shot"
    ) {
      const nearest = findNearestPiece(pt);
      const startPt = nearest ? { x: nearest.x, y: nearest.y } : pt;
      setDraftArrowStart(startPt);
      setDraftArrowEnd(pt);
      setDraftArrowSourcePieceId(nearest?.id);
      return;
    }

    if (tool === "freehand") {
      setDraftFreehand([pt]);
    }
  }

  function handleSvgPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!editable || isPlaying) return;
    const pt = getSvgPoint(e);

    if (draggingId && draggingKind === "piece") {
      updateCurrentStep((s) => ({
        ...s,
        pieces: s.pieces.map((p) =>
          p.id === draggingId ? { ...p, x: pt.x, y: pt.y } : p
        ),
      }));
      return;
    }

    if (draggingId && draggingKind === "label") {
      updateCurrentStep((s) => ({
        ...s,
        labels: s.labels.map((l) =>
          l.id === draggingId ? { ...l, x: pt.x, y: pt.y } : l
        ),
      }));
      return;
    }

    if (
      draggingId &&
      (draggingKind === "arrow_from" || draggingKind === "arrow_to")
    ) {
      updateCurrentStep((s) => ({
        ...s,
        arrows: s.arrows.map((a) =>
          a.id === draggingId
            ? draggingKind === "arrow_from"
              ? { ...a, from: pt, sourcePieceId: findNearestPiece(pt)?.id }
              : { ...a, to: pt }
            : a
        ),
      }));
      return;
    }

    if (draftArrowStart) {
      setDraftArrowEnd(pt);
      return;
    }

    if (draftFreehand) {
      setDraftFreehand((prev) => (prev ? [...prev, pt] : [pt]));
    }
  }

  function handleSvgPointerUp() {
    if (!editable) return;

    if (draggingId) {
      setDraggingId(null);
      setDraggingKind(null);
      return;
    }

    if (draftArrowStart && draftArrowEnd) {
      const dist = Math.hypot(
        draftArrowEnd.x - draftArrowStart.x,
        draftArrowEnd.y - draftArrowStart.y
      );
      if (dist > 3) {
        const kind: TacticalArrowKind =
          tool === "arrow_run"
            ? "run"
            : tool === "arrow_dribble"
            ? "dribble"
            : tool === "arrow_shot"
            ? "shot"
            : "pass";
        updateCurrentStep((s) => ({
          ...s,
          arrows: [
            ...s.arrows,
            {
              id: uid("arr"),
              kind,
              from: draftArrowStart,
              to: draftArrowEnd,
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

    if (draftFreehand && draftFreehand.length > 2) {
      updateCurrentStep((s) => ({
        ...s,
        freehandPaths: [
          ...s.freehandPaths,
          { id: uid("fh"), points: draftFreehand, color: "#FAFAFA" },
        ],
      }));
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
    kind: TacticalArrowKind
  ) => {
    if (kind === "dribble") {
      // Classic tactical wavy/zigzag path for dribbling with the ball
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy);
      if (len < 2) return `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
      const ux = dx / len;
      const uy = dy / len;
      const px = -uy;
      const py = ux;
      const waves = Math.max(2, Math.min(8, Math.floor(len / 4.5)));
      const amp = 1.4;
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

  const TOOL_BUTTONS: Array<{
    id: EditorTool;
    title: string;
    icon: typeof MousePointer2;
  }> = [
    { id: "move", title: "Seleccionar / Mover", icon: MousePointer2 },
    { id: "arrow_run", title: "Desplazamiento sin balón", icon: MoveUpRight },
    { id: "arrow_pass", title: "Pase", icon: ArrowRight },
    { id: "arrow_dribble", title: "Conducción / Drible", icon: Waves },
    { id: "arrow_shot", title: "Disparo al arco", icon: Target },
    { id: "freehand", title: "Trazo libre", icon: Pencil },
    { id: "label", title: "Etiqueta de texto", icon: Type },
  ];

  return (
    <div className="space-y-3">
      {/* Main Canvas Stage with Excalidraw-style Floating Overlays */}
      <div className="relative rounded-2xl overflow-hidden border border-border select-none touch-none bg-[#0f2419]">
        {/* Top Floating Excalidraw Toolbar (Editable mode) */}
        {editable && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 rounded-xl border border-white/15 bg-zinc-950/90 px-1.5 py-1.5 shadow-xl backdrop-blur-md max-w-[95%] overflow-x-auto">
            {TOOL_BUTTONS.map((btn) => {
              const Icon = btn.icon;
              const active = tool === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  title={btn.title}
                  aria-label={btn.title}
                  onClick={() => setTool(btn.id)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors"
                  style={{
                    backgroundColor: active
                      ? "var(--brand-accent)"
                      : "transparent",
                    color: active ? "var(--brand-accent-fg)" : "#E4E4E7",
                  }}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}

            {tool === "label" && (
              <input
                value={pendingLabelText}
                onChange={(e) => setPendingLabelText(e.target.value)}
                placeholder="Texto..."
                className="ml-1 w-24 rounded-md border border-white/15 bg-zinc-900 px-2 py-1 text-xs text-white"
              />
            )}

            <div className="mx-1 h-5 w-px bg-white/15 shrink-0" />

            {selectedPieceId && currentStep?.pieces.some((pc) => pc.id === selectedPieceId) && (
              <input
                value={currentStep?.pieces.find((pc) => pc.id === selectedPieceId)?.label ?? ""}
                onChange={(e) => {
                  const val = e.target.value.slice(0, 4);
                  updateCurrentStep((st) => ({
                    ...st,
                    pieces: st.pieces.map((pc) =>
                      pc.id === selectedPieceId ? { ...pc, label: val } : pc
                    ),
                  }));
                }}
                placeholder="N°/Rol"
                title="Editar número o rol"
                className="w-14 h-7 rounded-md border border-white/20 bg-zinc-900 px-1.5 text-center text-xs font-bold text-white"
              />
            )}
            {(selectedPieceId || selectedArrowId) && (
              <button
                type="button"
                title="Eliminar elemento seleccionado"
                onClick={handleDeleteSelected}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-red-400 hover:bg-white/10"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              title="Limpiar flechas y trazos del paso"
              onClick={handleClearDrawings}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10"
            >
              <Eraser className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Desktop Left Floating Draggable Piece Dock (Excalidraw-style) */}
        {editable && (
          <div className="hidden sm:flex flex-col items-center gap-1.5 absolute left-3 top-1/2 -translate-y-1/2 z-20 rounded-xl border border-white/15 bg-zinc-950/90 p-1.5 shadow-xl backdrop-blur-md">
            <input
              value={nextJersey}
              onChange={(e) => setNextJersey(e.target.value.slice(0, 2))}
              title="Número de camiseta"
              className="w-9 rounded-md border border-white/15 bg-zinc-900 py-0.5 text-center text-xs font-bold text-white tabular-metrics"
            />
            {PIECE_PALETTE.map((item) => (
              <button
                key={item.type}
                type="button"
                title={`Arrastrá o tocá para agregar ${item.label}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  setPaletteDragType(item.type);
                }}
                onClick={() => spawnPieceAt(item.type, { x: 50, y: 50 })}
                className="flex flex-col items-center justify-center w-10 h-10 rounded-lg hover:bg-white/10 transition-colors cursor-grab active:cursor-grabbing"
              >
                <PieceMiniIcon type={item.type} jersey={nextJersey} />
              </button>
            ))}
          </div>
        )}

        {/* Mobile Collapsible Piece Tray Toggle */}
        {editable && (
          <div className="sm:hidden absolute bottom-3 left-3 z-20 flex flex-col items-start gap-2">
            {mobileTrayOpen && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950/95 p-2 shadow-xl backdrop-blur-md max-w-[290px]">
                <input
                  value={nextJersey}
                  onChange={(e) => setNextJersey(e.target.value.slice(0, 2))}
                  title="Dorsal"
                  className="w-9 rounded-md border border-white/15 bg-zinc-900 py-1 text-center text-xs font-bold text-white tabular-metrics"
                />
                {PIECE_PALETTE.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setPaletteDragType(item.type);
                    }}
                    onClick={() => spawnPieceAt(item.type, { x: 50, y: 50 })}
                    className="flex flex-col items-center justify-center px-2 py-1.5 rounded-lg bg-white/5 active:bg-white/15"
                  >
                    <PieceMiniIcon type={item.type} jersey={nextJersey} />
                    <span className="text-xs text-zinc-300 mt-0.5">
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setMobileTrayOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded-full border border-white/15 bg-zinc-950/90 px-3 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md"
            >
              <Plus className="h-3.5 w-3.5" />
              Fichas
              {mobileTrayOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        )}

        {/* SVG Pitch */}
        <svg
          ref={svgRef}
          viewBox="0 0 100 66"
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerLeave={handleSvgPointerUp}
          className="w-full h-auto block cursor-crosshair"
        >
          <defs>
            <marker
              id="arrow-head-accent"
              markerWidth="6"
              markerHeight="6"
              refX="4.5"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--brand-accent)" />
            </marker>
            <marker
              id="arrow-head-light"
              markerWidth="6"
              markerHeight="6"
              refX="4.5"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L6,3 L0,6 Z" fill="#FAFAFA" />
            </marker>
            <marker
              id="arrow-head-shot"
              markerWidth="6"
              markerHeight="6"
              refX="4.5"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L6,3 L0,6 Z" fill="#EF4444" />
            </marker>
          </defs>

          {/* Subtle grass stripes */}
          {[0, 20, 40, 60, 80].map((x) => (
            <rect
              key={x}
              x={x}
              y={0}
              width={10}
              height={66}
              fill="rgba(255,255,255,0.025)"
            />
          ))}

          {/* Pitch lines */}
          <g stroke="rgba(255,255,255,0.34)" strokeWidth="0.45" fill="none">
            <rect x="4" y="4" width="92" height="58" rx="0.5" />
            {pitchType === "full" ? (
              <>
                <line x1="50" y1="4" x2="50" y2="62" />
                <circle cx="50" cy="33" r="8.5" />
                <circle cx="50" cy="33" r="0.6" fill="rgba(255,255,255,0.5)" />
                <rect x="4" y="15" width="14" height="36" />
                <rect x="4" y="24" width="5.5" height="18" />
                <rect x="82" y="15" width="14" height="36" />
                <rect x="90.5" y="24" width="5.5" height="18" />
              </>
            ) : (
              <>
                <rect x="24" y="4" width="52" height="20" />
                <rect x="37" y="4" width="26" height="8" />
                <circle
                  cx="50"
                  cy="17.5"
                  r="0.6"
                  fill="rgba(255,255,255,0.5)"
                />
                <path d="M 41 24 A 9 9 0 0 0 59 24" />
                <path d="M 40 62 A 10 10 0 0 1 60 62" />
              </>
            )}
          </g>

          {/* Freehand drawings */}
          {(displayedStep?.freehandPaths ?? []).map((fp) => (
            <polyline
              key={fp.id}
              fill="none"
              stroke={fp.color}
              strokeWidth="0.65"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeOpacity="0.8"
              points={fp.points.map((p) => `${p.x},${p.y * 0.66}`).join(" ")}
            />
          ))}
          {draftFreehand && draftFreehand.length > 1 && (
            <polyline
              fill="none"
              stroke="#FAFAFA"
              strokeWidth="0.65"
              strokeLinecap="round"
              points={draftFreehand.map((p) => `${p.x},${p.y * 0.66}`).join(" ")}
            />
          )}

          {/* Tactical Arrows (selectable, endpoint-draggable, and visually distinct by type) */}
          {(displayedStep?.arrows ?? []).map((arr) => {
            const from = { x: arr.from.x, y: arr.from.y * 0.66 };
            const to = { x: arr.to.x, y: arr.to.y * 0.66 };
            const isSelected = editable && selectedArrowId === arr.id;
            const pathD = renderArrowPath(from, to, arr.kind);
            const stroke =
              arr.kind === "shot"
                ? "#EF4444"
                : arr.kind === "pass"
                ? "var(--brand-accent)"
                : "#FAFAFA";
            const marker =
              arr.kind === "shot"
                ? "url(#arrow-head-shot)"
                : arr.kind === "pass"
                ? "url(#arrow-head-accent)"
                : "url(#arrow-head-light)";

            return (
              <g key={arr.id}>
                {/* Wide invisible hit target for easy click/tap selection */}
                {editable && !isPlaying && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth="4.2"
                    className="cursor-pointer"
                    onPointerDown={(e) => {
                      if (tool !== "move") return;
                      e.stopPropagation();
                      setSelectedPieceId(null);
                      setSelectedArrowId(arr.id);
                    }}
                  />
                )}

                {/* Selection glow */}
                {isSelected && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                    strokeOpacity="0.35"
                  />
                )}

                {/* Distinct ball-pass pattern: dotted-solid accent with ball-origin ring */}
                {arr.kind === "pass" && (
                  <circle
                    cx={from.x}
                    cy={from.y}
                    r="1.15"
                    fill="#FFFFFF"
                    stroke="var(--brand-accent)"
                    strokeWidth="0.45"
                  />
                )}

                <path
                  d={pathD}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={arr.kind === "shot" ? "1.1" : "0.75"}
                  strokeDasharray={
                    arr.kind === "run"
                      ? "1.9 1.2"
                      : arr.kind === "pass"
                      ? "3.2 1.1 0.8 1.1"
                      : undefined
                  }
                  markerEnd={marker}
                />

                {/* Draggable start/end handles + inline × delete button when selected */}
                {isSelected && tool === "move" && (
                  <>
                    <circle
                      cx={from.x}
                      cy={from.y}
                      r="1.9"
                      fill="#FFFFFF"
                      stroke="#09090B"
                      strokeWidth="0.45"
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDraggingId(arr.id);
                        setDraggingKind("arrow_from");
                      }}
                    />
                    <circle
                      cx={to.x}
                      cy={to.y}
                      r="1.9"
                      fill="var(--brand-accent)"
                      stroke="#09090B"
                      strokeWidth="0.45"
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDraggingId(arr.id);
                        setDraggingKind("arrow_to");
                      }}
                    />
                    <g
                      transform={`translate(${(from.x + to.x) / 2}, ${
                        (from.y + to.y) / 2
                      })`}
                      className="cursor-pointer"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        handleDeleteArrow(arr.id);
                      }}
                    >
                      <circle
                        r="2.2"
                        fill="#EF4444"
                        stroke="#09090B"
                        strokeWidth="0.4"
                      />
                      <text
                        y="0.9"
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize="2.8"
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

          {draftArrowStart && draftArrowEnd && (
            <path
              d={renderArrowPath(
                { x: draftArrowStart.x, y: draftArrowStart.y * 0.66 },
                { x: draftArrowEnd.x, y: draftArrowEnd.y * 0.66 },
                tool === "arrow_run"
                  ? "run"
                  : tool === "arrow_dribble"
                  ? "dribble"
                  : tool === "arrow_shot"
                  ? "shot"
                  : "pass"
              )}
              fill="none"
              stroke={tool === "arrow_shot" ? "#EF4444" : "var(--brand-accent)"}
              strokeWidth="0.75"
              strokeDasharray="1.5 1"
              markerEnd={
                tool === "arrow_shot"
                  ? "url(#arrow-head-shot)"
                  : "url(#arrow-head-accent)"
              }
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
                setSelectedPieceId(lbl.id);
                setDraggingId(lbl.id);
                setDraggingKind("label");
              }}
              className={editable ? "cursor-grab" : ""}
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

          {/* Ghost Preview when dragging a piece from the floating palette */}
          {paletteDragType && paletteGhostPt && (
            <g
              transform={`translate(${paletteGhostPt.x}, ${
                paletteGhostPt.y * 0.66
              })`}
              opacity="0.7"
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
            const isSelected = editable && selectedPieceId === piece.id;

            return (
              <g
                key={piece.id}
                transform={`translate(${piece.x}, ${py})`}
                onPointerDown={(e) => {
                  if (!editable || isPlaying) return;
                  if (tool === "move") {
                    e.stopPropagation();
                    setSelectedPieceId(piece.id);
                    setDraggingId(piece.id);
                    setDraggingKind("piece");
                  }
                }}
                className={editable && tool === "move" ? "cursor-grab" : ""}
              >
                {isSelected && (
                  <circle
                    r="3.8"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="0.45"
                    strokeDasharray="1 0.8"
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

                {piece.type === "ball" && (
                  <g>
                    <circle
                      r="1.9"
                      fill="#FFFFFF"
                      stroke="#09090B"
                      strokeWidth="0.45"
                    />
                    <polygon
                      points="0,-0.85 0.8,-0.25 0.5,0.68 -0.5,0.68 -0.8,-0.25"
                      fill="#09090B"
                    />
                    <line
                      x1="0"
                      y1="-0.85"
                      x2="0"
                      y2="-1.8"
                      stroke="#09090B"
                      strokeWidth="0.25"
                    />
                    <line
                      x1="0.8"
                      y1="-0.25"
                      x2="1.7"
                      y2="-0.5"
                      stroke="#09090B"
                      strokeWidth="0.25"
                    />
                    <line
                      x1="-0.8"
                      y1="-0.25"
                      x2="-1.7"
                      y2="-0.5"
                      stroke="#09090B"
                      strokeWidth="0.25"
                    />
                  </g>
                )}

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
      <div className="rounded-xl border border-border bg-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <select
            value={speedMultiplier}
            onChange={(e) => setSpeedMultiplier(Number(e.target.value) as 0.5 | 1 | 1.5)}
            title="Velocidad de animación"
            className="h-8 rounded-lg border border-border bg-secondary px-2 text-xs font-semibold tabular-metrics"
          >
            <option value={0.5}>0.5×</option>
            <option value={1}>1×</option>
            
          </select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={exportBoardPng}
            title="Descargar jugada como imagen PNG"
            className="h-8 text-xs px-2.5"
          >
            PNG
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={stepIndex <= 0 || isPlaying}
            onClick={() => setStepIndex(stepIndex - 1)}
            className="text-xs h-8"
          >
            Anterior
          </Button>
          <span className="text-xs font-semibold tabular-metrics px-1">
            Paso {(isPlaying ? safeAnimStepIndex : stepIndex) + 1} /{" "}
            {steps.length}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={stepIndex >= steps.length - 1 || isPlaying}
            onClick={() => setStepIndex(stepIndex + 1)}
            className="text-xs h-8"
          >
            Siguiente
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={!canAnimate}
            onClick={handleTogglePlay}
            className="rounded-full text-xs font-bold uppercase tracking-wider h-8 px-4"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5 mr-1.5" /> Pausar
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 mr-1.5 fill-current" /> Animar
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
              className="h-8 w-8"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          )}
          {!editable && !isFullscreen && (
            <Button
              type="button"
              size="icon"
              variant="outline"
              onClick={() => setIsFullscreen(true)}
              aria-label="Ver pizarra en pantalla completa"
              title="Vista completa"
              className="h-8 w-8"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Step Note Display (Viewer mode) */}
      {!editable && displayedStep && (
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

      {/* Fullscreen Presentation Modal (ideal for showing plays on mobile/tablet at the pitch) */}
      {!editable && isFullscreen && (
        <div
          className="fixed inset-0 z-[60] flex flex-col bg-background/95 backdrop-blur-md px-3 sm:px-6 overflow-y-auto"
          style={{
            paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)",
            paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)",
          }}
        >
          <div className="max-w-5xl w-full mx-auto flex-1 flex flex-col justify-center space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs uppercase tracking-widest text-muted-foreground">
                  Vista táctica ·{" "}
                  {pitchType === "full" ? "Cancha completa" : "Media cancha"}
                </div>
                {title && (
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight">
                    {title}
                  </h2>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsFullscreen(false)}
                className="rounded-full gap-1.5"
              >
                <X className="h-4 w-4" />
                Cerrar
              </Button>
            </div>

            <TacticalBoardCanvas
              title={title}
              pitchType={pitchType}
              steps={steps}
              durationPerStepMs={durationPerStepMs}
              editable={false}
              activeStepIndex={stepIndex}
              onActiveStepChange={setStepIndex}
            />
          </div>
        </div>
      )}
    </div>
  );
}
