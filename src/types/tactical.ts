export type PitchType = "full" | "half";

export type TacticalPieceType =
  | "team_a"
  | "team_b"
  | "gk"
  | "ball"
  | "cone"
  | "hurdle"
  | "ring";

export type TacticalArrowKind = "pass" | "run" | "dribble" | "shot";

export interface TacticalPoint {
  x: number; // 0..100 (% of pitch width)
  y: number; // 0..100 (% of pitch height)
}

export interface TacticalPiece {
  id: string;
  type: TacticalPieceType;
  label?: string;
  x: number;
  y: number;
}

export interface TacticalArrow {
  id: string;
  kind: TacticalArrowKind;
  from: TacticalPoint;
  to: TacticalPoint;
  /** Optional piece ID anchored at the start of the arrow for auto-advancing to next step */
  sourcePieceId?: string;
}

export interface TacticalFreehandPath {
  id: string;
  points: TacticalPoint[];
  color: string;
}

export interface TacticalLabel {
  id: string;
  text: string;
  x: number;
  y: number;
}

export interface TacticalStep {
  id: string;
  title: string;
  coachNote: string;
  pieces: TacticalPiece[];
  arrows: TacticalArrow[];
  freehandPaths: TacticalFreehandPath[];
  labels: TacticalLabel[];
}

export interface TacticalBoardDoc {
  id: string;
  coachId: string;
  title: string;
  description: string;
  pitchType: PitchType;
  durationPerStepMs: number;
  steps: TacticalStep[];
  createdAt: string;
  updatedAt: string;
}

export function createInitialTacticalStep(index = 1): TacticalStep {
  return {
    id: `step_init_${index}`,
    title: `Paso ${index}`,
    coachNote: "",
    pieces: [
      { id: "p_a1", type: "team_a", label: "9", x: 50, y: 42 },
      { id: "p_a2", type: "team_a", label: "10", x: 35, y: 58 },
      { id: "p_a3", type: "team_a", label: "7", x: 68, y: 55 },
      { id: "p_b1", type: "team_b", label: "4", x: 50, y: 28 },
      { id: "p_ball", type: "ball", x: 37, y: 56 },
    ],
    arrows: [],
    freehandPaths: [],
    labels: [],
  };
}

/**
 * Generates the next slide automatically applying arrow destinations:
 * - `run`: moves the anchored player to `arrow.to`
 * - `dribble`: moves the anchored player AND the ball (if near that player) to `arrow.to`
 * - `pass` / `shot`: moves the ball piece to `arrow.to`
 */
export function buildNextStepFromArrows(
  prev: TacticalStep,
  nextIndex: number
): TacticalStep {
  const nextPieces = prev.pieces.map((p) => ({ ...p }));
  const pieceMap = new Map(nextPieces.map((p) => [p.id, p]));
  const ballPiece = nextPieces.find((p) => p.type === "ball");

  // Order ball actions: passes & dribbles first (in creation order), then shots last
  const orderedBallArrows = [
    ...prev.arrows.filter((a) => a.kind === "pass" || a.kind === "dribble"),
    ...prev.arrows.filter((a) => a.kind === "shot"),
  ];

  for (const arrow of prev.arrows) {
    if (arrow.kind === "pass" || arrow.kind === "shot") {
      continue;
    }

    const source = arrow.sourcePieceId
      ? pieceMap.get(arrow.sourcePieceId)
      : nextPieces.find(
          (p) =>
            (p.type === "team_a" || p.type === "team_b" || p.type === "gk") &&
            Math.hypot(p.x - arrow.from.x, p.y - arrow.from.y) <= 7
        );

    if (source) {
      source.x = arrow.to.x;
      source.y = arrow.to.y;
    }
  }

  if (ballPiece && orderedBallArrows.length > 0) {
    const finalBallArrow = orderedBallArrows[orderedBallArrows.length - 1];
    ballPiece.x = finalBallArrow.to.x;
    ballPiece.y = finalBallArrow.to.y;
  }

  return {
    id: `step_${Date.now()}_${nextIndex}`,
    title: `Paso ${nextIndex}`,
    coachNote: "",
    pieces: nextPieces,
    arrows: [],
    freehandPaths: [],
    labels: [],
  };
}
