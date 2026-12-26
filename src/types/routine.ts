import type { ExerciseMetricType } from "@/types/exercise";

export type SessionType = "training" | "tactical" | "running" | "rest";
export type SessionPhaseKey = "pre" | "main" | "post";
export type SessionStatus = "scheduled" | "in_progress" | "completed" | "missed";

export type BlockFormat =
  | "standard"
  | "superset"
  | "triset"
  | "circuit"
  | "amrap"
  | "emom"
  | "tabata"
  | "dropset";

export interface PrescribedSet {
  setNumber: number;
  targetReps?: string; // "10", "8-10", "AMRAP"
  targetWeight?: number | null;
  targetTimeSec?: number | null;
  targetDistanceM?: number | null;
  targetPaceSecPerKm?: number | null;
  targetRpe?: number | null;
  targetRir?: number | null;
  restSec?: number | null;
  tempo?: string; // "3-1-1-0"
}

export interface SessionItem {
  id: string;
  itemType: "exercise" | "tactical_board";
  exerciseId?: string;
  exerciseNameSnapshot: string;
  tacticalBoardId?: string;
  metricType: ExerciseMetricType;
  notes?: string;
  sets: PrescribedSet[];
}

export interface SessionBlock {
  id: string;
  name: string;
  format: BlockFormat;
  rounds?: number | null;
  timeCapSec?: number | null;
  workSec?: number | null;
  restBetweenRoundsSec?: number | null;
  items: SessionItem[];
}

export interface SessionPhase {
  phase: SessionPhaseKey;
  blocks: SessionBlock[];
}

export interface ActiveSessionLock {
  lockedByUid: string;
  lockedByRole: "master" | "coach" | "client";
  lockedAt: string;
  heartbeatAt: string;
}

export interface RunningStage {
  id: string;
  label: string;
  mode: "distance" | "time";
  value: number; // km if distance, min if time
  repeat?: number; // e.g. 1 for continuous, 6 for 6x intervals
  restSec?: number | null; // rest between repeats
  targetPace?: string; // "5:15" (min/km)
  targetZone?: string; // "Z2"
}

export interface RunningPlan {
  kind: string;
  targetDistanceKm?: number | null;
  targetDurationMin?: number | null;
  targetPace?: string;
  targetZone?: string;
  intervalsDetail?: string;
  stages?: RunningStage[];
}

export interface ScheduledSessionDoc {
  id: string;
  coachId: string;
  clientId: string;
  date: string; // YYYY-MM-DD (America/Santiago)
  weekStartDate: string; // Monday YYYY-MM-DD
  order: number;
  type: SessionType;
  title: string;
  estimatedMinutes?: number | null;
  focusTags: string[];
  coachNotes?: string;
  runningPlan?: RunningPlan | null;
  sourceTemplateId?: string | null;
  phases: SessionPhase[];
  status: SessionStatus;
  activeLock?: ActiveSessionLock | null;
  createdAt: string;
  updatedAt: string;
}

export type TemplateKind = "block" | "routine" | "day" | "week";

export interface TemplateDoc {
  id: string;
  coachId: string;
  kind: TemplateKind;
  name: string;
  description?: string;
  payload: unknown;
  createdAt: string;
  updatedAt: string;
}

export const PHASE_LABELS: Record<SessionPhaseKey, string> = {
  pre: "Pre · Entrada en calor / Movilidad",
  main: "Entreno · Bloque principal",
  post: "Post · Core / Vuelta a la calma",
};

export const BLOCK_FORMAT_LABELS: Record<BlockFormat, string> = {
  standard: "Series tradicionales",
  superset: "Superserie (A1 + A2)",
  triset: "Triserie (A1 + A2 + A3)",
  circuit: "Circuito por rondas",
  amrap: "AMRAP (máx. rondas en tiempo)",
  emom: "EMOM (cada minuto)",
  tabata: "Tabata (trabajo / pausa)",
  dropset: "Dropset / Piramidal",
};

export function flattenSessionBlocks(phases?: SessionPhase[] | null): SessionBlock[] {
  if (!phases || phases.length === 0) return [];
  const order: SessionPhaseKey[] = ["pre", "main", "post"];
  const sorted = [...phases].sort(
    (a, b) => order.indexOf(a.phase) - order.indexOf(b.phase)
  );
  const blocks: SessionBlock[] = [];
  for (const ph of sorted) {
    for (const blk of ph.blocks ?? []) {
      blocks.push(blk);
    }
  }
  return blocks;
}

export function createEmptyPhases(): SessionPhase[] {
  return [
    {
      phase: "main",
      blocks: [
        {
          id: "blk_main_1",
          name: "Bloque 1",
          format: "standard",
          items: [],
        },
      ],
    },
  ];
}
