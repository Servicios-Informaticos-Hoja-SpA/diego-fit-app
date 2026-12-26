import type { RunningStage } from "@/types/routine";

export function parsePaceToSec(pace?: string): number | null {
  if (!pace) return null;
  const match = pace.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const min = Number(match[1]);
  const sec = Number(match[2]);
  if (!Number.isFinite(min) || !Number.isFinite(sec) || sec >= 60) return null;
  const total = min * 60 + sec;
  return total > 0 ? total : null;
}

export interface ComputedStageTimelineItem {
  stage: RunningStage;
  distanceKm: number;
  durationSec: number;
  startSec: number;
  endSec: number;
}

export function computeRunningStagesTimeline(stages: RunningStage[]): {
  items: ComputedStageTimelineItem[];
  totalDistanceKm: number;
  totalDurationSec: number;
} {
  let cursorSec = 0;
  let totalDistanceKm = 0;
  const items: ComputedStageTimelineItem[] = [];

  for (const stage of stages) {
    const reps = Math.max(1, Number(stage.repeat ?? 1));
    const val = Math.max(0, Number(stage.value ?? 0));
    const paceSec = parsePaceToSec(stage.targetPace);
    const restSec = reps > 1 ? Math.max(0, Number(stage.restSec ?? 0)) * (reps - 1) : 0;

    let distKm = 0;
    let workSec = 0;

    if (stage.mode === "distance") {
      distKm = val * reps;
      workSec = paceSec ? Math.round(distKm * paceSec) : Math.round(distKm * 330); // fallback 5:30/km estimate
    } else {
      workSec = Math.round(val * 60 * reps);
      distKm = paceSec ? Number((workSec / paceSec).toFixed(2)) : 0;
    }

    const durationSec = workSec + restSec;
    items.push({
      stage,
      distanceKm: Number(distKm.toFixed(2)),
      durationSec,
      startSec: cursorSec,
      endSec: cursorSec + durationSec,
    });
    cursorSec += durationSec;
    totalDistanceKm += distKm;
  }

  return {
    items,
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
    totalDurationSec: cursorSec,
  };
}

export function formatOffsetClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function formatWallClock(startTimeHHMM: string, offsetSec: number): string | null {
  const m = startTimeHHMM.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const baseMin = Number(m[1]) * 60 + Number(m[2]);
  const targetMin = (baseMin + Math.round(offsetSec / 60)) % 1440;
  const hh = Math.floor(targetMin / 60);
  const mm = targetMin % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}
