export type RunningSource = "manual" | "intervals";

export interface RunningLogDoc {
  id: string;
  clientId: string;
  date: string; // YYYY-MM-DD
  title: string;
  distanceKm: number;
  movingTimeSec: number;
  paceSecPerKm: number | null;
  avgHr?: number | null;
  elevationGainM?: number | null;
  notes?: string;
  source: RunningSource;
  externalId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export function formatPaceSecPerKm(secPerKm?: number | null): string {
  if (!secPerKm || !Number.isFinite(secPerKm) || secPerKm <= 0) return "—";
  const rounded = Math.round(secPerKm);
  const min = Math.floor(rounded / 60);
  const sec = rounded % 60;
  return `${min}:${String(sec).padStart(2, "0")} /km`;
}

export function formatDurationSec(totalSec?: number | null): string {
  if (!totalSec || !Number.isFinite(totalSec) || totalSec <= 0) return "0:00";
  const s = Math.round(totalSec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${m}:${String(rem).padStart(2, "0")}`;
}
