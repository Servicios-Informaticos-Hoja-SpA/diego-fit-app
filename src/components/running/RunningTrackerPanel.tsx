"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
} from "@/components/ui/FormDrawer";
import { useToast } from "@/components/ui/ToastProvider";
import { getSantiagoTodayIso, getWeekStartMonday } from "@/lib/date/santiago";
import { parseGpxFile } from "@/lib/running/gpx";
import {
  formatDurationSec,
  formatPaceSecPerKm,
  type RunningLogDoc,
} from "@/types/running";

interface RunningTrackerPanelProps {
  clientId: string;
  initialIntervalsAthleteId?: string | null;
  hasPersonalIntervalsKey?: boolean;
  canEditIntervalsId?: boolean;
}

export function RunningTrackerPanel({
  clientId,
  initialIntervalsAthleteId = null,
  hasPersonalIntervalsKey = false,
  canEditIntervalsId = false,
}: RunningTrackerPanelProps) {
  const { getIdToken } = useAuth();
  const toast = useToast();
  const [runs, setRuns] = useState<RunningLogDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [athleteId, setAthleteId] = useState(initialIntervalsAthleteId ?? "");
  const [savingId, setSavingId] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  // Manual run drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [runDate, setRunDate] = useState(() => getSantiagoTodayIso());
  const [runTitle, setRunTitle] = useState("Corrida");
  const [distanceKm, setDistanceKm] = useState("");
  const [durationMin, setDurationMin] = useState("");
  const [avgHr, setAvgHr] = useState("");
  const [elevationGainM, setElevationGainM] = useState("");
  const [runNotes, setRunNotes] = useState("");
  const [savingRun, setSavingRun] = useState(false);

  async function handleGpxFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const parsed = await parseGpxFile(file);
    if (!parsed) return;
    if (parsed.distanceKm) setDistanceKm(parsed.distanceKm);
    if (parsed.elevationGainM) setElevationGainM(parsed.elevationGainM);
    if (parsed.durationMin) setDurationMin(parsed.durationMin);
    if (parsed.date) setRunDate(parsed.date);
    if (parsed.title) setRunTitle(parsed.title);
  }

  const loadRuns = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchRuns() {
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;
        const res = await fetch(
          `/api/running/logs?clientId=${encodeURIComponent(clientId)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.ok && !cancelled) {
          const data = (await res.json()) as { items?: RunningLogDoc[] };
          setRuns(data.items ?? []);
        }
      } catch {
        // ignore transient
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void fetchRuns();
    return () => {
      cancelled = true;
    };
  }, [clientId, getIdToken, reloadTick]);

  async function handleSaveAthleteId() {
    setSavingId(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch("/api/intervals/sync", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          clientId,
          intervalsAthleteId: athleteId.trim() || null,
        }),
      });
      if (res.ok) {
        toast.success("ID de Intervals.icu guardado.");
      } else {
        const data = await res.json();
        toast.error(data.error || "No se pudo guardar el ID.");
      }
    } finally {
      setSavingId(false);
    }
  }

  async function handleSyncIntervals() {
    setSyncing(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch("/api/intervals/sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          clientId,
          athleteId: athleteId.trim() || undefined,
          daysBack: 45,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Error al sincronizar con Intervals.icu.");
        return;
      }
      toast.success(
        `Sincronización lista: ${data.synced ?? 0} corrida(s) importada(s) desde Intervals.icu.`
      );
      await loadRuns();
    } catch {
      toast.error("Error de conexión al sincronizar.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleSaveManualRun(e: React.FormEvent) {
    e.preventDefault();
    const km = Number(distanceKm);
    const mins = Number(durationMin);
    if (!Number.isFinite(km) || km <= 0 || !Number.isFinite(mins) || mins <= 0) {
      return;
    }
    setSavingRun(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch("/api/running/logs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          clientId,
          date: runDate,
          title: runTitle.trim() || "Corrida",
          distanceKm: km,
          movingTimeSec: Math.round(mins * 60),
          avgHr: avgHr ? Number(avgHr) : null,
          elevationGainM: elevationGainM ? Number(elevationGainM) : null,
          notes: runNotes.trim(),
        }),
      });
      if (res.ok) {
        setDrawerOpen(false);
        setDistanceKm("");
        setDurationMin("");
        setAvgHr("");
        setElevationGainM("");
        setRunNotes("");
        toast.success("Corrida registrada.");
        await loadRuns();
      } else {
        const data = await res.json();
        toast.error(data.error || "No se pudo guardar la corrida.");
      }
    } finally {
      setSavingRun(false);
    }
  }

  async function handleDeleteRun(id: string) {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(
      `/api/running/logs?clientId=${encodeURIComponent(clientId)}&id=${encodeURIComponent(id)}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) {
      setRuns((prev) => prev.filter((r) => r.id !== id));
    }
  }

  const weekStart = getWeekStartMonday(getSantiagoTodayIso());
  const weeklyStats = useMemo(() => {
    const thisWeek = runs.filter((r) => getWeekStartMonday(r.date) === weekStart);
    const kmWeek = thisWeek.reduce((acc, r) => acc + r.distanceKm, 0);
    const kmTotal = runs.reduce((acc, r) => acc + r.distanceKm, 0);
    const totalSec = runs.reduce((acc, r) => acc + r.movingTimeSec, 0);
    const avgPace = kmTotal > 0 && totalSec > 0 ? totalSec / kmTotal : null;
    return {
      kmWeek: kmWeek.toFixed(1),
      kmTotal: kmTotal.toFixed(1),
      avgPace: formatPaceSecPerKm(avgPace),
    };
  }, [runs, weekStart]);

  const previewPace = useMemo(() => {
    const km = Number(distanceKm);
    const mins = Number(durationMin);
    if (!Number.isFinite(km) || km <= 0 || !Number.isFinite(mins) || mins <= 0)
      return null;
    return formatPaceSecPerKm((mins * 60) / km);
  }, [distanceKm, durationMin]);

  return (
    <div
      data-tour="running-panel"
      className="rounded-2xl border border-border bg-card overflow-hidden"
    >
      <div className="p-4 sm:p-5 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-brand-accent">
            <Activity className="h-3.5 w-3.5" />
            Running · Kilómetros y Ritmo
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 tabular-metrics">
            Esta semana: <strong>{weeklyStats.kmWeek} km</strong> · Total:{" "}
            <strong>{weeklyStats.kmTotal} km</strong> · Ritmo prom.:{" "}
            <strong>{weeklyStats.avgPace}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditIntervalsId && (
            <div className="flex items-center gap-1.5">
              <input
                value={athleteId}
                onChange={(e) => setAthleteId(e.target.value)}
                placeholder="Intervals ID (ej. i12345)"
                className="rounded-xl border border-input bg-secondary px-3 py-1.5 text-xs w-40"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={savingId}
                onClick={handleSaveAthleteId}
                className="h-8 text-xs"
              >
                {savingId ? "..." : "Guardar ID"}
              </Button>
            </div>
          )}

          {(athleteId || hasPersonalIntervalsKey || canEditIntervalsId) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={syncing || (!athleteId.trim() && !hasPersonalIntervalsKey)}
              onClick={handleSyncIntervals}
              className="rounded-full h-8 text-xs gap-1.5"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
              />
              {syncing ? "Sincronizando..." : "Sincronizar Intervals"}
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            onClick={() => setDrawerOpen(true)}
            className="rounded-full h-8 text-xs font-bold uppercase tracking-wider gap-1.5"
          >
            <Plus className="h-3.5 w-3.5" />
            Registrar corrida
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="p-6 text-center text-xs uppercase tracking-widest text-muted-foreground">
          Cargando corridas...
        </div>
      ) : runs.length === 0 ? (
        <div className="p-6 text-center text-xs text-muted-foreground">
          Sin corridas registradas. Registrá una manualmente o conectá{" "}
          <strong>Intervals.icu</strong> para importar desde Garmin/Strava/reloj.
        </div>
      ) : (
        <div className="divide-y divide-border">
          {runs.slice(0, 15).map((r) => (
            <div
              key={r.id}
              className="px-5 py-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-metrics">
                  <span>{r.date}</span>
                  <span className="uppercase tracking-wider text-[10px] font-bold text-brand-accent">
                    {r.source === "intervals" ? "Intervals.icu" : "Manual"}
                  </span>
                </div>
                <div className="text-sm font-bold truncate">{r.title}</div>
                {r.notes && (
                  <p className="text-xs text-muted-foreground truncate">
                    {r.notes}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-4 shrink-0 tabular-metrics text-right">
                <div>
                  <div className="text-sm font-black">{r.distanceKm} km</div>
                  <div className="text-[11px] text-muted-foreground">
                    {formatDurationSec(r.movingTimeSec)} ·{" "}
                    {formatPaceSecPerKm(r.paceSecPerKm)}
                    {r.avgHr ? ` · ${r.avgHr} bpm` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteRun(r.id)}
                  aria-label="Eliminar corrida"
                  className="text-muted-foreground hover:text-destructive p-1"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <FormDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        eyebrow="Running"
        title="REGISTRAR CORRIDA"
        footer={
          <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDrawerOpen(false)}
              className="rounded-full h-10 px-5 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="manual-run-form"
              disabled={savingRun}
              className="rounded-full h-10 px-6 text-xs font-bold uppercase tracking-wider"
            >
              {savingRun ? "Guardando..." : "Guardar corrida"}
            </Button>
          </div>
        }
      >
        <form
          id="manual-run-form"
          onSubmit={handleSaveManualRun}
          className="space-y-4"
        >
          <div className="rounded-xl border border-dashed border-border bg-secondary/20 p-3 flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              ¿Tienes archivo <strong>.GPX</strong> de tu reloj o app?
            </span>
            <label className="cursor-pointer rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold hover:border-brand-accent">
              Importar .GPX
              <input
                type="file"
                accept=".gpx,application/gpx+xml"
                onChange={handleGpxFile}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={FIELD_LABEL_CLASS}>Fecha *</label>
              <input
                required
                type="date"
                value={runDate}
                onChange={(e) => setRunDate(e.target.value)}
                className={FIELD_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={FIELD_LABEL_CLASS}>Título *</label>
              <input
                required
                value={runTitle}
                onChange={(e) => setRunTitle(e.target.value)}
                placeholder="Ej. Fondo suave 8K"
                className={FIELD_INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className={FIELD_LABEL_CLASS}>Distancia (km) *</label>
              <input
                required
                type="number"
                step="0.01"
                min="0.1"
                value={distanceKm}
                onChange={(e) => setDistanceKm(e.target.value)}
                placeholder="5.0"
                className={`${FIELD_INPUT_CLASS} tabular-metrics`}
              />
            </div>
            <div>
              <label className={FIELD_LABEL_CLASS}>Tiempo (min) *</label>
              <input
                required
                type="number"
                step="0.1"
                min="1"
                value={durationMin}
                onChange={(e) => setDurationMin(e.target.value)}
                placeholder="27.5"
                className={`${FIELD_INPUT_CLASS} tabular-metrics`}
              />
            </div>
            <div>
              <label className={FIELD_LABEL_CLASS}>FC prom. (bpm)</label>
              <input
                type="number"
                min="40"
                max="240"
                value={avgHr}
                onChange={(e) => setAvgHr(e.target.value)}
                placeholder="152"
                className={`${FIELD_INPUT_CLASS} tabular-metrics`}
              />
            </div>
            <div>
              <label className={FIELD_LABEL_CLASS}>Desnivel + (m)</label>
              <input
                type="number"
                min="0"
                max="10000"
                value={elevationGainM}
                onChange={(e) => setElevationGainM(e.target.value)}
                placeholder="120"
                className={`${FIELD_INPUT_CLASS} tabular-metrics`}
              />
            </div>
          </div>

          {previewPace && (
            <div className="text-xs text-brand-accent font-semibold tabular-metrics">
              Ritmo calculado: {previewPace}
            </div>
          )}

          <div>
            <label className={FIELD_LABEL_CLASS}>Notas (opcional)</label>
            <textarea
              rows={2}
              value={runNotes}
              onChange={(e) => setRunNotes(e.target.value)}
              placeholder="Sensaciones, terreno, clima..."
              className={FIELD_INPUT_CLASS}
            />
          </div>
        </form>
      </FormDrawer>
    </div>
  );
}
