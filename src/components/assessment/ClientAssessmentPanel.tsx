"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
  FormSection,
} from "@/components/ui/FormDrawer";
import { ListCardSkeleton } from "@/components/ui/Skeletons";
import { getSantiagoTodayIso } from "@/lib/date/santiago";
import {
  ATHLETIC_BENCHMARK_PRESETS,
  ATHLETIC_ROM_PRESETS,
  BENCHMARK_CATEGORY_LABELS,
  BENCHMARK_UNIT_LABELS,
  ROM_UNIT_LABELS,
  type BenchmarkCategory,
  type BenchmarkEntry,
  type BenchmarkUnit,
  type ClientAssessmentDoc,
  type RomTestEntry,
  type RomUnit,
} from "@/types/assessment";
import type { ExerciseDoc } from "@/types/exercise";

interface ClientAssessmentPanelProps {
  clientId: string;
  clientName: string;
  exercises: ExerciseDoc[];
  isReadOnly: boolean;
  autoOpenNew?: boolean;
  onAssessmentSaved?: () => void;
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function toNumOrNull(val: string): number | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function hasAsymmetry(rom: RomTestEntry): boolean {
  if (!rom.bilateral || !rom.leftValue || !rom.rightValue) return false;
  if (rom.unit === "si_no") {
    return rom.leftValue !== rom.rightValue;
  }
  const l = Number(rom.leftValue);
  const r = Number(rom.rightValue);
  if (!Number.isFinite(l) || !Number.isFinite(r)) return false;
  if (rom.unit === "fms_0_3") return Math.abs(l - r) >= 1;
  const maxVal = Math.max(l, r);
  if (maxVal <= 0) return false;
  return Math.abs(l - r) / maxVal >= 0.12; // >=12% side-to-side difference
}

export function ClientAssessmentPanel({
  clientId,
  clientName,
  exercises,
  isReadOnly,
  autoOpenNew = false,
  onAssessmentSaved,
}: ClientAssessmentPanelProps) {
  const { getIdToken } = useAuth();
  const [assessments, setAssessments] = useState<ClientAssessmentDoc[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(autoOpenNew && !isReadOnly);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form state (all optional except label & date)
  const [date, setDate] = useState(() => getSantiagoTodayIso());
  const [label, setLabel] = useState("Evaluación Inicial");

  // Anthropometry
  const [weightKg, setWeightKg] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [bodyFatPct, setBodyFatPct] = useState("");
  const [muscleMassPct, setMuscleMassPct] = useState("");
  const [waistCm, setWaistCm] = useState("");
  const [hipCm, setHipCm] = useState("");
  const [thighCm, setThighCm] = useState("");
  const [calfCm, setCalfCm] = useState("");
  const [chestCm, setChestCm] = useState("");
  const [armCm, setArmCm] = useState("");

  // Mobility / ROM list
  const [mobilityRom, setMobilityRom] = useState<RomTestEntry[]>([]);
  const [customRomName, setCustomRomName] = useState("");
  const [customRomUnit, setCustomRomUnit] = useState<RomUnit>("cm");
  const [customRomBilateral, setCustomRomBilateral] = useState(true);

  // Benchmarks list
  const [benchmarks, setBenchmarks] = useState<BenchmarkEntry[]>([]);
  const [customBenchName, setCustomBenchName] = useState("");
  const [customBenchCategory, setCustomBenchCategory] =
    useState<BenchmarkCategory>("fuerza");
  const [customBenchUnit, setCustomBenchUnit] = useState<BenchmarkUnit>("kg");

  // Synthesis
  const [redFlags, setRedFlags] = useState("");
  const [priorities, setPriorities] = useState("");
  const [generalNotes, setGeneralNotes] = useState("");

  const [reloadTick, setReloadTick] = useState(0);
  const triggerReload = useCallback(() => setReloadTick((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;
        const res = await fetch(
          `/api/coach/clients/${clientId}/assessments`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.ok && !cancelled) {
          const data = (await res.json()) as { items?: ClientAssessmentDoc[] };
          const list = data.items ?? [];
          setAssessments(list);
          if (list.length > 0 && !selectedId) {
            setSelectedId(list[0].id);
          }
        }
      } catch {
        // Guard against transient errors
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [clientId, getIdToken, reloadTick, selectedId]);

  function openNewDrawer() {
    setDate(getSantiagoTodayIso());
    setLabel(
      assessments.length === 0
        ? "Evaluación Inicial"
        : `Re-evaluación #${assessments.length + 1}`
    );
    setWeightKg("");
    setHeightCm("");
    setBodyFatPct("");
    setMuscleMassPct("");
    setWaistCm("");
    setHipCm("");
    setThighCm("");
    setCalfCm("");
    setChestCm("");
    setArmCm("");
    setMobilityRom([]);
    setBenchmarks([]);
    setRedFlags("");
    setPriorities("");
    setGeneralNotes("");
    setFormError(null);
    setDrawerOpen(true);
  }

  function openRepeatAssessment(base: ClientAssessmentDoc) {
    setDate(getSantiagoTodayIso());
    setLabel(`Re-evaluación #${assessments.length + 1}`);
    setWeightKg("");
    setHeightCm(
      base.anthropometry.heightCm ? String(base.anthropometry.heightCm) : ""
    );
    setBodyFatPct("");
    setMuscleMassPct("");
    setWaistCm("");
    setHipCm("");
    setThighCm("");
    setCalfCm("");
    setChestCm("");
    setArmCm("");
    setMobilityRom(
      base.mobilityRom.map((r) => ({
        id: uid("rom"),
        name: r.name,
        unit: r.unit,
        bilateral: r.bilateral,
        leftValue: "",
        rightValue: "",
        singleValue: "",
        painFlag: false,
        notes: "",
      }))
    );
    setBenchmarks(
      base.benchmarks.map((b) => ({
        id: uid("bm"),
        exerciseId: b.exerciseId ?? null,
        name: b.name,
        category: b.category,
        value: "",
        unit: b.unit,
        notes: "",
      }))
    );
    setRedFlags("");
    setPriorities("");
    setGeneralNotes("");
    setFormError(null);
    setDrawerOpen(true);
  }

  function addRomPreset(preset: (typeof ATHLETIC_ROM_PRESETS)[number]) {
    if (mobilityRom.some((r) => r.name === preset.name)) return;
    setMobilityRom((prev) => [
      ...prev,
      {
        id: uid("rom"),
        name: preset.name,
        unit: preset.unit,
        bilateral: preset.bilateral,
        leftValue: "",
        rightValue: "",
        singleValue: "",
        painFlag: false,
        notes: "",
      },
    ]);
  }

  function addCustomRom() {
    const trimmed = customRomName.trim();
    if (!trimmed) return;
    setMobilityRom((prev) => [
      ...prev,
      {
        id: uid("rom"),
        name: trimmed,
        unit: customRomUnit,
        bilateral: customRomBilateral,
        leftValue: "",
        rightValue: "",
        singleValue: "",
        painFlag: false,
        notes: "",
      },
    ]);
    setCustomRomName("");
  }

  function addBenchmarkPreset(
    preset: (typeof ATHLETIC_BENCHMARK_PRESETS)[number]
  ) {
    setBenchmarks((prev) => [
      ...prev,
      {
        id: uid("bm"),
        exerciseId: null,
        name: preset.name,
        category: preset.category,
        value: "",
        unit: preset.unit,
        notes: "",
      },
    ]);
  }

  function addLibraryExerciseBenchmark(ex: ExerciseDoc) {
    const unit: BenchmarkUnit =
      ex.defaultMetricType === "time"
        ? "seg"
        : ex.defaultMetricType === "reps_only"
        ? "reps"
        : ex.defaultMetricType === "distance_time"
        ? "m"
        : "kg";
    setBenchmarks((prev) => [
      ...prev,
      {
        id: uid("bm"),
        exerciseId: ex.id,
        name: ex.name,
        category: ex.category === "cardio" ? "resistencia" : "fuerza",
        value: "",
        unit,
        notes: "",
      },
    ]);
  }

  function addCustomBenchmark() {
    const trimmed = customBenchName.trim();
    if (!trimmed) return;
    setBenchmarks((prev) => [
      ...prev,
      {
        id: uid("bm"),
        exerciseId: null,
        name: trimmed,
        category: customBenchCategory,
        value: "",
        unit: customBenchUnit,
        notes: "",
      },
    ]);
    setCustomBenchName("");
  }

  async function handleSaveAssessment(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) return;

      const cleanBenchmarks = benchmarks.filter((b) => b.value.trim() !== "");
      const cleanRom = mobilityRom.filter((r) =>
        r.bilateral
          ? Boolean(r.leftValue?.trim() || r.rightValue?.trim() || r.painFlag)
          : Boolean(r.singleValue?.trim() || r.painFlag)
      );

      const res = await fetch(`/api/coach/clients/${clientId}/assessments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          date,
          label: label.trim() || "Evaluación Inicial",
          anthropometry: {
            weightKg: toNumOrNull(weightKg),
            heightCm: toNumOrNull(heightCm),
            bodyFatPct: toNumOrNull(bodyFatPct),
            muscleMassPct: toNumOrNull(muscleMassPct),
            waistCm: toNumOrNull(waistCm),
            hipCm: toNumOrNull(hipCm),
            thighCm: toNumOrNull(thighCm),
            calfCm: toNumOrNull(calfCm),
            chestCm: toNumOrNull(chestCm),
            armCm: toNumOrNull(armCm),
          },
          mobilityRom: cleanRom,
          benchmarks: cleanBenchmarks,
          redFlags: redFlags.trim(),
          priorities: priorities.trim(),
          generalNotes: generalNotes.trim(),
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setFormError(payload.error || "No se pudo guardar la evaluación.");
        return;
      }

      setDrawerOpen(false);
      if (payload.item?.id) setSelectedId(payload.item.id);
      triggerReload();
      onAssessmentSaved?.();
    } catch {
      setFormError("Error de conexión al guardar la evaluación.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAssessment(id: string) {
    if (isReadOnly) return;
    if (!window.confirm("¿Eliminar esta evaluación?")) return;
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(
      `/api/coach/clients/${clientId}/assessments?id=${encodeURIComponent(id)}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) {
      setSelectedId("");
      triggerReload();
    }
  }

  const activeAssessment = useMemo(
    () =>
      assessments.find((a) => a.id === selectedId) ?? assessments[0] ?? null,
    [assessments, selectedId]
  );

  // Previous assessment (chronologically before active) for delta comparisons
  const previousAssessment = useMemo(() => {
    if (!activeAssessment) return null;
    const idx = assessments.findIndex((a) => a.id === activeAssessment.id);
    if (idx < 0 || idx >= assessments.length - 1) return null;
    return assessments[idx + 1];
  }, [assessments, activeAssessment]);

  const anthropometryRows = activeAssessment
    ? [
        {
          label: "Peso",
          val: activeAssessment.anthropometry.weightKg,
          prev: previousAssessment?.anthropometry.weightKg,
          unit: "kg",
        },
        {
          label: "Estatura",
          val: activeAssessment.anthropometry.heightCm,
          prev: previousAssessment?.anthropometry.heightCm,
          unit: "cm",
        },
        {
          label: "% Grasa",
          val: activeAssessment.anthropometry.bodyFatPct,
          prev: previousAssessment?.anthropometry.bodyFatPct,
          unit: "%",
        },
        {
          label: "% Masa muscular",
          val: activeAssessment.anthropometry.muscleMassPct,
          prev: previousAssessment?.anthropometry.muscleMassPct,
          unit: "%",
        },
        {
          label: "Cintura",
          val: activeAssessment.anthropometry.waistCm,
          prev: previousAssessment?.anthropometry.waistCm,
          unit: "cm",
        },
        {
          label: "Cadera",
          val: activeAssessment.anthropometry.hipCm,
          prev: previousAssessment?.anthropometry.hipCm,
          unit: "cm",
        },
        {
          label: "Muslo",
          val: activeAssessment.anthropometry.thighCm,
          prev: previousAssessment?.anthropometry.thighCm,
          unit: "cm",
        },
        {
          label: "Gemelo",
          val: activeAssessment.anthropometry.calfCm,
          prev: previousAssessment?.anthropometry.calfCm,
          unit: "cm",
        },
        {
          label: "Pecho",
          val: activeAssessment.anthropometry.chestCm,
          prev: previousAssessment?.anthropometry.chestCm,
          unit: "cm",
        },
        {
          label: "Brazo",
          val: activeAssessment.anthropometry.armCm,
          prev: previousAssessment?.anthropometry.armCm,
          unit: "cm",
        },
      ].filter((r) => r.val !== null && r.val !== undefined)
    : [];

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Evaluación física, movilidad (ROM) y pruebas base
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Registrá antropometría, rangos de movimiento bilaterales y marcas de
            referencia para comparar evolución.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {assessments.length > 1 && (
            <select
              value={activeAssessment?.id ?? ""}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-xl border border-input bg-secondary px-3 py-2 text-xs font-medium"
            >
              {assessments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} · {a.date}
                </option>
              ))}
            </select>
          )}
          {!isReadOnly && activeAssessment && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => openRepeatAssessment(activeAssessment)}
              className="rounded-full text-xs font-semibold h-9 px-3.5 gap-1.5"
              title="Crear una nueva evaluación pre-cargada con las mismas pruebas para medir el progreso"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Repetir pruebas
            </Button>
          )}
          {!isReadOnly && (
            <Button
              size="sm"
              onClick={openNewDrawer}
              className="rounded-full font-bold uppercase tracking-wider text-xs px-4 h-9 gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              Nueva evaluación
            </Button>
          )}
        </div>
      </div>

      {/* Assessment Content */}
      {loading ? (
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          <ListCardSkeleton rows={3} />
        </div>
      ) : !activeAssessment ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-3">
          <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Sin evaluaciones registradas
          </div>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Cargá una evaluación inicial opcional con medidas corporales,
            pruebas de movilidad/ROM y ejercicios base para usar como línea de
            partida de {clientName}.
          </p>
          {!isReadOnly && (
            <Button
              size="sm"
              onClick={openNewDrawer}
              className="rounded-full font-bold uppercase tracking-wider text-xs px-5 h-9"
            >
              + Crear evaluación inicial
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Active Assessment Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <div className="text-xs font-bold uppercase tracking-widest text-brand-accent">
                {activeAssessment.date}
                {previousAssessment
                  ? ` · Comparando vs. ${previousAssessment.date}`
                  : ""}
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase mt-0.5">
                {activeAssessment.label}
              </h2>
            </div>
            {!isReadOnly && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleDeleteAssessment(activeAssessment.id)}
                className="text-xs text-muted-foreground hover:text-destructive gap-1.5"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Eliminar
              </Button>
            )}
          </div>

          {/* 1. Anthropometry Strip */}
          {anthropometryRows.length > 0 && (
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="px-5 py-3 border-b border-border text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Antropometría y composición corporal
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-x divide-y divide-border">
                {anthropometryRows.map((row) => {
                  const delta =
                    row.prev !== null &&
                    row.prev !== undefined &&
                    row.val !== null &&
                    row.val !== undefined
                      ? Number((row.val - row.prev).toFixed(1))
                      : null;
                  return (
                    <div key={row.label} className="p-4">
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        {row.label}
                      </div>
                      <div className="text-xl font-black tabular-metrics mt-1">
                        {row.val}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          {row.unit}
                        </span>
                      </div>
                      {delta !== null && delta !== 0 && (
                        <div className="text-[11px] font-semibold tabular-metrics text-brand-accent mt-0.5">
                          {delta > 0 ? `+${delta}` : delta} {row.unit}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. Mobility & ROM Table */}
          {activeAssessment.mobilityRom.length > 0 && (
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="px-5 py-3 border-b border-border text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Movilidad y Rangos de Movimiento (ROM / FMS)
              </div>
              <div className="divide-y divide-border">
                {activeAssessment.mobilityRom.map((rom) => {
                  const asym = hasAsymmetry(rom);
                  const prevRom = previousAssessment?.mobilityRom.find(
                    (p) => p.name.toLowerCase() === rom.name.toLowerCase()
                  );
                  const fmtDelta = (curr?: string, prev?: string) => {
                    if (!curr || !prev || rom.unit === "si_no") return null;
                    const c = Number(curr);
                    const p = Number(prev);
                    if (!Number.isFinite(c) || !Number.isFinite(p) || c === p)
                      return null;
                    const d = Number((c - p).toFixed(1));
                    return d > 0 ? `+${d}` : `${d}`;
                  };
                  const leftDelta = fmtDelta(rom.leftValue, prevRom?.leftValue);
                  const rightDelta = fmtDelta(
                    rom.rightValue,
                    prevRom?.rightValue
                  );
                  const singleDelta = fmtDelta(
                    rom.singleValue,
                    prevRom?.singleValue
                  );

                  return (
                    <div
                      key={rom.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold flex flex-wrap items-center gap-2">
                          <span>{rom.name}</span>
                          {rom.painFlag && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase text-destructive">
                              <AlertTriangle className="h-3 w-3" /> Dolor
                            </span>
                          )}
                          {asym && (
                            <span className="text-[11px] font-bold uppercase text-amber-400">
                              · Asimetría
                            </span>
                          )}
                        </div>
                        {rom.notes && (
                          <p className="text-xs text-muted-foreground">
                            {rom.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs tabular-metrics shrink-0">
                        {rom.bilateral ? (
                          <>
                            <div>
                              <span className="text-muted-foreground">Izq: </span>
                              <strong className="text-foreground">
                                {rom.leftValue || "—"}{" "}
                                {rom.unit === "si_no"
                                  ? ""
                                  : ROM_UNIT_LABELS[rom.unit]}
                              </strong>
                              {leftDelta && (
                                <span className="ml-1 text-[11px] font-bold text-brand-accent">
                                  ({leftDelta})
                                </span>
                              )}
                            </div>
                            <div>
                              <span className="text-muted-foreground">Der: </span>
                              <strong className="text-foreground">
                                {rom.rightValue || "—"}{" "}
                                {rom.unit === "si_no"
                                  ? ""
                                  : ROM_UNIT_LABELS[rom.unit]}
                              </strong>
                              {rightDelta && (
                                <span className="ml-1 text-[11px] font-bold text-brand-accent">
                                  ({rightDelta})
                                </span>
                              )}
                            </div>
                          </>
                        ) : (
                          <div>
                            <strong className="text-foreground">
                              {rom.singleValue || "—"}{" "}
                              {rom.unit === "si_no"
                                ? ""
                                : ROM_UNIT_LABELS[rom.unit]}
                            </strong>
                            {singleDelta && (
                              <span className="ml-1 text-[11px] font-bold text-brand-accent">
                                ({singleDelta})
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Exercise & Athletic Benchmarks */}
          {activeAssessment.benchmarks.length > 0 && (
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="px-5 py-3 border-b border-border text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Ejercicios y pruebas base (Benchmarks)
              </div>
              <div className="divide-y divide-border">
                {activeAssessment.benchmarks.map((bm) => {
                  const prevBm = previousAssessment?.benchmarks.find(
                    (p) => p.name.toLowerCase() === bm.name.toLowerCase()
                  );
                  const currNum = Number(bm.value);
                  const prevNum = prevBm ? Number(prevBm.value) : NaN;
                  const delta =
                    Number.isFinite(currNum) && Number.isFinite(prevNum)
                      ? Number((currNum - prevNum).toFixed(2))
                      : null;

                  return (
                    <div
                      key={bm.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-sm font-semibold">{bm.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {BENCHMARK_CATEGORY_LABELS[bm.category]}
                          {bm.notes ? ` · ${bm.notes}` : ""}
                        </div>
                      </div>
                      <div className="text-right tabular-metrics shrink-0">
                        <span className="text-base font-black text-foreground">
                          {bm.value} {BENCHMARK_UNIT_LABELS[bm.unit]}
                        </span>
                        {delta !== null && delta !== 0 && (
                          <span className="ml-2 text-xs font-bold text-brand-accent">
                            ({delta > 0 ? `+${delta}` : delta})
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Synthesis & Priorities */}
          {(activeAssessment.redFlags ||
            activeAssessment.priorities ||
            activeAssessment.generalNotes) && (
            <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Síntesis y prioridades del entrenamiento
              </div>
              {activeAssessment.redFlags && (
                <div className="text-xs border-l-2 border-destructive pl-3 py-1">
                  <strong className="uppercase tracking-wider text-destructive">
                    Alertas / dolor:
                  </strong>{" "}
                  <span className="text-muted-foreground">
                    {activeAssessment.redFlags}
                  </span>
                </div>
              )}
              {activeAssessment.priorities && (
                <div className="text-xs border-l-2 border-brand-accent pl-3 py-1">
                  <strong className="uppercase tracking-wider text-foreground">
                    Prioridades:
                  </strong>{" "}
                  <span className="text-muted-foreground">
                    {activeAssessment.priorities}
                  </span>
                </div>
              )}
              {activeAssessment.generalNotes && (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {activeAssessment.generalNotes}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* New Assessment Slide-Over Drawer */}
      <FormDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        size="lg"
        eyebrow={`Evaluación · ${clientName}`}
        title="NUEVA EVALUACIÓN FÍSICA"
        subtitle="Todos los campos son opcionales. Completá solo las pruebas y medidas que apliquen a este alumno."
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDrawerOpen(false)}
              className="w-full sm:w-auto rounded-full px-5 h-10 text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="client-assessment-form"
              disabled={saving}
              className="w-full sm:w-auto rounded-full font-bold uppercase tracking-wider px-6 h-10 text-xs"
            >
              {saving ? "Guardando evaluación..." : "Guardar evaluación"}
            </Button>
          </div>
        }
      >
        <form
          id="client-assessment-form"
          onSubmit={handleSaveAssessment}
          className="space-y-6"
        >
          {/* Meta */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={FIELD_LABEL_CLASS}>Etiqueta *</label>
              <input
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ej. Evaluación Inicial"
                className={FIELD_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={FIELD_LABEL_CLASS}>Fecha *</label>
              <input
                required
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={FIELD_INPUT_CLASS}
              />
            </div>
          </div>

          {/* 1. Anthropometry */}
          <FormSection
            title="1. Medidas corporales y composición (opcional)"
            description="Si cargás el peso, también se sincroniza con el gráfico de peso corporal."
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className={FIELD_LABEL_CLASS}>Peso (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder="75.5"
                  className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                />
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS}>Estatura (cm)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  placeholder="178"
                  className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                />
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS}>% Grasa</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={60}
                  value={bodyFatPct}
                  onChange={(e) => setBodyFatPct(e.target.value)}
                  placeholder="14.5"
                  className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                />
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS}>% Músculo</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={80}
                  value={muscleMassPct}
                  onChange={(e) => setMuscleMassPct(e.target.value)}
                  placeholder="44.0"
                  className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { label: "Cintura (cm)", val: waistCm, set: setWaistCm },
                { label: "Cadera (cm)", val: hipCm, set: setHipCm },
                { label: "Muslo (cm)", val: thighCm, set: setThighCm },
                { label: "Gemelo (cm)", val: calfCm, set: setCalfCm },
                { label: "Pecho (cm)", val: chestCm, set: setChestCm },
                { label: "Brazo (cm)", val: armCm, set: setArmCm },
              ].map((f) => (
                <div key={f.label}>
                  <label className={FIELD_LABEL_CLASS}>{f.label}</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    value={f.val}
                    onChange={(e) => f.set(e.target.value)}
                    placeholder="—"
                    className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                  />
                </div>
              ))}
            </div>
          </FormSection>

          {/* 2. Mobility & ROM */}
          <FormSection
            title="2. Movilidad y Rangos de Movimiento (ROM / FMS)"
            description="Agregá pruebas estándar deportivas/fútbol con un clic o creá una personalizada. Detecta asimetrías automáticamente."
          >
            <div className="flex flex-wrap gap-1.5">
              {ATHLETIC_ROM_PRESETS.map((preset) => {
                const alreadyAdded = mobilityRom.some(
                  (r) => r.name === preset.name
                );
                return (
                  <button
                    key={preset.name}
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => addRomPreset(preset)}
                    title={preset.hint}
                    className={`px-2.5 py-1.5 rounded-xl border text-xs transition-colors ${
                      alreadyAdded
                        ? "border-brand-accent/40 bg-brand-accent/10 text-muted-foreground opacity-60"
                        : "border-border bg-secondary/40 text-foreground hover:border-brand-accent"
                    }`}
                  >
                    + {preset.name}
                  </button>
                );
              })}
            </div>

            {/* Custom ROM adder */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
              <input
                value={customRomName}
                onChange={(e) => setCustomRomName(e.target.value)}
                placeholder="Otra prueba de ROM / movilidad..."
                className={`${FIELD_INPUT_CLASS} sm:col-span-5 py-2 text-xs`}
              />
              <select
                value={customRomUnit}
                onChange={(e) => setCustomRomUnit(e.target.value as RomUnit)}
                className={`${FIELD_INPUT_CLASS} sm:col-span-3 py-2 text-xs`}
              >
                {Object.entries(ROM_UNIT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <label className="sm:col-span-2 flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={customRomBilateral}
                  onChange={(e) => setCustomRomBilateral(e.target.checked)}
                />
                Izq/Der
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addCustomRom}
                className="sm:col-span-2 h-9 text-xs"
              >
                Agregar
              </Button>
            </div>

            {mobilityRom.length > 0 && (
              <div className="space-y-2.5 pt-2">
                {mobilityRom.map((rom, idx) => (
                  <div
                    key={rom.id}
                    className="rounded-xl border border-border bg-secondary/25 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">
                        {rom.name}{" "}
                        <span className="text-muted-foreground font-normal">
                          ({ROM_UNIT_LABELS[rom.unit]})
                        </span>
                      </span>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1 text-[11px] text-destructive cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(rom.painFlag)}
                            onChange={(e) =>
                              setMobilityRom((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? { ...r, painFlag: e.target.checked }
                                    : r
                                )
                              )
                            }
                          />
                          Dolor
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setMobilityRom((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {rom.bilateral ? (
                        <>
                          {rom.unit === "si_no" ? (
                            <>
                              <select
                                value={rom.leftValue || ""}
                                onChange={(e) =>
                                  setMobilityRom((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, leftValue: e.target.value }
                                        : r
                                    )
                                  )
                                }
                                className="rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs"
                              >
                                <option value="">Izquierda...</option>
                                <option value="Óptimo">Izq: Óptimo</option>
                                <option value="Limitado">Izq: Limitado</option>
                              </select>
                              <select
                                value={rom.rightValue || ""}
                                onChange={(e) =>
                                  setMobilityRom((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, rightValue: e.target.value }
                                        : r
                                    )
                                  )
                                }
                                className="rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs"
                              >
                                <option value="">Derecha...</option>
                                <option value="Óptimo">Der: Óptimo</option>
                                <option value="Limitado">Der: Limitado</option>
                              </select>
                            </>
                          ) : (
                            <>
                              <input
                                value={rom.leftValue || ""}
                                onChange={(e) =>
                                  setMobilityRom((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, leftValue: e.target.value }
                                        : r
                                    )
                                  )
                                }
                                placeholder={`Izq (${ROM_UNIT_LABELS[rom.unit]})`}
                                className="rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs tabular-metrics"
                              />
                              <input
                                value={rom.rightValue || ""}
                                onChange={(e) =>
                                  setMobilityRom((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, rightValue: e.target.value }
                                        : r
                                    )
                                  )
                                }
                                placeholder={`Der (${ROM_UNIT_LABELS[rom.unit]})`}
                                className="rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs tabular-metrics"
                              />
                            </>
                          )}
                        </>
                      ) : (
                        <input
                          value={rom.singleValue || ""}
                          onChange={(e) =>
                            setMobilityRom((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, singleValue: e.target.value }
                                  : r
                              )
                            )
                          }
                          placeholder={`Valor (${ROM_UNIT_LABELS[rom.unit]})`}
                          className="rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs tabular-metrics sm:col-span-2"
                        />
                      )}

                      <input
                        value={rom.notes || ""}
                        onChange={(e) =>
                          setMobilityRom((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, notes: e.target.value } : r
                            )
                          )
                        }
                        placeholder="Observación breve..."
                        className="rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </FormSection>

          {/* 3. Exercise & Performance Benchmarks */}
          <FormSection
            title="3. Ejercicios y pruebas base (Benchmarks)"
            description="Elegí pruebas atléticas, ejercicios de tu biblioteca o creá cualquier medición base."
          >
            <div className="flex flex-wrap gap-1.5">
              {ATHLETIC_BENCHMARK_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => addBenchmarkPreset(preset)}
                  className="px-2.5 py-1.5 rounded-xl border border-border bg-secondary/40 text-xs text-foreground hover:border-brand-accent transition-colors"
                >
                  + {preset.name}
                </button>
              ))}
            </div>

            {exercises.length > 0 && (
              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Agregar ejercicio de tu biblioteca
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const ex = exercises.find((x) => x.id === e.target.value);
                    if (ex) addLibraryExerciseBenchmark(ex);
                    e.target.value = "";
                  }}
                  className={`${FIELD_INPUT_CLASS} py-2 text-xs`}
                >
                  <option value="">Seleccionar ejercicio para medir...</option>
                  {exercises.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Custom Benchmark Adder */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                value={customBenchName}
                onChange={(e) => setCustomBenchName(e.target.value)}
                placeholder="Otra prueba o ejercicio..."
                className={`${FIELD_INPUT_CLASS} sm:col-span-5 py-2 text-xs`}
              />
              <select
                value={customBenchCategory}
                onChange={(e) =>
                  setCustomBenchCategory(e.target.value as BenchmarkCategory)
                }
                className={`${FIELD_INPUT_CLASS} sm:col-span-3 py-2 text-xs`}
              >
                {Object.entries(BENCHMARK_CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={customBenchUnit}
                onChange={(e) =>
                  setCustomBenchUnit(e.target.value as BenchmarkUnit)
                }
                className={`${FIELD_INPUT_CLASS} sm:col-span-2 py-2 text-xs`}
              >
                {Object.entries(BENCHMARK_UNIT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addCustomBenchmark}
                className="sm:col-span-2 h-9 text-xs"
              >
                Agregar
              </Button>
            </div>

            {benchmarks.length > 0 && (
              <div className="space-y-2 pt-2">
                {benchmarks.map((bm, idx) => (
                  <div
                    key={bm.id}
                    className="rounded-xl border border-border bg-secondary/25 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <div className="sm:col-span-4 text-xs font-bold truncate">
                      {bm.name}
                    </div>
                    <input
                      value={bm.value}
                      onChange={(e) =>
                        setBenchmarks((prev) =>
                          prev.map((b, i) =>
                            i === idx ? { ...b, value: e.target.value } : b
                          )
                        )
                      }
                      placeholder={`Marca (${BENCHMARK_UNIT_LABELS[bm.unit]})`}
                      className="sm:col-span-3 rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs tabular-metrics"
                    />
                    <input
                      value={bm.notes || ""}
                      onChange={(e) =>
                        setBenchmarks((prev) =>
                          prev.map((b, i) =>
                            i === idx ? { ...b, notes: e.target.value } : b
                          )
                        )
                      }
                      placeholder="Nota (ej. 5RM, RIR 2)"
                      className="sm:col-span-4 rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs"
                    />
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setBenchmarks((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </FormSection>

          {/* 4. Synthesis */}
          <FormSection title="4. Síntesis y prioridades (opcional)">
            <div>
              <label className={FIELD_LABEL_CLASS}>
                Alertas / molestias detectadas
              </label>
              <input
                value={redFlags}
                onChange={(e) => setRedFlags(e.target.value)}
                placeholder="Ej. Limitación en dorsiflexión tobillo derecho (-2 cm)"
                className={FIELD_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={FIELD_LABEL_CLASS}>
                Prioridades del próximo bloque
              </label>
              <input
                value={priorities}
                onChange={(e) => setPriorities(e.target.value)}
                placeholder="Ej. Movilidad de tobillo + fuerza unilateral de cadena posterior"
                className={FIELD_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={FIELD_LABEL_CLASS}>Observaciones generales</label>
              <textarea
                rows={2}
                value={generalNotes}
                onChange={(e) => setGeneralNotes(e.target.value)}
                placeholder="Notas adicionales de la sesión de evaluación..."
                className={FIELD_INPUT_CLASS}
              />
            </div>
          </FormSection>

          {formError && (
            <p className="text-xs text-destructive border-l-2 border-destructive pl-3 py-1">
              {formError}
            </p>
          )}
        </form>
      </FormDrawer>
    </div>
  );
}
