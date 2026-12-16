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

export function createEmptyPhases(): SessionPhase[] {
  return [
    {
      phase: "pre",
      blocks: [
        {
          id: "blk_pre_1",
          name: "Movilidad y activación",
          format: "standard",
          items: [],
        },
      ],
    },
    {
      phase: "main",
      blocks: [
        {
          id: "blk_main_1",
          name: "Fuerza principal",
          format: "standard",
          items: [],
        },
      ],
    },
    {
      phase: "post",
      blocks: [
        {
          id: "blk_post_1",
          name: "Core / Recuperación",
          format: "standard",
          items: [],
        },
      ],
    },
  ];
}
