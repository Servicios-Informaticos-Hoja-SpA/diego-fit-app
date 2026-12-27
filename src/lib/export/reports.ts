import type { ClientAssessmentDoc } from "@/types/assessment";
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
  logs: WorkoutLogDoc[],
  range?: { from?: string; to?: string }
) {
  const filtered = logs.filter((l) => {
    if (range?.from && l.scheduledDate < range.from) return false;
    if (range?.to && l.scheduledDate > range.to) return false;
    return true;
  });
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

  for (const log of filtered) {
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
  const suffix =
    range?.from || range?.to
      ? `_${range.from || "inicio"}_a_${range.to || "hoy"}`
      : "_historico";
  a.download = `reporte_${client.firstName}_${client.lastName}${suffix}.csv`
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
 * Opens an in-app full-screen Print/PDF preview overlay with a sticky toolbar
 * (Volver, Imprimir / Guardar PDF, Descargar) so standalone PWAs (iOS/Android)
 * never trap the user inside an external WebView without a back button.
 */
function openPwaPrintPreview(html: string, filenameBase: string) {
  if (typeof document === "undefined") return;

  const existing = document.getElementById("df-pwa-pdf-preview");
  if (existing) existing.remove();

  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";

  const overlay = document.createElement("div");
  overlay.id = "df-pwa-pdf-preview";
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;background:#09090b;color:#fafafa;font-family:system-ui,-apple-system,sans-serif;";

  const toolbar = document.createElement("div");
  toolbar.style.cssText =
    "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:calc(env(safe-area-inset-top,0px) + 10px) max(14px,env(safe-area-inset-right,0px)) 10px max(14px,env(safe-area-inset-left,0px));border-bottom:1px solid #27272a;background:#09090b;flex-shrink:0;flex-wrap:wrap;";

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.textContent = "← Volver";
  closeBtn.style.cssText =
    "height:36px;padding:0 14px;border-radius:9999px;border:1px solid #3f3f46;background:#18181b;color:#fafafa;font-size:12px;font-weight:700;cursor:pointer;";

  const actionsWrap = document.createElement("div");
  actionsWrap.style.cssText = "display:flex;align-items:center;gap:8px;";

  const downloadBtn = document.createElement("button");
  downloadBtn.type = "button";
  downloadBtn.textContent = "Guardar / Compartir";
  downloadBtn.style.cssText =
    "height:36px;padding:0 14px;border-radius:9999px;border:1px solid #3f3f46;background:#18181b;color:#fafafa;font-size:12px;font-weight:700;cursor:pointer;";

  const printBtn = document.createElement("button");
  printBtn.type = "button";
  printBtn.textContent = "Imprimir / PDF";
  printBtn.style.cssText =
    "height:36px;padding:0 16px;border-radius:9999px;border:none;background:#d4ff00;color:#09090b;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;cursor:pointer;";

  const iframe = document.createElement("iframe");
  iframe.title = filenameBase;
  iframe.style.cssText =
    "flex:1;width:100%;border:0;background:#ffffff;";
  iframe.srcdoc = html;

  const cleanup = () => {
    window.removeEventListener("keydown", onKeyDown);
    overlay.remove();
    document.body.style.overflow = prevOverflow;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") cleanup();
  };
  window.addEventListener("keydown", onKeyDown);

  closeBtn.addEventListener("click", cleanup);

  printBtn.addEventListener("click", () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      window.print();
    }
  });

  downloadBtn.addEventListener("click", async () => {
    const safeName =
      filenameBase
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "") || "reporte";
    const fileName = `${safeName}.html`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8;" });

    // Prefer native Web Share Sheet on iOS/Android PWAs (Guardar en Archivos / WhatsApp)
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        const file = new File([blob], fileName, { type: "text/html" });
        if (
          typeof navigator.canShare === "function" &&
          navigator.canShare({ files: [file] })
        ) {
          await navigator.share({
            title: safeName,
            files: [file],
          });
          return;
        }
      }
    } catch {
      // User cancelled share or unsupported — fall through to direct download
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  });

  actionsWrap.appendChild(downloadBtn);
  actionsWrap.appendChild(printBtn);
  toolbar.appendChild(closeBtn);
  toolbar.appendChild(actionsWrap);
  overlay.appendChild(toolbar);
  overlay.appendChild(iframe);
  document.body.appendChild(overlay);
}

/**
 * Opens a clean print-to-PDF report preview containing the client's weekly
 * plan and recent logged loads. All user-provided strings are HTML-escaped.
 */
export function openPrintableClientReport(
  client: UserDoc,
  brandName: string,
  sessions: ScheduledSessionDoc[],
  logs: WorkoutLogDoc[],
  range?: { from?: string; to?: string }
) {
  const filteredLogs = logs.filter((l) => {
    if (range?.from && l.scheduledDate < range.from) return false;
    if (range?.to && l.scheduledDate > range.to) return false;
    return true;
  });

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

  const logsHtml = filteredLogs
    .slice(0, 50)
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

  const html = `<!doctype html>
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

    <h2>Últimos entrenamientos completados (${filteredLogs.length})</h2>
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
  </body>
  </html>`;
  openPwaPrintPreview(
    html,
    `reporte_${client.firstName}_${client.lastName}`
  );
}


function formatSetTarget(s: {
  targetReps?: string;
  targetWeight?: number | null;
  targetTimeSec?: number | null;
  restSec?: number | null;
}): string {
  const parts: string[] = [];
  if (s.targetWeight) parts.push(`${s.targetWeight}kg`);
  if (s.targetReps) parts.push(`${s.targetReps} reps`);
  else if (s.targetTimeSec) parts.push(`${s.targetTimeSec}s`);
  return parts.join(" × ") || "Completar";
}

/**
 * Printable PDF of the current week's plan with full exercises & sets,
 * ideal for sending to the athlete on Monday morning.
 */
export function openPrintableWeeklyPlanReport(
  client: UserDoc,
  brandName: string,
  weekLabel: string,
  weekSessions: ScheduledSessionDoc[]
) {
  const sorted = [...weekSessions].sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const sessionsHtml = sorted
    .map((s) => {
      const blocksHtml = (s.phases ?? [])
        .flatMap((ph) => ph.blocks ?? [])
        .filter((b) => b.items.length > 0)
        .map(
          (b) => `
          <div style="margin-top:8px;">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#52525b;">${escapeHtml(b.name)}</div>
            <ul style="margin:4px 0 0 16px;padding:0;font-size:12px;">
              ${b.items
                .map((it) => {
                  const first = it.sets?.[0];
                  const summary = first
                    ? `${it.sets.length} × ${formatSetTarget(first)}${first.restSec ? ` · ${first.restSec}s desc.` : ""}`
                    : "";
                  return `<li style="margin-bottom:3px;"><strong>${escapeHtml(it.exerciseNameSnapshot)}</strong>${summary ? ` — ${escapeHtml(summary)}` : ""}</li>`;
                })
                .join("")}
            </ul>
          </div>`
        )
        .join("");

      const runHtml =
        s.type === "running" && s.runningPlan
          ? `<div style="margin-top:6px;font-size:12px;">
              <strong>${escapeHtml(s.runningPlan.kind)}</strong>
              ${s.runningPlan.targetDistanceKm ? ` · ${s.runningPlan.targetDistanceKm} km` : ""}
              ${s.runningPlan.targetDurationMin ? ` · ${s.runningPlan.targetDurationMin} min` : ""}
              ${s.runningPlan.targetPace ? ` @ ${escapeHtml(s.runningPlan.targetPace)} /km` : ""}
              ${s.runningPlan.targetZone ? ` · ${escapeHtml(s.runningPlan.targetZone)}` : ""}
              ${
                (s.runningPlan.stages?.length ?? 0) > 0
                  ? `<ul style="margin:4px 0 0 16px;padding:0;">${s.runningPlan.stages!
                      .map(
                        (st) =>
                          `<li><strong>${escapeHtml(st.label)}</strong>: ${
                            (st.repeat ?? 1) > 1 ? `${st.repeat} × ` : ""
                          }${st.value} ${st.mode === "distance" ? "km" : "min"}${
                            st.targetPace ? ` @ ${escapeHtml(st.targetPace)}/km` : ""
                          }</li>`
                      )
                      .join("")}</ul>`
                  : ""
              }
            </div>`
          : "";

      return `
      <div style="border:1px solid #d4d4d8;border-radius:8px;padding:12px;margin-bottom:10px;page-break-inside:avoid;">
        <div style="font-size:11px;color:#52525b;text-transform:uppercase;">${escapeHtml(s.date)} · ${escapeHtml(s.type)}${s.estimatedMinutes ? ` · ${s.estimatedMinutes} min` : ""}</div>
        <div style="font-size:16px;font-weight:800;margin-top:2px;">${escapeHtml(s.title)}</div>
        ${runHtml}
        ${s.coachNotes ? `<p style="font-size:12px;color:#3f3f46;margin:4px 0 0;">${escapeHtml(s.coachNotes)}</p>` : ""}
        ${blocksHtml}
      </div>`;
    })
    .join("");

  const html = `<!doctype html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Plan Semanal · ${escapeHtml(client.firstName)} ${escapeHtml(client.lastName)}</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; color: #18181b; padding: 28px; }
      h1 { font-size: 22px; margin: 0; text-transform: uppercase; }
      @media print { body { padding: 12px; } }
    </style>
  </head>
  <body>
    <div style="font-size:11px;text-transform:uppercase;color:#52525b;">${escapeHtml(brandName)} · Planificación semanal (${escapeHtml(weekLabel)})</div>
    <h1>${escapeHtml(client.firstName)} ${escapeHtml(client.lastName)}</h1>
    ${client.clientProfile?.goal ? `<div style="font-size:12px;color:#52525b;margin-top:4px;">Objetivo: ${escapeHtml(client.clientProfile.goal)}</div>` : ""}
    <div style="margin-top:16px;">
      ${sessionsHtml || "<p style='font-size:12px;color:#71717a;'>Sin sesiones planificadas para esta semana.</p>"}
    </div>
  </body>
  </html>`;
  openPwaPrintPreview(
    html,
    `plan_semanal_${client.firstName}_${client.lastName}`
  );
}

export function buildWeeklyWhatsAppSummary(
  client: UserDoc,
  brandName: string,
  weekLabel: string,
  weekSessions: ScheduledSessionDoc[]
): string {
  const sorted = [...weekSessions].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  const lines: string[] = [
    `*${brandName}* · Planificación ${weekLabel}`,
    `Hola ${client.firstName}, aquí tienes tu semana:`,
    "",
  ];
  for (const s of sorted) {
    lines.push(`*${s.date}* — ${s.title}${s.estimatedMinutes ? ` (${s.estimatedMinutes} min)` : ""}`);
    for (const ph of s.phases ?? []) {
      for (const b of ph.blocks ?? []) {
        for (const it of b.items ?? []) {
          const first = it.sets?.[0];
          const summary = first ? `${it.sets.length}×${formatSetTarget(first)}` : "";
          lines.push(`  • ${it.exerciseNameSnapshot}${summary ? ` (${summary})` : ""}`);
        }
      }
    }
    if (s.coachNotes) lines.push(`  _${s.coachNotes}_`);
    lines.push("");
  }
  return lines.join("\n").trim();
}


export function downloadAssessmentsCsv(
  clientName: string,
  assessments: ClientAssessmentDoc[]
) {
  const sorted = [...assessments].sort((a, b) => a.date.localeCompare(b.date));
  const headers = [
    "Fecha",
    "Evaluación",
    "Peso (kg)",
    "Estatura (cm)",
    "% Grasa",
    "% Músculo",
    "Cintura (cm)",
    "Cadera (cm)",
    "Muslo (cm)",
    "Gemelo (cm)",
    "Pecho (cm)",
    "Brazo (cm)",
    "Prueba específica",
    "Resultado",
    "Nota prueba",
    "Observaciones generales",
  ];
  const rows: string[][] = [headers];

  for (const a of sorted) {
    const ant = a.anthropometry ?? {};
    const baseCols = [
      a.date,
      a.label,
      ant.weightKg != null ? String(ant.weightKg) : "",
      ant.heightCm != null ? String(ant.heightCm) : "",
      ant.bodyFatPct != null ? String(ant.bodyFatPct) : "",
      ant.muscleMassPct != null ? String(ant.muscleMassPct) : "",
      ant.waistCm != null ? String(ant.waistCm) : "",
      ant.hipCm != null ? String(ant.hipCm) : "",
      ant.thighCm != null ? String(ant.thighCm) : "",
      ant.calfCm != null ? String(ant.calfCm) : "",
      ant.chestCm != null ? String(ant.chestCm) : "",
      ant.armCm != null ? String(ant.armCm) : "",
    ];
    if ((a.benchmarks ?? []).length === 0) {
      rows.push([...baseCols, "", "", "", a.generalNotes ?? ""]);
    } else {
      for (const bm of a.benchmarks) {
        rows.push([
          ...baseCols,
          bm.name,
          bm.value,
          bm.notes ?? "",
          a.generalNotes ?? "",
        ]);
      }
    }
  }

  const csvBody =
    "\uFEFF" + rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
  const blob = new Blob([csvBody], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `evaluaciones_${clientName}.csv`
    .toLowerCase()
    .replace(/\s+/g, "_");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function openPrintableAssessmentReport(
  clientName: string,
  assessments: ClientAssessmentDoc[]
) {
  const sorted = [...assessments].sort((a, b) => a.date.localeCompare(b.date));
  const testNames = Array.from(
    new Set(sorted.flatMap((a) => (a.benchmarks ?? []).map((b) => b.name)))
  );

  const anthropoRows = sorted
    .map((a) => {
      const ant = a.anthropometry ?? {};
      return `<tr>
        <td style="padding:6px;border-bottom:1px solid #e4e4e7;"><strong>${escapeHtml(a.date)}</strong><br/><span style="font-size:11px;color:#52525b;">${escapeHtml(a.label)}</span></td>
        <td style="padding:6px;border-bottom:1px solid #e4e4e7;">${ant.weightKg != null ? `${ant.weightKg} kg` : "—"}</td>
        <td style="padding:6px;border-bottom:1px solid #e4e4e7;">${ant.heightCm != null ? `${ant.heightCm} cm` : "—"}</td>
        <td style="padding:6px;border-bottom:1px solid #e4e4e7;">${ant.bodyFatPct != null ? `${ant.bodyFatPct}%` : "—"}</td>
        <td style="padding:6px;border-bottom:1px solid #e4e4e7;">${ant.muscleMassPct != null ? `${ant.muscleMassPct}%` : "—"}</td>
      </tr>`;
    })
    .join("");

  const testHeaders = sorted
    .map((a) => `<th style="text-align:left;padding:6px;border-bottom:2px solid #18181b;font-size:11px;">${escapeHtml(a.date)}<br/><span style="font-weight:400;color:#52525b;">${escapeHtml(a.label)}</span></th>`)
    .join("");

  const testRows = testNames
    .map((name) => {
      const cells = sorted
        .map((a) => {
          const found = a.benchmarks.find(
            (b) => b.name.toLowerCase() === name.toLowerCase()
          );
          return `<td style="padding:6px;border-bottom:1px solid #e4e4e7;">${found ? escapeHtml(found.value) : "—"}</td>`;
        })
        .join("");
      return `<tr><td style="padding:6px;border-bottom:1px solid #e4e4e7;font-weight:600;">${escapeHtml(name)}</td>${cells}</tr>`;
    })
    .join("");

  const html = `<!doctype html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Evaluaciones · ${escapeHtml(clientName)}</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; color: #18181b; padding: 28px; }
      h1 { font-size: 22px; margin: 0; text-transform: uppercase; }
      h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.08em; margin-top: 24px; border-bottom: 2px solid #18181b; padding-bottom: 4px; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
      th { text-align: left; padding: 6px; border-bottom: 2px solid #18181b; font-size: 11px; text-transform: uppercase; color: #52525b; }
    </style>
  </head>
  <body>
    <div style="font-size:11px;text-transform:uppercase;color:#52525b;">Resultados y evolución de evaluaciones</div>
    <h1>${escapeHtml(clientName)}</h1>
    <h2>Antropometría y composición</h2>
    <table>
      <thead><tr><th>Fecha / Evaluación</th><th>Peso</th><th>Estatura</th><th>% Grasa</th><th>% Músculo</th></tr></thead>
      <tbody>${anthropoRows}</tbody>
    </table>
    ${
      testNames.length > 0
        ? `<h2>Evolución de pruebas específicas</h2>
           <table><thead><tr><th>Prueba</th>${testHeaders}</tr></thead><tbody>${testRows}</tbody></table>`
        : ""
    }
  </body>
  </html>`;
  openPwaPrintPreview(html, `evaluaciones_${clientName}`);
}
