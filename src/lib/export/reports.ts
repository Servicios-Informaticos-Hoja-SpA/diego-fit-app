import type { ScheduledSessionDoc } from "@/types/routine";
import type { UserDoc } from "@/types/user";
import type { WorkoutLogDoc } from "@/types/workout";

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates and downloads an Excel-compatible UTF-8 BOM CSV file of the client's
 * workout history and prescribed vs. real loads.
 */
export function downloadWorkoutHistoryCsv(
  client: UserDoc,
  logs: WorkoutLogDoc[]
) {
  const headers = [
    "Fecha programada",
    "Fecha completado",
    "Registrado por",
    "Duración (min)",
    "Volumen total (kg)",
    "Ejercicio",
    "Serie",
    "Prescripto (peso)",
    "Prescripto (reps)",
    "Real (peso kg)",
    "Real (reps)",
    "Real (tiempo s)",
    "Completada",
    "Feedback alumno",
  ];

  const rows: string[][] = [headers];

  for (const log of logs) {
    const mins = Math.round((log.durationSec || 0) / 60);
    for (const entry of log.entries ?? []) {
      for (const s of entry.sets ?? []) {
        rows.push([
          log.scheduledDate,
          log.completedAt.slice(0, 16).replace("T", " "),
          log.completedByRole,
          String(mins),
          String(log.totalVolumeKg || 0),
          entry.exerciseNameSnapshot,
          String(s.setNumber),
          s.prescribedWeight != null ? String(s.prescribedWeight) : "",
          s.prescribedReps ?? "",
          s.actualWeight != null ? String(s.actualWeight) : "",
          s.actualReps ?? "",
          s.actualTimeSec != null ? String(s.actualTimeSec) : "",
          s.completed ? "Sí" : "No",
          log.clientFeedback ?? "",
        ]);
      }
    }
  }

  const csvBody =
    "\uFEFF" + rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");

  const blob = new Blob([csvBody], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `reporte_${client.firstName}_${client.lastName}.csv`
    .toLowerCase()
    .replace(/\s+/g, "_");
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Opens a clean print-to-PDF report window containing the client's weekly
 * plan and recent logged loads. All user-provided strings are HTML-escaped.
 */
export function openPrintableClientReport(
  client: UserDoc,
  brandName: string,
  sessions: ScheduledSessionDoc[],
  logs: WorkoutLogDoc[]
) {
  const win = window.open("", "_blank", "width=960,height=720");
  if (!win) return;

  const sessionsHtml = sessions
    .map(
      (s) => `
      <div style="border:1px solid #d4d4d8;border-radius:8px;padding:12px;margin-bottom:10px;">
        <div style="font-size:11px;color:#52525b;text-transform:uppercase;">${escapeHtml(s.date)} · ${escapeHtml(s.type)} · ${escapeHtml(s.status)}</div>
        <div style="font-size:16px;font-weight:800;margin-top:2px;">${escapeHtml(s.title)}</div>
        ${s.coachNotes ? `<p style="font-size:12px;color:#3f3f46;margin:4px 0 0;">${escapeHtml(s.coachNotes)}</p>` : ""}
      </div>`
    )
    .join("");

  const logsHtml = logs
    .slice(0, 15)
    .map(
      (l) => `
      <tr>
        <td style="padding:6px;border-bottom:1px solid #e4e4e7;">${escapeHtml(l.scheduledDate)}</td>
        <td style="padding:6px;border-bottom:1px solid #e4e4e7;">${Math.round(l.durationSec / 60)} min</td>
        <td style="padding:6px;border-bottom:1px solid #e4e4e7;">${escapeHtml(l.totalVolumeKg)} kg</td>
        <td style="padding:6px;border-bottom:1px solid #e4e4e7;">${l.entries.length}</td>
        <td style="padding:6px;border-bottom:1px solid #e4e4e7;">${escapeHtml(l.clientFeedback || "—")}</td>
      </tr>`
    )
    .join("");

  const safeFullName = `${escapeHtml(client.firstName)} ${escapeHtml(client.lastName)}`;

  win.document.write(`<!doctype html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Reporte — ${safeFullName}</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; color: #09090b; padding: 28px; max-width: 820px; margin: 0 auto; }
      h1 { margin: 0; font-size: 24px; text-transform: uppercase; }
      h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.08em; margin-top: 24px; border-bottom: 1px solid #e4e4e7; padding-bottom: 6px; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
      th { text-align: left; padding: 6px; border-bottom: 2px solid #09090b; font-size: 11px; text-transform: uppercase; }
    </style>
  </head>
  <body>
    <div style="font-size:11px;text-transform:uppercase;color:#52525b;">${escapeHtml(brandName)} · Reporte de seguimiento</div>
    <h1>${safeFullName}</h1>
    <div style="font-size:12px;color:#52525b;margin-top:4px;">${escapeHtml(client.email)}${client.clientProfile?.goal ? ` · Objetivo: ${escapeHtml(client.clientProfile.goal)}` : ""}</div>

    <h2>Sesiones programadas (${sessions.length})</h2>
    ${sessionsHtml || "<p style='font-size:12px;color:#71717a;'>Sin sesiones cargadas.</p>"}

    <h2>Últimos entrenamientos completados (${logs.length})</h2>
    <table>
      <thead>
        <tr>
          <th>Fecha</th>
          <th>Duración</th>
          <th>Volumen</th>
          <th>Ejercicios</th>
          <th>Feedback</th>
        </tr>
      </thead>
      <tbody>
        ${logsHtml || "<tr><td colspan='5' style='padding:8px;color:#71717a;'>Sin registros completados.</td></tr>"}
      </tbody>
    </table>

    <script>window.onload = () => window.print();</script>
  </body>
  </html>`);
  win.document.close();
}
