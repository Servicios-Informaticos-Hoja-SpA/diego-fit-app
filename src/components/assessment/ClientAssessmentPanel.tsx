"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileText,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { useCoachParameters } from "@/hooks/useCoachParameters";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
  FormSection,
} from "@/components/ui/FormDrawer";
import { ListCardSkeleton } from "@/components/ui/Skeletons";
import { useToast } from "@/components/ui/ToastProvider";
import { getSantiagoTodayIso } from "@/lib/date/santiago";
import {
  downloadAssessmentsCsv,
  openPrintableAssessmentReport,
} from "@/lib/export/reports";
import {
  BENCHMARK_UNIT_LABELS,
  ROM_UNIT_LABELS,
  type BenchmarkEntry,
  type ClientAssessmentDoc,
  type RomTestEntry,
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
  const { benchmarkCategoryLabel } = useCoachParameters();
  const [assessments, setAssessments] = useState<ClientAssessmentDoc[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(autoOpenNew && !isReadOnly);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form state (all optional except label & date)
  const [date, setDate] = useState(() => getSantiagoTodayIso());
  const [label, setLabel] = useState("Evaluación Inicial");
  const [repeatBase, setRepeatBase] = useState<ClientAssessmentDoc | null>(null);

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

  // Legacy ROM list (kept for backwards compatibility; new form uses free tests)
  const [mobilityRom, setMobilityRom] = useState<RomTestEntry[]>([]);
  const [showPerimeters, setShowPerimeters] = useState(false);

  // Free-form specific tests
  const [benchmarks, setBenchmarks] = useState<BenchmarkEntry[]>([]);

  // Observations
  const [generalNotes, setGeneralNotes] = useState("");

  const toast = useToast();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingAssessment, setDeletingAssessment] = useState(false);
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
    setRepeatBase(null);
    setDate(getSantiagoTodayIso());
    setLabel(
      assessments.length === 0
        ? "Evaluación Inicial"
        : `Evaluación #${assessments.length + 1}`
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
    setShowPerimeters(false);
    setBenchmarks([]);
    setGeneralNotes("");
    setFormError(null);
    setDrawerOpen(true);
  }

  function openRepeatAssessment(base: ClientAssessmentDoc) {
    setRepeatBase(base);
    setDate(getSantiagoTodayIso());
    setLabel(`${base.label} · Control`);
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
    setMobilityRom([]);
    setShowPerimeters(
      Boolean(
        base.anthropometry.waistCm ||
          base.anthropometry.hipCm ||
          base.anthropometry.thighCm ||
          base.anthropometry.calfCm ||
          base.anthropometry.chestCm ||
          base.anthropometry.armCm
      )
    );
    setBenchmarks([
      ...base.benchmarks.map((b) => ({
        id: uid("bm"),
        exerciseId: b.exerciseId ?? null,
        name: b.name,
        category: b.category,
        value: "",
        unit: b.unit,
        notes: "",
      })),
      ...(base.mobilityRom ?? []).map((r) => ({
        id: uid("bm"),
        exerciseId: null,
        name: r.name,
        category: "otro" as const,
        value: "",
        unit: "libre" as const,
        notes: "",
      })),
    ]);
    setGeneralNotes("");
    setFormError(null);
    setDrawerOpen(true);
  }

  function addFreeTest() {
    setBenchmarks((prev) => [
      ...prev,
      {
        id: uid("bm"),
        exerciseId: null,
        name: "",
        category: "otro",
        value: "",
        unit: "libre",
        notes: "",
      },
    ]);
  }

  async function handleSaveAssessment(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) return;

      const cleanBenchmarks = benchmarks
        .map((b) => ({ ...b, name: b.name.trim(), value: b.value.trim() }))
        .filter((b) => b.name !== "" && b.value !== "");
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
          label:
            label.trim() ||
            (assessments.length === 0
              ? "Evaluación Inicial"
              : `Evaluación #${assessments.length + 1}`),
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
          redFlags: "",
          priorities: "",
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

  function handleDeleteAssessment(id: string) {
    if (isReadOnly) return;
    setConfirmDeleteId(id);
  }

  async function confirmDeleteAssessment() {
    if (isReadOnly || !confirmDeleteId) return;
    setDeletingAssessment(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch(
        `/api/coach/clients/${clientId}/assessments?id=${encodeURIComponent(
          confirmDeleteId
        )}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.ok) {
        setSelectedId("");
        setConfirmDeleteId(null);
        toast.info("Evaluación eliminada.");
        triggerReload();
      } else {
        toast.error("No se pudo eliminar la evaluación.");
      }
    } finally {
      setDeletingAssessment(false);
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
            Evaluación física y pruebas específicas
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Crea tantas evaluaciones como necesites y repítelas en el tiempo sin
            sobrescribir las anteriores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {assessments.length > 0 && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => downloadAssessmentsCsv(clientName, assessments)}
                className="rounded-full text-xs h-9 px-3 gap-1.5"
                title="Exportar historial y evolución en Excel (.csv)"
              >
                <Download className="h-3.5 w-3.5" />
                Excel
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  openPrintableAssessmentReport(clientName, assessments)
                }
                className="rounded-full text-xs h-9 px-3 gap-1.5"
                title="Exportar informe y evolución en PDF"
              >
                <FileText className="h-3.5 w-3.5" />
                PDF
              </Button>
            </>
          )}
          {!isReadOnly && activeAssessment && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => openRepeatAssessment(activeAssessment)}
              className="rounded-full text-xs font-semibold h-9 px-3.5 gap-1.5"
              title="Re-evaluar esta misma evaluación completa mostrando las marcas anteriores"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-evaluar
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
            Carga una evaluación inicial opcional con medidas corporales y
            pruebas específicas para usar como línea de partida de{" "}
            {clientName}.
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
          {/* Visible List of All Saved Evaluations (Never Overwritten — Pick Any to View or Re-evaluate) */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
              Evaluaciones guardadas ({assessments.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {assessments.map((item) => {
                const isSelected = activeAssessment.id === item.id;
                const testsCount =
                  (item.benchmarks?.length ?? 0) +
                  (item.mobilityRom?.length ?? 0);
                const measuresCount = Object.values(
                  item.anthropometry ?? {}
                ).filter((v) => v !== null && v !== undefined).length;
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(item.id);
                      }
                    }}
                    className={`rounded-2xl border p-3.5 cursor-pointer transition-colors flex flex-col justify-between gap-2.5 ${
                      isSelected
                        ? "border-brand-accent bg-brand-accent/10"
                        : "border-border bg-card hover:border-foreground/30"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold truncate">
                          {item.label}
                        </span>
                        <span className="text-[11px] font-semibold text-muted-foreground tabular-metrics shrink-0">
                          {item.date}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5 tabular-metrics">
                        {measuresCount} medida(s) · {testsCount} prueba(s)
                      </div>
                    </div>

                    {!isReadOnly && (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openRepeatAssessment(item);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-accent hover:underline"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Re-evaluar esta
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteAssessment(item.id);
                          }}
                          aria-label={`Eliminar ${item.label}`}
                          className="text-muted-foreground hover:text-destructive p-1 rounded"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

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
                Pruebas específicas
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
                          {[
                            bm.category !== "otro"
                              ? benchmarkCategoryLabel(bm.category)
                              : "",
                            bm.notes ?? "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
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
        subtitle="Todos los campos son opcionales. Completa solo las pruebas y medidas que apliquen a este alumno."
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
                placeholder={
                  assessments.length === 0
                    ? "Evaluación Inicial"
                    : "Ej. Evaluación Fuerza / Media Maratón"
                }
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
            description="Si cargas el peso, también se sincroniza con el gráfico de peso corporal."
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
                  placeholder={
                    repeatBase?.anthropometry.weightKg != null
                      ? `Ant: ${repeatBase.anthropometry.weightKg}`
                      : "75.5"
                  }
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
                  placeholder={
                    repeatBase?.anthropometry.bodyFatPct != null
                      ? `Ant: ${repeatBase.anthropometry.bodyFatPct}`
                      : "14.5"
                  }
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
                  placeholder={
                    repeatBase?.anthropometry.muscleMassPct != null
                      ? `Ant: ${repeatBase.anthropometry.muscleMassPct}`
                      : "44.0"
                  }
                  className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                />
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowPerimeters((v) => !v)}
                className="text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
              >
                {showPerimeters ? "− Ocultar perímetros" : "+ Mostrar perímetros (opcional)"}
              </button>
              {showPerimeters && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3">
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
              )}
            </div>
          </FormSection>

          {/* 2. Free-form specific tests */}
          <FormSection
            title="2. Pruebas específicas"
            description="Campos libres: escribe el nombre de la prueba y el resultado tal como lo mides (ej. «Rodilla a pared» → «Izq 11 cm / Der 9 cm»)."
          >
            <datalist id="assessment-test-suggestions">
              {exercises.map((ex) => (
                <option key={ex.id} value={ex.name} />
              ))}
            </datalist>

            {benchmarks.length > 0 && (
              <div className="space-y-2">
                <div className="hidden sm:grid grid-cols-12 gap-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <span className="col-span-5">Prueba</span>
                  <span className="col-span-3">Resultado</span>
                  <span className="col-span-3">Nota</span>
                </div>
                {benchmarks.map((bm, idx) => (
                  <div
                    key={bm.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl border border-border bg-secondary/20 p-2 sm:p-1.5"
                  >
                    <input
                      list="assessment-test-suggestions"
                      value={bm.name}
                      onChange={(e) =>
                        setBenchmarks((prev) =>
                          prev.map((b, i) =>
                            i === idx ? { ...b, name: e.target.value } : b
                          )
                        )
                      }
                      placeholder="Nombre de la prueba"
                      className={`${FIELD_INPUT_CLASS} sm:col-span-5 py-2 text-xs`}
                    />
                    <input
                      value={bm.value}
                      onChange={(e) =>
                        setBenchmarks((prev) =>
                          prev.map((b, i) =>
                            i === idx ? { ...b, value: e.target.value } : b
                          )
                        )
                      }
                      placeholder={(() => {
                        const prevVal = repeatBase?.benchmarks.find(
                          (rb) => rb.name.toLowerCase() === bm.name.toLowerCase()
                        )?.value;
                        if (prevVal) return `Ant: ${prevVal}`;
                        return bm.unit !== "libre"
                          ? `Resultado (${BENCHMARK_UNIT_LABELS[bm.unit]})`
                          : "Resultado";
                      })()}
                      className={`${FIELD_INPUT_CLASS} sm:col-span-3 py-2 text-xs tabular-metrics`}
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
                      placeholder="Nota opcional"
                      className={`${FIELD_INPUT_CLASS} sm:col-span-3 py-2 text-xs`}
                    />
                    <div className="sm:col-span-1 flex justify-end sm:justify-center">
                      <button
                        type="button"
                        aria-label="Quitar prueba"
                        onClick={() =>
                          setBenchmarks((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="p-2 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addFreeTest}
              className="h-9 text-xs gap-1.5 rounded-full px-4"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar prueba
            </Button>
          </FormSection>

          {/* 3. General notes */}
          <FormSection title="3. Observaciones generales (opcional)">
            <textarea
              rows={3}
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
              placeholder="Molestias, prioridades, contexto de la evaluación..."
              className={FIELD_INPUT_CLASS}
            />
          </FormSection>

          {formError && (
            <p className="text-xs text-destructive border-l-2 border-destructive pl-3 py-1">
              {formError}
            </p>
          )}
        </form>
      </FormDrawer>

      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
          onClick={() => !deletingAssessment && setConfirmDeleteId(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-destructive">
                  Confirmar eliminación
                </div>
                <h3 className="font-display text-xl font-extrabold uppercase tracking-tight mt-0.5">
                  ELIMINAR EVALUACIÓN
                </h3>
              </div>
              <button
                type="button"
                disabled={deletingAssessment}
                onClick={() => setConfirmDeleteId(null)}
                aria-label="Cerrar"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              ¿Seguro que quieres eliminar esta evaluación? Esta acción no se puede deshacer.
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={deletingAssessment}
                onClick={() => setConfirmDeleteId(null)}
                className="rounded-full h-10 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deletingAssessment}
                onClick={() => void confirmDeleteAssessment()}
                className="rounded-full h-10 text-xs font-bold uppercase tracking-wider"
              >
                {deletingAssessment ? "Eliminando..." : "Eliminar"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
