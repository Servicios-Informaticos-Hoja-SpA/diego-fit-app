import type { UserRole } from "@/types/user";

export interface LoggedSet {
  setNumber: number;
  prescribedReps?: string;
  prescribedWeight?: number | null;
  actualReps?: string;
  actualWeight?: number | null;
  actualTimeSec?: number | null;
  actualDistanceM?: number | null;
  actualRpe?: number | null;
  completed: boolean;
}

export interface LoggedExerciseEntry {
  itemId: string;
  itemType: "exercise" | "tactical_board";
  exerciseId?: string;
  exerciseNameSnapshot: string;
  substitutedFromName?: string | null;
  tacticalBoardId?: string;
  notes?: string;
  sets: LoggedSet[];
}

export interface WorkoutPostNote {
  id: string;
  authorId: string;
  authorRole: UserRole;
  content: string;
  createdAt: string;
}

export interface WorkoutLogDoc {
  id: string;
  sessionId: string;
  clientId: string;
  coachId: string;
  scheduledDate: string; // YYYY-MM-DD
  completedAt: string; // Real ISO timestamp of completion
  completedByUid: string;
  completedByRole: UserRole;
  durationSec: number;
  totalVolumeKg: number;
  entries: LoggedExerciseEntry[];
  clientFeedback?: string | null;
  postNotes: WorkoutPostNote[];
  createdAt: string;
  updatedAt: string;
}
