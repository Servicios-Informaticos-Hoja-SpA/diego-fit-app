const SANTIAGO_TZ = "America/Santiago";

const DAY_LABELS_ES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/**
 * Returns today's calendar date (`YYYY-MM-DD`) in `America/Santiago` timezone.
 */
export function getSantiagoTodayIso(referenceDate: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SANTIAGO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(referenceDate);

  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

function parseIsoUtc(dateIso: string): Date {
  const [y, m, d] = dateIso.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function formatUtcIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysIso(dateIso: string, deltaDays: number): string {
  const dt = parseIsoUtc(dateIso);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatUtcIso(dt);
}

/**
 * Returns the Monday (`YYYY-MM-DD`) of the ISO week containing `dateIso`.
 */
export function getWeekStartMonday(dateIso: string): string {
  const dt = parseIsoUtc(dateIso);
  const utcDay = dt.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  dt.setUTCDate(dt.getUTCDate() + diffToMonday);
  return formatUtcIso(dt);
}

export function shiftWeek(weekStartIso: string, deltaWeeks: number): string {
  return addDaysIso(weekStartIso, deltaWeeks * 7);
}

export interface WeekDayInfo {
  dateIso: string;
  dayIndex: number; // 0=Mon..6=Sun
  label: string;
  dayNumber: number;
  isToday: boolean;
  isPast: boolean;
}

export function getWeekDays(
  weekStartIso: string,
  todayIso: string = getSantiagoTodayIso()
): WeekDayInfo[] {
  return Array.from({ length: 7 }, (_, i) => {
    const dateIso = addDaysIso(weekStartIso, i);
    const dayNumber = Number(dateIso.slice(8, 10));
    return {
      dateIso,
      dayIndex: i,
      label: DAY_LABELS_ES[i],
      dayNumber,
      isToday: dateIso === todayIso,
      isPast: dateIso < todayIso,
    };
  });
}

export function formatWeekRangeLabel(weekStartIso: string): string {
  const endIso = addDaysIso(weekStartIso, 6);
  const startDt = parseIsoUtc(weekStartIso);
  const endDt = parseIsoUtc(endIso);
  const fmt = new Intl.DateTimeFormat("es-CL", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return `${fmt.format(startDt)} – ${fmt.format(endDt)}`;
}

/**
 * Clients can view past weeks and the current week (`America/Santiago`),
 * while future weeks unlock automatically every Monday at 00:00 Chile time.
 */
export function isWeekUnlockedForClient(
  weekStartIso: string,
  todayIso: string = getSantiagoTodayIso()
): boolean {
  const currentWeekStart = getWeekStartMonday(todayIso);
  return weekStartIso <= currentWeekStart;
}
