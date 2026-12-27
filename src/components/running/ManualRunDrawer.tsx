"use client";

import { useMemo, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
} from "@/components/ui/FormDrawer";
import { useToast } from "@/components/ui/ToastProvider";
import { getSantiagoTodayIso } from "@/lib/date/santiago";
import { enqueueOfflineItem } from "@/lib/offline/outbox";
import { parseGpxFile } from "@/lib/running/gpx";
import { formatPaceSecPerKm, type RunningLogDoc } from "@/types/running";

interface ManualRunDrawerProps {
  open: boolean;
  onClose: () => void;
  clientId: string;
  defaultDate?: string;
  onSaved?: (newRun?: RunningLogDoc) => void;
}

export function ManualRunDrawer({
  open,
  onClose,
  clientId,
  defaultDate,
  onSaved,
}: ManualRunDrawerProps) {
  const { getIdToken } = useAuth();
  const toast = useToast();

  const [customDate, setCustomDate] = useState<string | null>(null);
  const runDate = customDate ?? defaultDate ?? getSantiagoTodayIso();
  const [runTitle, setRunTitle] = useState("Corrida");
  const [distanceKm, setDistanceKm] = useState("");
  const [durationMin, setDurationMin] = useState("");
  const [avgHr, setAvgHr] = useState("");
  const [elevationGainM, setElevationGainM] = useState("");
  const [runNotes, setRunNotes] = useState("");
  const [savingRun, setSavingRun] = useState(false);

  const previewPace = useMemo(() => {
    const km = Number(distanceKm);
    const mins = Number(durationMin);
    if (!Number.isFinite(km) || km <= 0 || !Number.isFinite(mins) || mins <= 0) {
      return null;
    }
    return formatPaceSecPerKm((mins * 60) / km);
  }, [distanceKm, durationMin]);

  async function handleGpxFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const parsed = await parseGpxFile(file);
    if (!parsed) return;
    if (parsed.distanceKm) setDistanceKm(parsed.distanceKm);
    if (parsed.elevationGainM) setElevationGainM(parsed.elevationGainM);
    if (parsed.durationMin) setDurationMin(parsed.durationMin);
    if (parsed.date) setCustomDate(parsed.date);
    if (parsed.title) setRunTitle(parsed.title);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const km = Number(distanceKm);
    const mins = Number(durationMin);
    if (!Number.isFinite(km) || km <= 0 || !Number.isFinite(mins) || mins <= 0) {
      return;
    }

    setSavingRun(true);
    const payload = {
      clientId,
      date: runDate,
      title: runTitle.trim() || "Corrida",
      distanceKm: km,
      movingTimeSec: Math.round(mins * 60),
      avgHr: avgHr ? Number(avgHr) : null,
      elevationGainM: elevationGainM ? Number(elevationGainM) : null,
      notes: runNotes.trim(),
    };

    if (!navigator.onLine) {
      enqueueOfflineItem(clientId, {
        id: `run_${Date.now()}`,
        kind: "running_log",
        createdAt: new Date().toISOString(),
        payload,
      });
      const localRun: RunningLogDoc = {
        id: `pending_${Date.now()}`,
        clientId,
        date: payload.date,
        title: `${payload.title} (Pendiente)`,
        distanceKm: Number(km.toFixed(2)),
        movingTimeSec: payload.movingTimeSec,
        paceSecPerKm: Math.round(payload.movingTimeSec / km),
        avgHr: payload.avgHr,
        elevationGainM: payload.elevationGainM,
        notes: payload.notes,
        source: "manual",
        externalId: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setDistanceKm("");
      setDurationMin("");
      setAvgHr("");
      setElevationGainM("");
      setRunNotes("");
      setSavingRun(false);
      toast.success("Corrida guardada offline · Se subirá al volver la señal.");
      onSaved?.(localRun);
      onClose();
      return;
    }

    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch("/api/running/logs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = (await res.json()) as { item?: RunningLogDoc };
        setDistanceKm("");
        setDurationMin("");
        setAvgHr("");
        setElevationGainM("");
        setRunNotes("");
        toast.success("Corrida registrada.");
        onSaved?.(data.item);
        onClose();
      } else {
        const data = await res.json();
        toast.error(data.error || "No se pudo guardar la corrida.");
      }
    } finally {
      setSavingRun(false);
    }
  }

  return (
    <FormDrawer
      open={open}
      onClose={onClose}
      eyebrow="Running"
      title="REGISTRAR CORRIDA"
      footer={
        <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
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
      <form id="manual-run-form" onSubmit={handleSave} className="space-y-4">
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
              onChange={(e) => setCustomDate(e.target.value)}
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
  );
}
