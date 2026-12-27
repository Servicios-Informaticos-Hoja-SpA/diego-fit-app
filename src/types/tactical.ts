export type PitchType = "full" | "half";

export type TacticalSport =
  | "football"
  | "futsal"
  | "basketball"
  | "rugby"
  | "hockey";

export type TacticalPieceType =
  | "team_a"
  | "team_b"
  | "gk"
  | "ball"
  | "cone"
  | "hurdle"
  | "ring";

export type TacticalArrowKind = "pass" | "run" | "dribble" | "shot";

/** Optional visual sub-style that reuses existing physical primitives without engine changes */
export type TacticalArrowVariant = "screen" | "kick";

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
  /** Visual variant (e.g. `screen` T-bar block on `run` in basketball, or `kick` arc on `pass` in rugby) */
  variant?: TacticalArrowVariant;
}

export interface TacticalFreehandPath {
  id: string;
  points: TacticalPoint[];
  color: string;
  width?: number;
  dashed?: boolean;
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
  sport?: TacticalSport;
  title: string;
  description: string;
  pitchType: PitchType;
  durationPerStepMs: number;
  steps: TacticalStep[];
  /** Optional list of client UIDs assigned directly to this loose board (outside routines) */
  assignedClientIds?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TacticalFolderDoc {
  id: string;
  coachId: string;
  name: string;
  description?: string;
  sport?: TacticalSport;
  boardIds: string[];
  assignedClientIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SportProfileConfig {
  id: TacticalSport;
  name: string;
  shortName: string;
  fullCourtLabel: string;
  halfCourtLabel: string;
  hasGoalkeeper: boolean;
  gkLabel: string;
  ballLabel: string;
  hurdleLabel: string;
  defaultNextJersey: string;
  defaultZoneText: string;
  tools: {
    run: string;
    dribble: string;
    pass: string;
    shot: string;
    hasScreen?: boolean;
    hasKick?: boolean;
  };
}

export const TACTICAL_SPORT_LIST: TacticalSport[] = [
  "football",
  "futsal",
  "basketball",
  "rugby",
  "hockey",
];

export const SPORT_CONFIG: Record<TacticalSport, SportProfileConfig> = {
  football: {
    id: "football",
    name: "Fútbol",
    shortName: "Fútbol",
    fullCourtLabel: "Cancha completa",
    halfCourtLabel: "Media cancha",
    hasGoalkeeper: true,
    gkLabel: "Arq.",
    ballLabel: "Pelota",
    hurdleLabel: "Valla",
    defaultNextJersey: "11",
    defaultZoneText: "Presión",
    tools: {
      run: "Carrera",
      dribble: "Conducción",
      pass: "Pase",
      shot: "Tiro",
    },
  },
  futsal: {
    id: "futsal",
    name: "Futsal / Handball",
    shortName: "Futsal",
    fullCourtLabel: "Pista completa",
    halfCourtLabel: "Media pista",
    hasGoalkeeper: true,
    gkLabel: "Arq.",
    ballLabel: "Balón",
    hurdleLabel: "Valla",
    defaultNextJersey: "5",
    defaultZoneText: "Rotación",
    tools: {
      run: "Desmarque",
      dribble: "Conducción",
      pass: "Pase",
      shot: "Tiro",
    },
  },
  basketball: {
    id: "basketball",
    name: "Básquet",
    shortName: "Básquet",
    fullCourtLabel: "Cancha completa",
    halfCourtLabel: "Media cancha",
    hasGoalkeeper: false,
    gkLabel: "Arq.",
    ballLabel: "Balón",
    hurdleLabel: "Cono/Tope",
    defaultNextJersey: "4",
    defaultZoneText: "Pick & Roll",
    tools: {
      run: "Corte",
      dribble: "Drible",
      pass: "Pase",
      shot: "Tiro al aro",
      hasScreen: true,
    },
  },
  rugby: {
    id: "rugby",
    name: "Rugby",
    shortName: "Rugby",
    fullCourtLabel: "Cancha completa",
    halfCourtLabel: "Zona de 22m",
    hasGoalkeeper: false,
    gkLabel: "Arq.",
    ballLabel: "Guinda",
    hurdleLabel: "Escudo",
    defaultNextJersey: "14",
    defaultZoneText: "Ruck",
    tools: {
      run: "Apoyo",
      dribble: "Carry",
      pass: "Pase",
      shot: "Palos",
      hasKick: true,
    },
  },
  hockey: {
    id: "hockey",
    name: "Hockey Césped",
    shortName: "Hockey",
    fullCourtLabel: "Cancha completa",
    halfCourtLabel: "Zona de 23m",
    hasGoalkeeper: true,
    gkLabel: "Arq.",
    ballLabel: "Bocha",
    hurdleLabel: "Valla",
    defaultNextJersey: "8",
    defaultZoneText: "Círculo",
    tools: {
      run: "Desmarque",
      dribble: "Conducción",
      pass: "Pase / Push",
      shot: "Tiro",
    },
  },
};

/** Visual possession & anchor radius in 100x66 pitch space */
export const TACTICAL_POSSESSION_RADIUS = 6.8;

export function isTacticalPlayer(piece: Pick<TacticalPiece, "type">): boolean {
  return (
    piece.type === "team_a" || piece.type === "team_b" || piece.type === "gk"
  );
}

/**
 * Aspect-corrected visual distance on the 100x66 pitch (where x,y are stored 0..100).
 */
export function tacticalDist(a: TacticalPoint, b: TacticalPoint): number {
  return Math.hypot(a.x - b.x, (a.y - b.y) * 0.66);
}

export function createInitialTacticalStep(
  index = 1,
  sport: TacticalSport = "football"
): TacticalStep {
  if (sport === "basketball") {
    return {
      id: `step_init_${index}`,
      title: `Paso ${index}`,
      coachNote: "",
      pieces: [
        { id: "p_a1", type: "team_a", label: "1", x: 54, y: 50 },
        { id: "p_a2", type: "team_a", label: "2", x: 70, y: 20 },
        { id: "p_a3", type: "team_a", label: "5", x: 74, y: 54 },
        { id: "p_b1", type: "team_b", label: "1", x: 62, y: 48 },
        { id: "p_b2", type: "team_b", label: "5", x: 80, y: 52 },
        { id: "p_ball", type: "ball", x: 56.5, y: 48.5 },
      ],
      arrows: [],
      freehandPaths: [],
      labels: [],
    };
  }

  if (sport === "rugby") {
    return {
      id: `step_init_${index}`,
      title: `Paso ${index}`,
      coachNote: "",
      pieces: [
        { id: "p_a1", type: "team_a", label: "9", x: 38, y: 38 },
        { id: "p_a2", type: "team_a", label: "10", x: 46, y: 50 },
        { id: "p_a3", type: "team_a", label: "12", x: 54, y: 63 },
        { id: "p_a4", type: "team_a", label: "13", x: 62, y: 76 },
        { id: "p_b1", type: "team_b", label: "10", x: 58, y: 48 },
        { id: "p_b2", type: "team_b", label: "12", x: 64, y: 62 },
        { id: "p_ball", type: "ball", x: 40, y: 39.5 },
      ],
      arrows: [],
      freehandPaths: [],
      labels: [],
    };
  }

  if (sport === "futsal") {
    return {
      id: `step_init_${index}`,
      title: `Paso ${index}`,
      coachNote: "",
      pieces: [
        { id: "p_gk", type: "gk", label: "1", x: 10, y: 50 },
        { id: "p_a1", type: "team_a", label: "2", x: 36, y: 50 },
        { id: "p_a2", type: "team_a", label: "3", x: 55, y: 24 },
        { id: "p_a3", type: "team_a", label: "4", x: 55, y: 76 },
        { id: "p_a4", type: "team_a", label: "5", x: 76, y: 50 },
        { id: "p_b1", type: "team_b", label: "2", x: 64, y: 50 },
        { id: "p_ball", type: "ball", x: 38.5, y: 48.5 },
      ],
      arrows: [],
      freehandPaths: [],
      labels: [],
    };
  }

  if (sport === "hockey") {
    return {
      id: `step_init_${index}`,
      title: `Paso ${index}`,
      coachNote: "",
      pieces: [
        { id: "p_a1", type: "team_a", label: "5", x: 42, y: 50 },
        { id: "p_a2", type: "team_a", label: "9", x: 74, y: 42 },
        { id: "p_a3", type: "team_a", label: "11", x: 68, y: 72 },
        { id: "p_b1", type: "team_b", label: "4", x: 76, y: 52 },
        { id: "p_gk", type: "gk", label: "1", x: 92, y: 50 },
        { id: "p_ball", type: "ball", x: 44.5, y: 48.5 },
      ],
      arrows: [],
      freehandPaths: [],
      labels: [],
    };
  }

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

function findClosestPlayerAt(
  pt: TacticalPoint,
  playerPos: Map<string, TacticalPoint>,
  maxRadius: number
): string | undefined {
  let bestId: string | undefined;
  let bestDist = maxRadius;
  for (const [pid, pos] of playerPos.entries()) {
    const d = tacticalDist(pt, pos);
    if (d <= bestDist) {
      bestDist = d;
      bestId = pid;
    }
  }
  return bestId;
}

export interface StepActionState {
  playerEndPos: Map<string, TacticalPoint>;
  playerChains: Map<string, TacticalArrow[]>;
  ballEndPos: TacticalPoint | null;
  ballMoved: boolean;
  ballCarrierId: string | undefined;
  kickerAtBallId: string | undefined;
  shotCompleted: boolean;
  shotArrowId: string | undefined;
}

/**
 * Traces the sequential state of all players and the ball after executing all arrows currently in `step`.
 */
export function getStepActionState(step: TacticalStep): StepActionState {
  const playerEndPos = new Map<string, TacticalPoint>();
  const playerChains = new Map<string, TacticalArrow[]>();

  for (const p of step.pieces ?? []) {
    if (isTacticalPlayer(p)) {
      playerEndPos.set(p.id, { x: p.x, y: p.y });
      playerChains.set(p.id, []);
    }
  }

  const ballPiece = (step.pieces ?? []).find((p) => p.type === "ball");
  let ballEndPos: TacticalPoint | null = ballPiece
    ? { x: ballPiece.x, y: ballPiece.y }
    : null;
  let ballMoved = false;
  let shotCompleted = false;
  let shotArrowId: string | undefined;
  let ballCarrierId: string | undefined = ballEndPos
    ? findClosestPlayerAt(ballEndPos, playerEndPos, TACTICAL_POSSESSION_RADIUS)
    : undefined;

  for (const arr of step.arrows ?? []) {
    if (arr.kind === "run" || arr.kind === "dribble") {
      const pid =
        arr.sourcePieceId && playerEndPos.has(arr.sourcePieceId)
          ? arr.sourcePieceId
          : findClosestPlayerAt(
              arr.from,
              playerEndPos,
              TACTICAL_POSSESSION_RADIUS + 2.5
            );
      if (!pid) continue;

      const origin = playerEndPos.get(pid)!;
      const canCarryBall =
        arr.kind === "dribble" &&
        !shotCompleted &&
        Boolean(ballEndPos) &&
        tacticalDist(origin, ballEndPos!) <= TACTICAL_POSSESSION_RADIUS + 1.5;

      playerEndPos.set(pid, { x: arr.to.x, y: arr.to.y });
      playerChains.get(pid)?.push(arr);

      if (canCarryBall && ballEndPos) {
        ballCarrierId = pid;
        ballEndPos = { x: arr.to.x, y: arr.to.y };
        ballMoved = true;
      } else if (!shotCompleted) {
        if (ballCarrierId === pid) {
          ballCarrierId = ballEndPos
            ? findClosestPlayerAt(
                ballEndPos,
                playerEndPos,
                TACTICAL_POSSESSION_RADIUS
              )
            : undefined;
        } else if (
          ballEndPos &&
          tacticalDist(arr.to, ballEndPos) <= TACTICAL_POSSESSION_RADIUS
        ) {
          ballCarrierId = pid;
        }
      }
    } else if (arr.kind === "pass" || arr.kind === "shot") {
      if (ballEndPos && !shotCompleted) {
        ballEndPos = { x: arr.to.x, y: arr.to.y };
        ballMoved = true;
        if (arr.kind === "shot") {
          shotCompleted = true;
          shotArrowId = arr.id;
          ballCarrierId = undefined;
        } else {
          ballCarrierId = findClosestPlayerAt(
            ballEndPos,
            playerEndPos,
            TACTICAL_POSSESSION_RADIUS
          );
        }
      }
    }
  }

  const kickerAtBallId =
    ballEndPos && !shotCompleted
      ? ballCarrierId &&
        playerEndPos.has(ballCarrierId) &&
        tacticalDist(playerEndPos.get(ballCarrierId)!, ballEndPos) <=
          TACTICAL_POSSESSION_RADIUS
        ? ballCarrierId
        : findClosestPlayerAt(
            ballEndPos,
            playerEndPos,
            TACTICAL_POSSESSION_RADIUS
          )
      : undefined;

  return {
    playerEndPos,
    playerChains,
    ballEndPos,
    ballMoved,
    ballCarrierId,
    kickerAtBallId,
    shotCompleted,
    shotArrowId,
  };
}

/**
 * Enforces realistic chaining & physical ball invariants across all arrows in a step:
 * - Single active ball on the pitch.
 * - Player movement 1 starts strictly at the player's base position; movement N starts strictly at movement N-1's `to`.
 * - Ball passes/shots start strictly at the ball's effective position at that moment in the sequence.
 * - A `shot` terminates ball actions for that step (no double shots or post-shot passes in the same step).
 * - When `strictBallValidation` is true (default), dribbles without ball possession degrade cleanly to off-ball `run`s,
 *   and orphaned passes/shots from empty space with no arriving player are pruned.
 */
export function reconcileStepArrows(
  step: TacticalStep,
  opts?: { strictBallValidation?: boolean }
): TacticalStep {
  const strictBall = opts?.strictBallValidation ?? true;

  // Enforce at most one ball piece per step so simultaneous multi-ball ambiguity never arises
  let seenBall = false;
  const normalizedPieces = (step.pieces ?? []).filter((p) => {
    if (p.type !== "ball") return true;
    if (seenBall) return false;
    seenBall = true;
    return true;
  });

  const playerEndPos = new Map<string, TacticalPoint>();
  for (const p of normalizedPieces) {
    if (isTacticalPlayer(p)) {
      playerEndPos.set(p.id, { x: p.x, y: p.y });
    }
  }

  const ballPiece = normalizedPieces.find((p) => p.type === "ball");
  let ballEndPos: TacticalPoint | null = ballPiece
    ? { x: ballPiece.x, y: ballPiece.y }
    : null;
  let shotCompleted = false;

  const nextArrows: TacticalArrow[] = [];

  for (const arr of step.arrows ?? []) {
    if (arr.kind === "run" || arr.kind === "dribble") {
      const pid =
        arr.sourcePieceId && playerEndPos.has(arr.sourcePieceId)
          ? arr.sourcePieceId
          : findClosestPlayerAt(
              arr.from,
              playerEndPos,
              TACTICAL_POSSESSION_RADIUS + 2.5
            );
      if (!pid) {
        continue;
      }
      const origin = playerEndPos.get(pid)!;
      const hasBallHere =
        !shotCompleted &&
        Boolean(ballEndPos) &&
        tacticalDist(origin, ballEndPos!) <= TACTICAL_POSSESSION_RADIUS;

      const effectiveKind: TacticalArrowKind =
        arr.kind === "dribble" && strictBall && !hasBallHere
          ? "run"
          : arr.kind === "dribble" && shotCompleted
          ? "run"
          : arr.kind;

      const fixed: TacticalArrow = {
        ...arr,
        kind: effectiveKind,
        sourcePieceId: pid,
        from: { x: origin.x, y: origin.y },
        to: { x: arr.to.x, y: arr.to.y },
      };
      nextArrows.push(fixed);
      playerEndPos.set(pid, { x: fixed.to.x, y: fixed.to.y });
      if (effectiveKind === "dribble" && ballEndPos && (!strictBall || hasBallHere)) {
        ballEndPos = { x: fixed.to.x, y: fixed.to.y };
      }
    } else if (arr.kind === "pass" || arr.kind === "shot") {
      if (!ballEndPos) continue;
      if (shotCompleted) {
        // Only one terminal shot allowed per step
        continue;
      }
      const kickerId =
        arr.sourcePieceId &&
        playerEndPos.has(arr.sourcePieceId) &&
        tacticalDist(playerEndPos.get(arr.sourcePieceId)!, ballEndPos) <=
          TACTICAL_POSSESSION_RADIUS
          ? arr.sourcePieceId
          : findClosestPlayerAt(
              ballEndPos,
              playerEndPos,
              TACTICAL_POSSESSION_RADIUS
            );

      if (strictBall && !kickerId) {
        // Ball cannot kick itself from empty space with no player standing or arriving there
        continue;
      }

      const fixed: TacticalArrow = {
        ...arr,
        sourcePieceId: kickerId ?? arr.sourcePieceId,
        from: { x: ballEndPos.x, y: ballEndPos.y },
        to: { x: arr.to.x, y: arr.to.y },
      };
      nextArrows.push(fixed);
      ballEndPos = { x: fixed.to.x, y: fixed.to.y };
      if (fixed.kind === "shot") {
        shotCompleted = true;
      }
    }
  }

  return {
    ...step,
    pieces: normalizedPieces,
    arrows: nextArrows,
  };
}

interface PlayerAnimSegment {
  from: TacticalPoint;
  to: TacticalPoint;
  tStart: number;
  tEnd: number;
  kind: "run" | "dribble";
}

interface BallAnimSegment {
  from: TacticalPoint;
  to: TacticalPoint;
  tStart: number;
  tEnd: number;
  kind: "dribble" | "pass" | "shot";
  carrierId?: string;
}

export interface StepTimeline {
  totalDuration: number;
  playerSegments: Map<string, PlayerAnimSegment[]>;
  ballSegments: BallAnimSegment[];
  initialBallPos: TacticalPoint | null;
}

function smoothMoveEase(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  // Blend linear + sine ease so multi-segment turns stay fluid without full stops
  const sine = 0.5 - 0.5 * Math.cos(Math.PI * c);
  return 0.32 * c + 0.68 * sine;
}

function ballKickEase(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  // Ball leaves the player's foot at crisp top speed and decelerates naturally
  return 1 - Math.pow(1 - c, 1.85);
}

/**
 * Builds a causal timeline where:
 * 1. Multi-arrow movements (`A -> B -> C`) for any player (attack or opponent) execute sequentially in full.
 * 2. Dribble segments carry the ball in lockstep with the dribbling player.
 * 3. Every pass or shot waits until BOTH the ball AND the kicking player have reached the kick origin,
 *    preventing the ball from ever shooting/passing before the player arrives.
 */
export function computeStepTimeline(step: TacticalStep): StepTimeline {
  const playerPos = new Map<string, TacticalPoint>();
  const playerTime = new Map<string, number>();
  const playerSegments = new Map<string, PlayerAnimSegment[]>();
  const causalPlayers = new Set<string>();

  for (const p of step.pieces ?? []) {
    if (isTacticalPlayer(p)) {
      playerPos.set(p.id, { x: p.x, y: p.y });
      playerTime.set(p.id, 0);
      playerSegments.set(p.id, []);
    }
  }

  const ballPiece = (step.pieces ?? []).find((p) => p.type === "ball");
  const initialBallPos: TacticalPoint | null = ballPiece
    ? { x: ballPiece.x, y: ballPiece.y }
    : null;
  let ballPos: TacticalPoint | null = initialBallPos
    ? { ...initialBallPos }
    : null;
  let ballTime = 0;
  let shotCompleted = false;
  let ballCarrierId: string | undefined = ballPos
    ? findClosestPlayerAt(ballPos, playerPos, TACTICAL_POSSESSION_RADIUS)
    : undefined;
  const ballSegments: BallAnimSegment[] = [];

  for (const arr of step.arrows ?? []) {
    if (arr.kind === "run" || arr.kind === "dribble") {
      const pid =
        arr.sourcePieceId && playerPos.has(arr.sourcePieceId)
          ? arr.sourcePieceId
          : findClosestPlayerAt(
              arr.from,
              playerPos,
              TACTICAL_POSSESSION_RADIUS + 2.5
            );
      if (!pid) continue;

      const segFrom = { ...playerPos.get(pid)! };
      const segTo = { x: arr.to.x, y: arr.to.y };
      const len = tacticalDist(segFrom, segTo);
      const dur = Math.max(0.45, Math.min(1.55, len / 22));
      const pReady = playerTime.get(pid) ?? 0;

      const canDribbleBall =
        arr.kind === "dribble" &&
        !shotCompleted &&
        Boolean(ballPos) &&
        tacticalDist(segFrom, ballPos!) <= TACTICAL_POSSESSION_RADIUS + 1.5;

      if (canDribbleBall && ballPos) {
        causalPlayers.add(pid);
        const tStart = Math.max(pReady, ballTime);
        // If player ran earlier and finished before the incoming pass arrived, stretch prior run to meet the pass in stride
        const existingSegs = playerSegments.get(pid) ?? [];
        if (existingSegs.length > 0 && pReady > 0 && pReady < tStart) {
          const scale = tStart / pReady;
          for (const s of existingSegs) {
            s.tStart *= scale;
            s.tEnd *= scale;
          }
        }
        const tEnd = tStart + dur;
        existingSegs.push({
          from: segFrom,
          to: segTo,
          tStart,
          tEnd,
          kind: "dribble",
        });
        ballSegments.push({
          from: { ...ballPos },
          to: segTo,
          tStart,
          tEnd,
          kind: "dribble",
          carrierId: pid,
        });
        playerPos.set(pid, segTo);
        playerTime.set(pid, tEnd);
        ballPos = { ...segTo };
        ballTime = tEnd;
        ballCarrierId = pid;
      } else {
        const tStart = pReady;
        const tEnd = tStart + dur;
        playerSegments.get(pid)?.push({
          from: segFrom,
          to: segTo,
          tStart,
          tEnd,
          kind: "run",
        });
        playerPos.set(pid, segTo);
        playerTime.set(pid, tEnd);
        if (!shotCompleted) {
          if (ballCarrierId === pid) {
            ballCarrierId = ballPos
              ? findClosestPlayerAt(
                  ballPos,
                  playerPos,
                  TACTICAL_POSSESSION_RADIUS
                )
              : undefined;
          } else if (
            ballPos &&
            tacticalDist(segTo, ballPos) <= TACTICAL_POSSESSION_RADIUS
          ) {
            ballCarrierId = pid;
          }
        }
      }
    } else if (arr.kind === "pass" || arr.kind === "shot") {
      if (!ballPos || shotCompleted) continue;
      const kickerId =
        arr.sourcePieceId &&
        playerPos.has(arr.sourcePieceId) &&
        tacticalDist(playerPos.get(arr.sourcePieceId)!, ballPos) <=
          TACTICAL_POSSESSION_RADIUS
          ? arr.sourcePieceId
          : ballCarrierId &&
            playerPos.has(ballCarrierId) &&
            tacticalDist(playerPos.get(ballCarrierId)!, ballPos) <=
              TACTICAL_POSSESSION_RADIUS
          ? ballCarrierId
          : findClosestPlayerAt(ballPos, playerPos, TACTICAL_POSSESSION_RADIUS);

      let kickerReady = 0;
      if (kickerId) {
        causalPlayers.add(kickerId);
        kickerReady = playerTime.get(kickerId) ?? 0;
        // If kicker finished their run earlier than an incoming pass, time their run to meet the ball in stride
        const kSegs = playerSegments.get(kickerId) ?? [];
        if (kSegs.length > 0 && kickerReady > 0 && kickerReady < ballTime) {
          const scale = ballTime / kickerReady;
          for (const s of kSegs) {
            s.tStart *= scale;
            s.tEnd *= scale;
          }
          kickerReady = ballTime;
          playerTime.set(kickerId, ballTime);
        }
      }

      const segFrom = { ...ballPos };
      const segTo = { x: arr.to.x, y: arr.to.y };
      const len = tacticalDist(segFrom, segTo);
      const flightDur = Math.max(0.4, Math.min(1.15, len / 32));
      const tStart = Math.max(ballTime, kickerReady);
      const tEnd = tStart + flightDur;

      // Ensure the kicking player stays in position until they actually strike/pass the ball
      if (kickerId) {
        playerTime.set(
          kickerId,
          Math.max(playerTime.get(kickerId) ?? 0, tStart + 0.05)
        );
      }

      ballSegments.push({
        from: segFrom,
        to: segTo,
        tStart,
        tEnd,
        kind: arr.kind,
        carrierId: kickerId,
      });

      ballPos = segTo;
      ballTime = tEnd;
      if (arr.kind === "shot") {
        shotCompleted = true;
        ballCarrierId = undefined;
      } else {
        ballCarrierId = findClosestPlayerAt(
          ballPos,
          playerPos,
          TACTICAL_POSSESSION_RADIUS
        );
      }
    }
  }

  let totalDuration = ballTime;
  for (const t of playerTime.values()) {
    if (t > totalDuration) totalDuration = t;
  }

  // Pace pure off-ball / opponent runs smoothly across the active play window
  // so defenders and support runners don't freeze prematurely in the first third of a multi-stage play.
  if (totalDuration > 0) {
    const targetSpan = totalDuration * 0.92;
    for (const [pid, segs] of playerSegments.entries()) {
      if (segs.length === 0 || causalPlayers.has(pid)) continue;
      const endT = segs[segs.length - 1].tEnd;
      if (endT > 0 && endT < targetSpan) {
        const scale = targetSpan / endT;
        for (const s of segs) {
          s.tStart *= scale;
          s.tEnd *= scale;
        }
      }
    }
  }

  return {
    totalDuration,
    playerSegments,
    ballSegments,
    initialBallPos,
  };
}

function evalPlayerAt(
  piece: TacticalPiece,
  segs: PlayerAnimSegment[] | undefined,
  t: number
): TacticalPoint {
  if (!segs || segs.length === 0) {
    return { x: piece.x, y: piece.y };
  }
  if (t <= segs[0].tStart) {
    return { ...segs[0].from };
  }
  const last = segs[segs.length - 1];
  if (t >= last.tEnd) {
    return { ...last.to };
  }
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (t >= s.tStart && t <= s.tEnd) {
      const span = Math.max(1e-6, s.tEnd - s.tStart);
      const u = smoothMoveEase((t - s.tStart) / span);
      return {
        x: s.from.x + (s.to.x - s.from.x) * u,
        y: s.from.y + (s.to.y - s.from.y) * u,
      };
    }
    const next = segs[i + 1];
    if (next && t > s.tEnd && t < next.tStart) {
      return { ...s.to };
    }
  }
  return { ...last.to };
}

/**
 * Evaluates all piece positions for `step` at normalized linear progress `rawProgress` in [0, 1].
 */
export function evaluateStepPiecesAt(
  step: TacticalStep,
  rawProgress: number,
  precomputedTimeline?: StepTimeline,
  nextKeyframeStep?: TacticalStep
): TacticalPiece[] {
  const timeline = precomputedTimeline ?? computeStepTimeline(step);
  const clamped = Math.max(0, Math.min(1, rawProgress));
  const nextById = nextKeyframeStep
    ? new Map((nextKeyframeStep.pieces ?? []).map((np) => [np.id, np]))
    : null;

  if (timeline.totalDuration <= 0) {
    if (!nextById) {
      return (step.pieces ?? []).map((p) => ({ ...p }));
    }
    const u = smoothMoveEase(clamped);
    return (step.pieces ?? []).map((p) => {
      const target = nextById.get(p.id);
      if (!target) return { ...p };
      return {
        ...p,
        x: p.x + (target.x - p.x) * u,
        y: p.y + (target.y - p.y) * u,
      };
    });
  }

  const t = clamped * timeline.totalDuration;
  const fallbackU = smoothMoveEase(clamped);

  const evaluatedPlayers = new Map<string, TacticalPoint>();
  for (const p of step.pieces ?? []) {
    if (isTacticalPlayer(p)) {
      const segs = timeline.playerSegments.get(p.id);
      if ((!segs || segs.length === 0) && nextById?.has(p.id)) {
        const target = nextById.get(p.id)!;
        evaluatedPlayers.set(p.id, {
          x: p.x + (target.x - p.x) * fallbackU,
          y: p.y + (target.y - p.y) * fallbackU,
        });
      } else {
        evaluatedPlayers.set(p.id, evalPlayerAt(p, segs, t));
      }
    }
  }

  return (step.pieces ?? []).map((p) => {
    if (isTacticalPlayer(p)) {
      const pt = evaluatedPlayers.get(p.id)!;
      return { ...p, x: pt.x, y: pt.y };
    }

    if (p.type === "ball") {
      const bSegs = timeline.ballSegments;
      if (bSegs.length === 0) {
        const target = nextById?.get(p.id);
        if (target) {
          return {
            ...p,
            x: p.x + (target.x - p.x) * fallbackU,
            y: p.y + (target.y - p.y) * fallbackU,
          };
        }
        return { ...p };
      }
      if (t <= bSegs[0].tStart) {
        return { ...p, x: bSegs[0].from.x, y: bSegs[0].from.y };
      }
      const last = bSegs[bSegs.length - 1];
      if (t >= last.tEnd) {
        return { ...p, x: last.to.x, y: last.to.y };
      }

      for (let i = 0; i < bSegs.length; i++) {
        const s = bSegs[i];
        if (t >= s.tStart && t <= s.tEnd) {
          const span = Math.max(1e-6, s.tEnd - s.tStart);
          const rawU = (t - s.tStart) / span;

          if (s.kind === "dribble" && s.carrierId) {
            const carrierPt = evaluatedPlayers.get(s.carrierId);
            if (carrierPt) {
              // Keep ball locked to dribbling player's front foot and land strictly at s.to
              const dx = s.to.x - s.from.x;
              const dy = s.to.y - s.from.y;
              const dist = Math.hypot(dx, dy);
              const footOffset =
                dist > 1
                  ? Math.sin(Math.PI * Math.min(1, rawU)) * 1.45
                  : 0;
              const targetX =
                carrierPt.x + (dist > 1 ? (dx / dist) * footOffset : 0);
              const targetY =
                carrierPt.y + (dist > 1 ? (dy / dist) * footOffset : 0);
              // Smooth initial pickup if ball icon started slightly beside player's center
              const blend = Math.min(1, rawU * 4);
              const linX = s.from.x + (s.to.x - s.from.x) * smoothMoveEase(rawU);
              const linY = s.from.y + (s.to.y - s.from.y) * smoothMoveEase(rawU);
              return {
                ...p,
                x: linX * (1 - blend) + targetX * blend,
                y: linY * (1 - blend) + targetY * blend,
              };
            }
          }

          const u =
            s.kind === "dribble" ? smoothMoveEase(rawU) : ballKickEase(rawU);
          return {
            ...p,
            x: s.from.x + (s.to.x - s.from.x) * u,
            y: s.from.y + (s.to.y - s.from.y) * u,
          };
        }

        const next = bSegs[i + 1];
        if (next && t > s.tEnd && t < next.tStart) {
          return { ...p, x: s.to.x, y: s.to.y };
        }
      }

      return { ...p, x: last.to.x, y: last.to.y };
    }

    return { ...p };
  });
}

/**
 * Generates the next slide automatically applying the full causal sequence of arrows in `prev`.
 */
export function buildNextStepFromArrows(
  prev: TacticalStep,
  nextIndex: number
): TacticalStep {
  const nextPieces = evaluateStepPiecesAt(prev, 1);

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
