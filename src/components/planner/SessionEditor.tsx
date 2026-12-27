"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ChevronsDownUp,
  ChevronsUpDown,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { BrandMediaPlaceholder } from "@/components/media/YouTubeFacade";
import {
  TemplateSearchPicker,
  type SearchableTemplateOption,
} from "@/components/planner/TemplateSearchPicker";
import { TacticalBoardCanvas } from "@/components/tactical/TacticalBoardCanvas";
import { Button } from "@/components/ui/button";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
  SegmentedControl,
} from "@/components/ui/FormDrawer";
import { useToast } from "@/components/ui/ToastProvider";
import { useCoachParameters } from "@/hooks/useCoachParameters";
import { getYouTubeThumbnailUrl } from "@/lib/media/youtube";
import {
  computeRunningStagesTimeline,
  formatOffsetClock,
} from "@/lib/running/stages";
import {
  CATEGORY_LABELS,
  EQUIPMENT_LABELS,
  MUSCLE_LABELS,
  type ExerciseDoc,
  type MuscleGroup,
} from "@/types/exercise";
import {
  BLOCK_FORMAT_LABELS,
  flattenSessionBlocks,
  type BlockFormat,
  type PrescribedSet,
  type RunningPlan,
  type RunningStage,
  type ScheduledSessionDoc,
  type SessionBlock,
  type SessionItem,
  type SessionPhase,
  type SessionType,
  type TemplateDoc,
} from "@/types/routine";
import type { TacticalBoardDoc } from "@/types/tactical";

interface SessionEditorProps {
  initialSession?: Partial<ScheduledSessionDoc>;
  exercises: ExerciseDoc[];
  tacticalBoards: TacticalBoardDoc[];
  blockTemplates: TemplateDoc[];
  routineTemplates: TemplateDoc[];
  lastLoadsByExercise?: Record<string, string>;
  submitLabel?: string;
  onSaveBlockTemplate?: (name: string, block: SessionBlock) => Promise<void>;
  onSaveRoutineTemplate?: (
    name: string,
    routinePayload: Record<string, unknown>
  ) => Promise<void>;
  onSave: (draft: {
    type: SessionType;
    title: string;
    estimatedMinutes: number | null;
    focusTags: string[];
    coachNotes: string;
    runningPlan?: RunningPlan | null;
    phases: SessionPhase[];
    sourceTemplateId?: string | null;
  }) => Promise<void>;
  onCancel: () => void;
  /** "block" = standalone block template editor (single block, no session metadata) */
  mode?: "session" | "block";
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function createDefaultBlock(name = "Bloque 1"): SessionBlock {
  return {
    id: uid("blk"),
    name,
    format: "standard",
    items: [],
  };
}

function extractInitialBlocks(
  initialSession: Partial<ScheduledSessionDoc> | undefined,
  isBlockMode: boolean
): SessionBlock[] {
  const flat = flattenSessionBlocks(initialSession?.phases);
  if (isBlockMode) {
    if (flat.length > 0) {
      return [JSON.parse(JSON.stringify(flat[0])) as SessionBlock];
    }
    return [createDefaultBlock("Bloque")];
  }
  const nonEmpty = flat.filter((b) => b.items.length > 0);
  if (nonEmpty.length > 0) {
    return JSON.parse(JSON.stringify(nonEmpty)) as SessionBlock[];
  }
  if (flat.length > 0) {
    return [JSON.parse(JSON.stringify(flat[0])) as SessionBlock];
  }
  return [createDefaultBlock("Bloque 1")];
}

export function SessionEditor({
  initialSession,
  exercises,
  tacticalBoards,
  blockTemplates,
  routineTemplates,
  lastLoadsByExercise = {},
  submitLabel = "Guardar sesión",
  onSaveBlockTemplate,
  onSaveRoutineTemplate,
  onSave,
  onCancel,
  mode = "session",
}: SessionEditorProps) {
  const isBlockMode = mode === "block";
  const toast = useToast();
  const {
    visibleMuscles,
    visibleBlockFormats,
    visibleRunningContinuous,
    visibleRunningBlocks,
  } = useCoachParameters();

  const [type, setType] = useState<SessionType>(
    initialSession?.type ?? "training"
  );
  const [title, setTitle] = useState(initialSession?.title ?? "");
  const [estimatedMinutes, setEstimatedMinutes] = useState(
    initialSession?.estimatedMinutes
      ? String(initialSession.estimatedMinutes)
      : "50"
  );
  const [focusTagsText, setFocusTagsText] = useState(
    (initialSession?.focusTags ?? []).join(", ")
  );
  const [coachNotes, setCoachNotes] = useState(
    initialSession?.coachNotes ?? ""
  );
  const [sourceTemplateId, setSourceTemplateId] = useState<string | null>(
    initialSession?.sourceTemplateId ?? null
  );
  const [blocks, setBlocks] = useState<SessionBlock[]>(() =>
    extractInitialBlocks(initialSession, isBlockMode)
  );

  // Per-item expandable "Más" panel, per-set override panel & collapsed blocks
  const [advancedItemId, setAdvancedItemId] = useState<string | null>(null);
  const [collapsedBlocks, setCollapsedBlocks] = useState<
    Record<string, boolean>
  >({});
  const [expandedSetsItemId, setExpandedSetsItemId] = useState<string | null>(
    null
  );

  // Multi-select Picker Drawer state
  const [pickerTargetBlockId, setPickerTargetBlockId] = useState<string | null>(
    null
  );
  const [pickerMode, setPickerMode] = useState<"exercise" | "tactical">(
    "exercise"
  );
  const [selectedExIds, setSelectedExIds] = useState<string[]>([]);
  const [libSearch, setLibSearch] = useState("");
  const [libMuscle, setLibMuscle] = useState<MuscleGroup | "">("");
  const [libPage, setLibPage] = useState(1);
  const [previewBoardId, setPreviewBoardId] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [runKind, setRunKind] = useState(
    initialSession?.runningPlan?.kind || "Fondo / Rodaje"
  );
  const [runDistanceKm, setRunDistanceKm] = useState(
    initialSession?.runningPlan?.targetDistanceKm
      ? String(initialSession.runningPlan.targetDistanceKm)
      : ""
  );
  const [runDurationMin, setRunDurationMin] = useState(
    initialSession?.runningPlan?.targetDurationMin
      ? String(initialSession.runningPlan.targetDurationMin)
      : ""
  );
  const [runTargetPace, setRunTargetPace] = useState(
    initialSession?.runningPlan?.targetPace || ""
  );
  const [runTargetZone, setRunTargetZone] = useState(
    initialSession?.runningPlan?.targetZone || ""
  );
  const [runIntervalsDetail, setRunIntervalsDetail] = useState(
    initialSession?.runningPlan?.intervalsDetail || ""
  );
  const [runStages, setRunStages] = useState<RunningStage[]>(
    initialSession?.runningPlan?.stages ?? []
  );
  const [runBuilderMode, setRunBuilderMode] = useState<"simple" | "stages">(
    (initialSession?.runningPlan?.stages?.length ?? 0) > 0
      ? "stages"
      : "simple"
  );

  const stageSummary = computeRunningStagesTimeline(runStages);

  function addRunningStage(
    presetLabel: string,
    mode: "distance" | "time" = "distance",
    value = 2,
    repeat = 1,
    targetPace = "5:30"
  ) {
    setRunStages((prev) => [
      ...prev,
      {
        id: uid("stg"),
        label: presetLabel,
        mode,
        value,
        repeat,
        restSec: repeat > 1 ? 90 : null,
        targetPace,
        targetZone: "",
      },
    ]);
  }

  const blockTemplateOptions = useMemo<SearchableTemplateOption[]>(() => {
    return blockTemplates.map((bt) => {
      const blk = bt.payload as SessionBlock | undefined;
      const itemCount = blk?.items?.length ?? 0;
      const formatLabel = blk?.format
        ? BLOCK_FORMAT_LABELS[blk.format]
        : "Bloque";
      const exerciseNames = (blk?.items ?? [])
        .map((it) => it.exerciseNameSnapshot)
        .join(" ");
      return {
        id: bt.id,
        name: bt.name,
        meta: `${formatLabel} · ${itemCount} ejercicio(s)`,
        searchText: exerciseNames,
      };
    });
  }, [blockTemplates]);

  const routineTemplateOptions = useMemo<SearchableTemplateOption[]>(() => {
    return routineTemplates.map((rt) => {
      const p = rt.payload as Partial<ScheduledSessionDoc> | undefined;
      const flatBlocks = flattenSessionBlocks(p?.phases).filter(
        (b) => b.items.length > 0
      );
      const itemCount = flatBlocks.reduce((acc, b) => acc + b.items.length, 0);
      const mins = p?.estimatedMinutes ? `${p.estimatedMinutes} min · ` : "";
      return {
        id: rt.id,
        name: rt.name,
        meta: `${mins}${flatBlocks.length} bloque(s) · ${itemCount} ejercicio(s)`,
        searchText: `${p?.title ?? ""} ${(p?.focusTags ?? []).join(" ")}`,
      };
    });
  }, [routineTemplates]);

  const filteredExercises = exercises.filter((ex) => {
    if (libMuscle && ex.primaryMuscle !== libMuscle) return false;
    if (!libSearch.trim()) return true;
    const q = libSearch.trim().toLowerCase();
    const muscleText = (MUSCLE_LABELS[ex.primaryMuscle] ?? "").toLowerCase();
    const equipText = (ex.equipment ?? [])
      .map((eq) => EQUIPMENT_LABELS[eq] ?? eq)
      .join(" ")
      .toLowerCase();
    return (
      ex.name.toLowerCase().includes(q) ||
      ex.aliases.some((a) => a.toLowerCase().includes(q)) ||
      muscleText.includes(q) ||
      equipText.includes(q)
    );
  });

  const LIB_PAGE_SIZE = 10;
  const libTotalPages = Math.max(
    1,
    Math.ceil(filteredExercises.length / LIB_PAGE_SIZE)
  );
  const safeLibPage = Math.min(libPage, libTotalPages);
  const paginatedExercises = filteredExercises.slice(
    (safeLibPage - 1) * LIB_PAGE_SIZE,
    safeLibPage * LIB_PAGE_SIZE
  );

  function buildExerciseItem(ex: ExerciseDoc): SessionItem {
    return {
      id: uid("item"),
      itemType: "exercise",
      exerciseId: ex.id,
      exerciseNameSnapshot: ex.name,
      metricType: ex.defaultMetricType,
      notes: "",
      sets: [1, 2, 3].map((n) => ({
        setNumber: n,
        targetReps: ex.defaultMetricType === "time" ? "" : "8-10",
        targetWeight: null,
        targetTimeSec: ex.defaultMetricType === "time" ? 30 : null,
        targetDistanceM: ex.defaultMetricType === "distance_time" ? 20 : null,
        targetRpe: null,
        targetRir: null,
        restSec: 60,
        tempo: "",
      })),
    };
  }

  function buildTacticalItem(board: TacticalBoardDoc): SessionItem {
    return {
      id: uid("item"),
      itemType: "tactical_board",
      tacticalBoardId: board.id,
      exerciseNameSnapshot: `Pizarra: ${board.title}`,
      metricType: "time",
      notes: board.description || "",
      sets: [
        {
          setNumber: 1,
          targetReps: "",
          targetWeight: null,
          targetTimeSec: 300,
          targetDistanceM: null,
          targetRpe: null,
          targetRir: null,
          restSec: 0,
          tempo: "",
        },
      ],
    };
  }

  function addItemsToBlock(blockId: string, newItems: SessionItem[]) {
    if (newItems.length === 0) return;
    setBlocks((prev) =>
      prev.map((blk) =>
        blk.id === blockId
          ? { ...blk, items: [...blk.items, ...newItems] }
          : blk
      )
    );
  }

  function openPicker(blockId: string, nextMode: "exercise" | "tactical") {
    setPickerTargetBlockId(blockId);
    setPickerMode(nextMode);
    setSelectedExIds([]);
    setLibSearch("");
    setLibMuscle("");
    setLibPage(1);
  }

  function togglePickExercise(id: string) {
    setSelectedExIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function confirmSelectedExercises() {
    if (!pickerTargetBlockId || selectedExIds.length === 0) return;
    const toAdd = selectedExIds
      .map((id) => exercises.find((e) => e.id === id))
      .filter((e): e is ExerciseDoc => Boolean(e))
      .map(buildExerciseItem);
    addItemsToBlock(pickerTargetBlockId, toAdd);
    setPickerTargetBlockId(null);
    setSelectedExIds([]);
  }

  function addBlock() {
    const newBlock = createDefaultBlock(`Bloque ${blocks.length + 1}`);
    setBlocks((prev) => [...prev, newBlock]);
  }

  function updateBlock(blockId: string, patch: Partial<SessionBlock>) {
    setBlocks((prev) =>
      prev.map((b) => (b.id === blockId ? { ...b, ...patch } : b))
    );
  }

  function moveBlock(idx: number, dir: -1 | 1) {
    setBlocks((prev) => {
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  }

  function deleteBlock(blockId: string) {
    setBlocks((prev) => prev.filter((b) => b.id !== blockId));
  }

  function updateItem(
    blockId: string,
    itemId: string,
    updater: (item: SessionItem) => SessionItem
  ) {
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId
          ? {
              ...b,
              items: b.items.map((it) =>
                it.id === itemId ? updater(it) : it
              ),
            }
          : b
      )
    );
  }

  function moveItem(blockId: string, idx: number, dir: -1 | 1) {
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== blockId) return b;
        const nextIdx = idx + dir;
        if (nextIdx < 0 || nextIdx >= b.items.length) return b;
        const copy = [...b.items];
        const [moved] = copy.splice(idx, 1);
        copy.splice(nextIdx, 0, moved);
        return { ...b, items: copy };
      })
    );
  }

  function removeItem(blockId: string, itemId: string) {
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId
          ? { ...b, items: b.items.filter((it) => it.id !== itemId) }
          : b
      )
    );
  }

  function updateSetCount(blockId: string, itemId: string, nextCount: number) {
    const safe = Math.max(1, Math.min(12, nextCount));
    updateItem(blockId, itemId, (item) => {
      const templateSet = item.sets[item.sets.length - 1] ?? {
        setNumber: 1,
        targetReps: "10",
        restSec: 60,
      };
      const sets: PrescribedSet[] = Array.from({ length: safe }, (_, idx) => {
        const existing = item.sets[idx];
        return existing
          ? { ...existing, setNumber: idx + 1 }
          : { ...templateSet, setNumber: idx + 1 };
      });
      return { ...item, sets };
    });
  }

  function updateAllSetsField(
    blockId: string,
    itemId: string,
    field: keyof PrescribedSet,
    value: unknown
  ) {
    updateItem(blockId, itemId, (item) => ({
      ...item,
      sets: item.sets.map((s) => ({ ...s, [field]: value })),
    }));
  }

  function updateSingleSetField(
    blockId: string,
    itemId: string,
    setIndex: number,
    field: keyof PrescribedSet,
    value: unknown
  ) {
    updateItem(blockId, itemId, (item) => ({
      ...item,
      sets: item.sets.map((s, idx) =>
        idx === setIndex ? { ...s, [field]: value } : s
      ),
    }));
  }

  function applyRoutineTemplate(tplId: string) {
    const tpl = routineTemplates.find((r) => r.id === tplId);
    if (!tpl) return;
    const p = tpl.payload as Partial<ScheduledSessionDoc>;
    if (!p) return;
    if (p.type) setType(p.type);
    setTitle(p.title || tpl.name);
    if (p.estimatedMinutes !== undefined && p.estimatedMinutes !== null) {
      setEstimatedMinutes(String(p.estimatedMinutes));
    }
    setFocusTagsText((p.focusTags ?? []).join(", "));
    setCoachNotes(p.coachNotes ?? "");
    if (p.runningPlan) {
      setRunKind(p.runningPlan.kind || "Fondo / Rodaje");
      setRunDistanceKm(
        p.runningPlan.targetDistanceKm
          ? String(p.runningPlan.targetDistanceKm)
          : ""
      );
      setRunDurationMin(
        p.runningPlan.targetDurationMin
          ? String(p.runningPlan.targetDurationMin)
          : ""
      );
      setRunTargetPace(p.runningPlan.targetPace || "");
      setRunTargetZone(p.runningPlan.targetZone || "");
      setRunIntervalsDetail(p.runningPlan.intervalsDetail || "");
      setRunStages(
        p.runningPlan.stages
          ? (JSON.parse(JSON.stringify(p.runningPlan.stages)) as RunningStage[])
          : []
      );
    }
    setSourceTemplateId(tpl.id);

    const flat = flattenSessionBlocks(p.phases);
    const nonEmpty = flat.filter((b) => b.items.length > 0);
    const chosen = nonEmpty.length > 0 ? nonEmpty : flat;
    const clonedBlocks: SessionBlock[] =
      chosen.length > 0
        ? (JSON.parse(JSON.stringify(chosen)) as SessionBlock[]).map((b) => ({
            ...b,
            id: uid("blk"),
          }))
        : [createDefaultBlock("Bloque 1")];
    setBlocks(clonedBlocks);
    setCollapsedBlocks({});
    toast.success(`Rutina "${tpl.name}" cargada.`);
  }

  function applyBlockTemplate(tplId: string) {
    const tpl = blockTemplates.find((b) => b.id === tplId);
    if (!tpl) return;
    const blk = tpl.payload as SessionBlock;
    if (!blk) return;
    const cloned: SessionBlock = {
      ...(JSON.parse(JSON.stringify(blk)) as SessionBlock),
      id: uid("blk"),
      name: blk.name || tpl.name,
    };

    // Replace default empty placeholder block(s) so no empty block is left behind
    setBlocks((prev) => {
      const hasAnyItems = prev.some((b) => b.items.length > 0);
      if (!hasAnyItems) {
        return [cloned];
      }
      return [...prev, cloned];
    });
    toast.success(`Bloque "${tpl.name}" agregado.`);
  }

  const allCollapsed =
    blocks.length > 0 && blocks.every((b) => Boolean(collapsedBlocks[b.id]));

  function toggleAllBlocksCollapsed() {
    if (allCollapsed) {
      setCollapsedBlocks({});
    } else {
      const next: Record<string, boolean> = {};
      for (const b of blocks) next[b.id] = true;
      setCollapsedBlocks(next);
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const serializedPhases: SessionPhase[] =
        type === "rest" || type === "running" ? [] : [{ phase: "main", blocks }];

      const useStages = runBuilderMode === "stages" && runStages.length > 0;
      const runningPlan: RunningPlan | null =
        type === "running"
          ? {
              kind: runKind,
              targetDistanceKm: useStages
                ? stageSummary.totalDistanceKm || null
                : runDistanceKm
                ? Number(runDistanceKm)
                : null,
              targetDurationMin: useStages
                ? Math.round(stageSummary.totalDurationSec / 60) || null
                : runDurationMin
                ? Number(runDurationMin)
                : null,
              targetPace: useStages ? undefined : runTargetPace.trim() || undefined,
              targetZone: useStages ? undefined : runTargetZone.trim() || undefined,
              stages: useStages ? runStages : [],
            }
          : null;

      await onSave({
        type,
        title: title.trim(),
        estimatedMinutes: estimatedMinutes ? Number(estimatedMinutes) : null,
        focusTags: focusTagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        coachNotes: coachNotes.trim(),
        runningPlan,
        phases: serializedPhases,
        sourceTemplateId,
      });
    } catch (err) {
      console.error("[SessionEditor] Failed to save:", err);
      toast.error(
        "No se pudo guardar la rutina.",
        err instanceof Error ? err.message : "Revisa tus permisos o intenta nuevamente."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      {isBlockMode ? (
        <div className="rounded-2xl border border-border bg-card p-5">
          <label className={FIELD_LABEL_CLASS}>
            Nombre de la plantilla de bloque *
          </label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Activación de cadera + core"
            className={FIELD_INPUT_CLASS}
          />
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-card p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 border-b border-border pb-3">
            <SegmentedControl
              value={type}
              onChange={(t) => {
                setType(t);
                if (t === "rest" && !title) setTitle("Día de descanso");
              }}
              options={[
                { value: "training", label: "Entreno" },
                { value: "running", label: "Corrida" },
                { value: "tactical", label: "Táctica" },
                { value: "rest", label: "Descanso" },
              ]}
              className="w-full sm:max-w-md"
            />

            {routineTemplateOptions.length > 0 && type !== "rest" && (
              <TemplateSearchPicker
                options={routineTemplateOptions}
                onSelect={applyRoutineTemplate}
                buttonLabel="Cargar rutina plantilla"
                searchPlaceholder="Buscar rutina por nombre o foco..."
                emptyLabel="No se encontraron rutinas."
                variant="outline"
                align="right"
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
            <div className="sm:col-span-6">
              <label className={FIELD_LABEL_CLASS}>Título de la rutina *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  type === "running"
                    ? "Ej. Fondo suave 8K / Intervalos 6×400m"
                    : "Ej. Tren inferior + Potencia"
                }
                className={FIELD_INPUT_CLASS}
              />
            </div>

            {type !== "rest" && (
              <>
                <div className="sm:col-span-2">
                  <label className={FIELD_LABEL_CLASS}>Duración (min)</label>
                  <input
                    type="number"
                    min={5}
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(e.target.value)}
                    className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className={FIELD_LABEL_CLASS}>Foco / categorías</label>
                  <input
                    value={focusTagsText}
                    onChange={(e) => setFocusTagsText(e.target.value)}
                    placeholder={
                      type === "running"
                        ? "Fondo, Zona 2, Intervalos"
                        : "Fuerza, Pesos libres, Fútbol"
                    }
                    className={FIELD_INPUT_CLASS}
                  />
                </div>
              </>
            )}
          </div>

          <div>
            <label className={FIELD_LABEL_CLASS}>
              {type === "rest"
                ? "Indicaciones de recuperación / descanso para el alumno"
                : "Notas generales de la sesión (opcional)"}
            </label>
            <textarea
              rows={2}
              value={coachNotes}
              onChange={(e) => setCoachNotes(e.target.value)}
              placeholder={
                type === "rest"
                  ? "Ej. Caminata suave 30 min + movilidad de cadera."
                  : "Ej. Priorizar velocidad en fase concéntrica."
              }
              className={FIELD_INPUT_CLASS}
            />
          </div>
        </div>
      )}

      {type === "running" && (
        <div className="rounded-2xl border border-brand-accent/30 bg-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
            <div className="text-xs font-bold uppercase tracking-widest text-brand-accent">
              Plan de corrida
            </div>
            <SegmentedControl
              value={runBuilderMode}
              onChange={(m) => {
                setRunBuilderMode(m);
                if (m === "stages" && runStages.length === 0) {
                  addRunningStage("Calentamiento", "distance", 2, 1, "5:50");
                }
              }}
              options={[
                { value: "simple", label: "Corrida simple" },
                { value: "stages", label: "Por etapas / intervalos" },
              ]}
              className="w-full sm:w-auto"
            />
          </div>

          {runBuilderMode === "simple" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className={FIELD_LABEL_CLASS}>Tipo de sesión</label>
                <select
                  value={runKind}
                  onChange={(e) => setRunKind(e.target.value)}
                  className={FIELD_INPUT_CLASS}
                >
                  {visibleRunningContinuous.map((opt) => (
                    <option key={opt.key} value={opt.label}>
                      {opt.label}
                    </option>
                  ))}
                  {runKind &&
                    !visibleRunningContinuous.some(
                      (opt) => opt.label === runKind
                    ) && <option value={runKind}>{runKind}</option>}
                </select>
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS}>Distancia (km)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={runDistanceKm}
                  onChange={(e) => setRunDistanceKm(e.target.value)}
                  placeholder="Ej. 12.0"
                  className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                />
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS}>Tiempo (min)</label>
                <input
                  type="number"
                  min="0"
                  value={runDurationMin}
                  onChange={(e) => setRunDurationMin(e.target.value)}
                  placeholder="Ej. 65"
                  className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                />
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS}>Ritmo (/km)</label>
                <input
                  value={runTargetPace}
                  onChange={(e) => setRunTargetPace(e.target.value)}
                  placeholder="Ej. 5:15"
                  className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                />
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS}>Zona / FC</label>
                <input
                  value={runTargetZone}
                  onChange={(e) => setRunTargetZone(e.target.value)}
                  placeholder="Ej. Z2 · 140-152"
                  className={FIELD_INPUT_CLASS}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="sm:w-56">
                  <label className={FIELD_LABEL_CLASS}>Tipo de sesión</label>
                  <select
                    value={runKind}
                    onChange={(e) => setRunKind(e.target.value)}
                    className={FIELD_INPUT_CLASS}
                  >
                    {visibleRunningBlocks.map((opt) => (
                      <option key={opt.key} value={opt.label}>
                        {opt.label}
                      </option>
                    ))}
                    {runKind &&
                      !visibleRunningBlocks.some(
                        (opt) => opt.label === runKind
                      ) && <option value={runKind}>{runKind}</option>}
                  </select>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addRunningStage("Calentamiento", "distance", 2, 1, "5:50")}
                    className="h-8 px-3 text-xs rounded-full"
                  >
                    + Calentamiento
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addRunningStage("Bloque ritmo", "distance", 6, 1, "5:00")}
                    className="h-8 px-3 text-xs rounded-full"
                  >
                    + Ritmo
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addRunningStage("Pasadas", "distance", 0.8, 6, "4:25")}
                    className="h-8 px-3 text-xs rounded-full"
                  >
                    + Pasadas
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addRunningStage("Soltar", "distance", 1.5, 1, "6:00")}
                    className="h-8 px-3 text-xs rounded-full"
                  >
                    + Soltar
                  </Button>
                </div>
              </div>

              {runStages.length > 0 && (
                <div className="space-y-2">
                  <div className="hidden sm:grid grid-cols-12 gap-2 px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <span className="col-span-3">Etapa</span>
                    <span className="col-span-2">Medida</span>
                    <span className="col-span-2">Cantidad</span>
                    <span className="col-span-1 text-center">Rep.</span>
                    <span className="col-span-2">Ritmo (/km)</span>
                    <span className="col-span-1">Zona</span>
                  </div>
                  {runStages.map((stg, idx) => {
                    const tl = stageSummary.items[idx];
                    return (
                      <div
                        key={stg.id}
                        className="rounded-xl border border-border bg-secondary/20 p-3 space-y-2"
                      >
                        <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center">
                          <input
                            value={stg.label}
                            onChange={(e) =>
                              setRunStages((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, label: e.target.value } : x
                                )
                              )
                            }
                            placeholder="Etapa"
                            className={`${FIELD_INPUT_CLASS} col-span-2 sm:col-span-3 py-1.5 text-xs font-semibold`}
                          />
                          <select
                            value={stg.mode}
                            onChange={(e) =>
                              setRunStages((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? { ...x, mode: e.target.value as "distance" | "time" }
                                    : x
                                )
                              )
                            }
                            className={`${FIELD_INPUT_CLASS} sm:col-span-2 py-1.5 text-xs`}
                          >
                            <option value="distance">km</option>
                            <option value="time">min</option>
                          </select>
                          <input
                            type="number"
                            step="0.1"
                            min="0.1"
                            value={stg.value}
                            onChange={(e) =>
                              setRunStages((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, value: Number(e.target.value) } : x
                                )
                              )
                            }
                            className={`${FIELD_INPUT_CLASS} sm:col-span-2 py-1.5 text-xs tabular-metrics`}
                          />
                          <input
                            type="number"
                            min="1"
                            value={stg.repeat ?? 1}
                            onChange={(e) =>
                              setRunStages((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, repeat: Number(e.target.value) } : x
                                )
                              )
                            }
                            className={`${FIELD_INPUT_CLASS} sm:col-span-1 py-1.5 text-xs tabular-metrics text-center`}
                          />
                          <input
                            value={stg.targetPace ?? ""}
                            onChange={(e) =>
                              setRunStages((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, targetPace: e.target.value } : x
                                )
                              )
                            }
                            placeholder="5:15"
                            className={`${FIELD_INPUT_CLASS} sm:col-span-2 py-1.5 text-xs tabular-metrics`}
                          />
                          <input
                            value={stg.targetZone ?? ""}
                            onChange={(e) =>
                              setRunStages((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, targetZone: e.target.value } : x
                                )
                              )
                            }
                            placeholder="Z2"
                            className={`${FIELD_INPUT_CLASS} sm:col-span-1 py-1.5 text-xs`}
                          />
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setRunStages((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1.5 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        {tl && (
                          <div className="text-[11px] text-muted-foreground tabular-metrics flex flex-wrap gap-3">
                            <span>
                              Cambio: <strong>{formatOffsetClock(tl.startSec)} → {formatOffsetClock(tl.endSec)}</strong>
                            </span>
                            {tl.distanceKm > 0 && <span>{tl.distanceKm} km</span>}
                            {(stg.repeat ?? 1) > 1 && (
                              <span className="inline-flex items-center gap-1">
                                Pausa (seg):
                                <input
                                  type="number"
                                  min="0"
                                  value={stg.restSec ?? 90}
                                  onChange={(e) =>
                                    setRunStages((prev) =>
                                      prev.map((x, i) =>
                                        i === idx ? { ...x, restSec: Number(e.target.value) } : x
                                      )
                                    )
                                  }
                                  className="w-14 rounded border border-input bg-background px-1.5 py-0.5 text-[11px]"
                                />
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <div className="rounded-xl bg-brand-accent/10 border border-brand-accent/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-metrics">
                    <span className="font-bold text-brand-accent">
                      Total automático: {stageSummary.totalDistanceKm} km ·{" "}
                      {Math.round(stageSummary.totalDurationSec / 60)} min aprox.
                    </span>
                    <span className="text-muted-foreground">
                      Los cambios se calculan según el ritmo de cada etapa.
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Flat Clean Block Builder (Only for Entrenamiento / Táctica, never Rest or Running) */}
      {type !== "rest" && type !== "running" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-bold uppercase tracking-widest text-brand-accent">
                {isBlockMode
                  ? "Contenido del bloque"
                  : `Bloques (${blocks.length})`}
              </span>
              {!isBlockMode && blocks.length > 1 && (
                <button
                  type="button"
                  onClick={toggleAllBlocksCollapsed}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 h-7 text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                >
                  {allCollapsed ? (
                    <>
                      <ChevronsUpDown className="h-3 w-3" />
                      Expandir todos
                    </>
                  ) : (
                    <>
                      <ChevronsDownUp className="h-3 w-3" />
                      Minimizar todos
                    </>
                  )}
                </button>
              )}
            </div>

            {!isBlockMode && (
              <div className="flex flex-wrap items-center gap-2">
                {blockTemplateOptions.length > 0 && (
                  <TemplateSearchPicker
                    options={blockTemplateOptions}
                    onSelect={applyBlockTemplate}
                    buttonLabel="Agregar bloque desde plantilla"
                    searchPlaceholder="Buscar bloque por nombre o ejercicio..."
                    emptyLabel="No se encontraron bloques con ese filtro."
                    variant="primary"
                    align="right"
                  />
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={addBlock}
                  className="rounded-full text-xs h-9 px-4 gap-1.5 font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nuevo bloque
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-3.5">
            {blocks.map((block, blockIdx) => {
              const isCollapsed = Boolean(collapsedBlocks[block.id]);

              return (
                <div
                  key={block.id}
                  className="rounded-2xl border border-border bg-card overflow-hidden transition-all"
                >
                  {/* Collapsible Block Header Bar */}
                  <div
                    className={`px-4 sm:px-5 py-3 flex items-center justify-between gap-2.5 ${
                      isCollapsed
                        ? "bg-card hover:bg-secondary/30 transition-colors"
                        : "bg-secondary/25 border-b border-border"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedBlocks((prev) => ({
                          ...prev,
                          [block.id]: !isCollapsed,
                        }))
                      }
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-brand-accent">
                        {isCollapsed ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronUp className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold uppercase tracking-wider text-foreground truncate">
                          {block.name || `Bloque ${blockIdx + 1}`}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate tabular-metrics">
                          {BLOCK_FORMAT_LABELS[block.format]} ·{" "}
                          {block.items.length} ejercicio(s)
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {!isBlockMode && blocks.length > 1 && (
                        <>
                          <button
                            type="button"
                            disabled={blockIdx === 0}
                            onClick={() => moveBlock(blockIdx, -1)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground disabled:opacity-40"
                            title="Subir bloque"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={blockIdx === blocks.length - 1}
                            onClick={() => moveBlock(blockIdx, 1)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground disabled:opacity-40"
                            title="Bajar bloque"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedBlocks((prev) => ({
                            ...prev,
                            [block.id]: !isCollapsed,
                          }))
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {isCollapsed ? "Expandir" : "Minimizar"}
                      </button>

                      {!isBlockMode && blocks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteBlock(block.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-destructive"
                          title="Eliminar bloque"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded Block Body */}
                  {!isCollapsed && (
                    <div className="p-4 sm:p-5 space-y-4">
                      {/* Block Settings Row */}
                      <div className="flex flex-wrap items-end gap-2.5 border-b border-border pb-3.5">
                        {!isBlockMode && (
                          <div className="flex-1 min-w-[160px]">
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                              Nombre del bloque
                            </label>
                            <input
                              value={block.name}
                              onChange={(e) =>
                                updateBlock(block.id, { name: e.target.value })
                              }
                              className="w-full rounded-xl border border-input bg-secondary/40 px-3 py-2 text-xs font-bold uppercase tracking-wider"
                            />
                          </div>
                        )}

                        <div className="min-w-[165px]">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                            Formato
                          </label>
                          <select
                            value={block.format}
                            onChange={(e) =>
                              updateBlock(block.id, {
                                format: e.target.value as BlockFormat,
                              })
                            }
                            className="w-full rounded-xl border border-input bg-secondary px-2.5 py-2 text-xs"
                          >
                            {visibleBlockFormats.map((opt) => (
                              <option key={opt.key} value={opt.key}>
                                {opt.label}
                              </option>
                            ))}
                            {!visibleBlockFormats.some(
                              (opt) => opt.key === block.format
                            ) && (
                              <option value={block.format}>
                                {BLOCK_FORMAT_LABELS[block.format] ??
                                  block.format}
                              </option>
                            )}
                          </select>
                        </div>

                        {(block.format === "circuit" ||
                          block.format === "emom" ||
                          block.format === "tabata") && (
                          <div className="w-20">
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                              Rondas
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={block.rounds ?? ""}
                              onChange={(e) =>
                                updateBlock(block.id, {
                                  rounds: e.target.value
                                    ? Number(e.target.value)
                                    : null,
                                })
                              }
                              className="w-full rounded-xl border border-input bg-secondary px-2.5 py-2 text-xs tabular-metrics"
                            />
                          </div>
                        )}

                        {(block.format === "amrap" ||
                          block.format === "emom") && (
                          <div className="w-24">
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                              Tiempo (s)
                            </label>
                            <input
                              type="number"
                              min={10}
                              value={block.timeCapSec ?? ""}
                              onChange={(e) =>
                                updateBlock(block.id, {
                                  timeCapSec: e.target.value
                                    ? Number(e.target.value)
                                    : null,
                                })
                              }
                              className="w-full rounded-xl border border-input bg-secondary px-2.5 py-2 text-xs tabular-metrics"
                            />
                          </div>
                        )}

                        {!isBlockMode &&
                          onSaveBlockTemplate &&
                          block.items.length > 0 && (
                            <div className="ml-auto">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={async () => {
                                  try {
                                    await onSaveBlockTemplate(block.name, block);
                                    toast.success(
                                      `Bloque "${block.name}" guardado como plantilla.`
                                    );
                                  } catch {
                                    toast.error(
                                      "No se pudo guardar la plantilla de bloque."
                                    );
                                  }
                                }}
                                className="text-xs h-8 whitespace-nowrap"
                              >
                                Guardar bloque
                              </Button>
                            </div>
                          )}
                      </div>

                      {/* Block Items */}
                      {block.items.length > 0 && (
                        <div className="divide-y divide-border">
                          {block.items.map((item, idx) => {
                            const firstSet = item.sets[0] ?? { setNumber: 1 };
                            const isTactical =
                              item.itemType === "tactical_board";
                            const isAdvancedOpen = advancedItemId === item.id;
                            const isExpandedSets =
                              expandedSetsItemId === item.id;
                            const lastLoad = item.exerciseId
                              ? lastLoadsByExercise[item.exerciseId]
                              : undefined;

                            return (
                              <div key={item.id} className="py-3.5 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-sm font-bold flex items-center gap-2">
                                      <span className="truncate">
                                        {idx + 1}. {item.exerciseNameSnapshot}
                                      </span>
                                      {isTactical && (
                                        <span className="text-[11px] uppercase tracking-wider text-brand-complementary font-bold shrink-0">
                                          · Pizarra
                                        </span>
                                      )}
                                    </div>
                                    {lastLoad && (
                                      <div className="text-[11px] text-brand-accent tabular-metrics mt-0.5">
                                        Última carga real: {lastLoad}
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    {!isTactical && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setAdvancedItemId(
                                            isAdvancedOpen ? null : item.id
                                          )
                                        }
                                        className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                                          isAdvancedOpen
                                            ? "border-brand-accent text-brand-accent bg-brand-accent/10"
                                            : "border-border text-muted-foreground hover:text-foreground"
                                        }`}
                                        title="Opciones avanzadas (tiempo, tempo, nota, por serie)"
                                      >
                                        <SlidersHorizontal className="h-3 w-3" />
                                        Más
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        moveItem(block.id, idx, -1)
                                      }
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
                                      title="Subir"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => moveItem(block.id, idx, 1)}
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
                                      title="Bajar"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        removeItem(block.id, item.id)
                                      }
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-destructive"
                                      title="Quitar"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {isTactical ? (
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                                    <div className="sm:col-span-3">
                                      <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                                        Duración (seg)
                                      </label>
                                      <input
                                        type="number"
                                        min={30}
                                        value={firstSet.targetTimeSec ?? 300}
                                        onChange={(e) =>
                                          updateAllSetsField(
                                            block.id,
                                            item.id,
                                            "targetTimeSec",
                                            e.target.value
                                              ? Number(e.target.value)
                                              : null
                                          )
                                        }
                                        className="w-full rounded-xl border border-input bg-secondary/40 px-3 py-2 text-xs tabular-metrics"
                                      />
                                    </div>
                                    <div className="sm:col-span-9">
                                      <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                                        Indicaciones tácticas
                                      </label>
                                      <input
                                        value={item.notes ?? ""}
                                        onChange={(e) =>
                                          updateItem(
                                            block.id,
                                            item.id,
                                            (prev) => ({
                                              ...prev,
                                              notes: e.target.value,
                                            })
                                          )
                                        }
                                        placeholder="Ej. Ejecutar a máxima intensidad con 2 toques..."
                                        className="w-full rounded-xl border border-input bg-secondary/40 px-3 py-2 text-xs"
                                      />
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    {/* Essential 4-field strip */}
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                      <div>
                                        <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                                          Series
                                        </label>
                                        <input
                                          type="number"
                                          min={1}
                                          max={12}
                                          value={item.sets.length}
                                          onChange={(e) =>
                                            updateSetCount(
                                              block.id,
                                              item.id,
                                              Number(e.target.value) || 1
                                            )
                                          }
                                          className="w-full rounded-xl border border-input bg-secondary/40 px-3 py-2 text-xs tabular-metrics"
                                        />
                                      </div>
                                      <div>
                                        <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                                          {item.metricType === "time"
                                            ? "Tiempo (seg)"
                                            : "Reps / Rango"}
                                        </label>
                                        {item.metricType === "time" ? (
                                          <input
                                            type="number"
                                            min={0}
                                            value={firstSet.targetTimeSec ?? ""}
                                            onChange={(e) =>
                                              updateAllSetsField(
                                                block.id,
                                                item.id,
                                                "targetTimeSec",
                                                e.target.value
                                                  ? Number(e.target.value)
                                                  : null
                                              )
                                            }
                                            placeholder="45"
                                            className="w-full rounded-xl border border-input bg-secondary/40 px-3 py-2 text-xs tabular-metrics"
                                          />
                                        ) : (
                                          <input
                                            value={firstSet.targetReps ?? ""}
                                            onChange={(e) =>
                                              updateAllSetsField(
                                                block.id,
                                                item.id,
                                                "targetReps",
                                                e.target.value
                                              )
                                            }
                                            placeholder="8-10"
                                            className="w-full rounded-xl border border-input bg-secondary/40 px-3 py-2 text-xs"
                                          />
                                        )}
                                      </div>
                                      <div>
                                        <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                                          Peso (kg)
                                        </label>
                                        <input
                                          type="number"
                                          step="0.5"
                                          min={0}
                                          value={firstSet.targetWeight ?? ""}
                                          onChange={(e) =>
                                            updateAllSetsField(
                                              block.id,
                                              item.id,
                                              "targetWeight",
                                              e.target.value
                                                ? Number(e.target.value)
                                                : null
                                            )
                                          }
                                          placeholder="Opcional"
                                          className="w-full rounded-xl border border-input bg-secondary/40 px-3 py-2 text-xs tabular-metrics"
                                        />
                                      </div>
                                      <div>
                                        <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                                          Descanso (seg)
                                        </label>
                                        <input
                                          type="number"
                                          min={0}
                                          value={firstSet.restSec ?? ""}
                                          onChange={(e) =>
                                            updateAllSetsField(
                                              block.id,
                                              item.id,
                                              "restSec",
                                              e.target.value
                                                ? Number(e.target.value)
                                                : null
                                            )
                                          }
                                          placeholder="60"
                                          className="w-full rounded-xl border border-input bg-secondary/40 px-3 py-2 text-xs tabular-metrics"
                                        />
                                      </div>
                                    </div>

                                    {/* Advanced panel */}
                                    {isAdvancedOpen && (
                                      <div className="rounded-xl border border-border bg-secondary/20 p-3 space-y-2.5">
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                          <div>
                                            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                                              Tiempo extra (seg)
                                            </label>
                                            <input
                                              type="number"
                                              min={0}
                                              value={
                                                firstSet.targetTimeSec ?? ""
                                              }
                                              onChange={(e) =>
                                                updateAllSetsField(
                                                  block.id,
                                                  item.id,
                                                  "targetTimeSec",
                                                  e.target.value
                                                    ? Number(e.target.value)
                                                    : null
                                                )
                                              }
                                              placeholder="Opcional"
                                              className="w-full rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs tabular-metrics"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                                              Tempo (ej. 3-1-1)
                                            </label>
                                            <input
                                              value={firstSet.tempo ?? ""}
                                              onChange={(e) =>
                                                updateAllSetsField(
                                                  block.id,
                                                  item.id,
                                                  "tempo",
                                                  e.target.value
                                                )
                                              }
                                              placeholder="3-1-1-0"
                                              className="w-full rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                                              RPE objetivo
                                            </label>
                                            <input
                                              type="number"
                                              step="0.5"
                                              min={1}
                                              max={10}
                                              value={firstSet.targetRpe ?? ""}
                                              onChange={(e) =>
                                                updateAllSetsField(
                                                  block.id,
                                                  item.id,
                                                  "targetRpe",
                                                  e.target.value
                                                    ? Number(e.target.value)
                                                    : null
                                                )
                                              }
                                              placeholder="8"
                                              className="w-full rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs tabular-metrics"
                                            />
                                          </div>
                                        </div>

                                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                          <input
                                            value={item.notes ?? ""}
                                            onChange={(e) =>
                                              updateItem(
                                                block.id,
                                                item.id,
                                                (prev) => ({
                                                  ...prev,
                                                  notes: e.target.value,
                                                })
                                              )
                                            }
                                            placeholder="Nota técnica / distancia para este ejercicio..."
                                            className="flex-1 rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs"
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setExpandedSetsItemId(
                                                isExpandedSets ? null : item.id
                                              )
                                            }
                                            className="text-xs text-brand-accent hover:underline shrink-0 text-left"
                                          >
                                            {isExpandedSets
                                              ? "Ocultar series"
                                              : "Personalizar por serie"}
                                          </button>
                                        </div>

                                        {isExpandedSets && (
                                          <div className="space-y-1.5 pt-2 border-t border-border">
                                            {item.sets.map((s, sIdx) => (
                                              <div
                                                key={s.setNumber}
                                                className="grid grid-cols-5 gap-2 items-center text-xs"
                                              >
                                                <span className="font-semibold text-muted-foreground">
                                                  Serie {s.setNumber}
                                                </span>
                                                <input
                                                  value={s.targetReps ?? ""}
                                                  onChange={(e) =>
                                                    updateSingleSetField(
                                                      block.id,
                                                      item.id,
                                                      sIdx,
                                                      "targetReps",
                                                      e.target.value
                                                    )
                                                  }
                                                  placeholder="Reps"
                                                  className="rounded-lg border border-input bg-secondary px-2 py-1"
                                                />
                                                <input
                                                  type="number"
                                                  step="0.5"
                                                  value={s.targetWeight ?? ""}
                                                  onChange={(e) =>
                                                    updateSingleSetField(
                                                      block.id,
                                                      item.id,
                                                      sIdx,
                                                      "targetWeight",
                                                      e.target.value
                                                        ? Number(e.target.value)
                                                        : null
                                                    )
                                                  }
                                                  placeholder="kg"
                                                  className="rounded-lg border border-input bg-secondary px-2 py-1 tabular-metrics"
                                                />
                                                <input
                                                  type="number"
                                                  step="0.5"
                                                  value={s.targetRpe ?? ""}
                                                  onChange={(e) =>
                                                    updateSingleSetField(
                                                      block.id,
                                                      item.id,
                                                      sIdx,
                                                      "targetRpe",
                                                      e.target.value
                                                        ? Number(e.target.value)
                                                        : null
                                                    )
                                                  }
                                                  placeholder="RPE"
                                                  className="rounded-lg border border-input bg-secondary px-2 py-1 tabular-metrics"
                                                />
                                                <input
                                                  type="number"
                                                  value={s.restSec ?? ""}
                                                  onChange={(e) =>
                                                    updateSingleSetField(
                                                      block.id,
                                                      item.id,
                                                      sIdx,
                                                      "restSec",
                                                      e.target.value
                                                        ? Number(e.target.value)
                                                        : null
                                                    )
                                                  }
                                                  placeholder="Desc (s)"
                                                  className="rounded-lg border border-input bg-secondary px-2 py-1 tabular-metrics"
                                                />
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Clean Action Bar to Add Exercises or Tactical Boards */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openPicker(block.id, "exercise")}
                          className="h-10 w-full rounded-xl border-dashed text-xs font-semibold gap-1.5 justify-center hover:border-brand-accent hover:text-brand-accent"
                        >
                          <Plus className="h-4 w-4" />
                          Agregar ejercicios ({exercises.length})
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openPicker(block.id, "tactical")}
                          className="h-10 w-full rounded-xl border-dashed text-xs font-semibold gap-1.5 justify-center hover:border-brand-complementary hover:text-brand-complementary"
                        >
                          <ClipboardList className="h-4 w-4" />
                          Agregar pizarra táctica ({tacticalBoards.length})
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer Actions (Static on mobile so it never floats over blocks/inputs; sticky on desktop) */}
      <div className="lg:sticky lg:bottom-4 z-30 rounded-2xl border border-border bg-card p-3 sm:p-3.5 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          {!isBlockMode &&
            onSaveRoutineTemplate &&
            type !== "rest" &&
            title.trim() && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full sm:w-auto text-xs rounded-full"
                onClick={async () => {
                  try {
                    await onSaveRoutineTemplate(title.trim(), {
                      type,
                      title: title.trim(),
                      estimatedMinutes: estimatedMinutes
                        ? Number(estimatedMinutes)
                        : null,
                      focusTags: focusTagsText
                        .split(",")
                        .map((t) => t.trim())
                        .filter(Boolean),
                      coachNotes: coachNotes.trim(),
                      phases: [{ phase: "main", blocks }],
                    });
                    toast.success(
                      `Rutina "${title.trim()}" guardada en tus plantillas.`
                    );
                  } catch {
                    toast.error("No se pudo guardar la plantilla de rutina.");
                  }
                }}
              >
                Guardar como plantilla
              </Button>
            )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            className="w-full sm:w-auto rounded-full text-xs h-9 sm:h-10 px-5"
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto rounded-full font-bold uppercase tracking-wider text-xs h-10 px-5 whitespace-nowrap"
          >
            {saving ? "Guardando..." : submitLabel}
          </Button>
        </div>
      </div>

      {/* Multi-Select Exercise & Tactical Board Picker Drawer */}
      <FormDrawer
        open={Boolean(pickerTargetBlockId)}
        onClose={() => setPickerTargetBlockId(null)}
        size="lg"
        eyebrow="Selector rápido"
        title={
          pickerMode === "exercise" ? "AGREGAR EJERCICIOS" : "AGREGAR PIZARRA"
        }
        subtitle={
          pickerMode === "exercise"
            ? "Selecciona uno o varios ejercicios y agrégalos juntos al bloque."
            : "Elige una jugada táctica para insertarla en el bloque."
        }
        footer={
          pickerMode === "exercise" ? (
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground text-center sm:text-left">
                {selectedExIds.length === 0
                  ? "Toca los ejercicios que quieras sumar"
                  : `${selectedExIds.length} ejercicio(s) seleccionado(s)`}
              </span>
              <div className="grid grid-cols-2 sm:flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPickerTargetBlockId(null)}
                  className="rounded-full text-xs h-10 px-5"
                >
                  Cerrar
                </Button>
                <Button
                  type="button"
                  disabled={selectedExIds.length === 0}
                  onClick={confirmSelectedExercises}
                  className="rounded-full font-bold uppercase tracking-wider text-xs h-10 px-5"
                >
                  Agregar ({selectedExIds.length})
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {pickerMode === "exercise" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="search"
                value={libSearch}
                onChange={(e) => {
                  setLibSearch(e.target.value);
                  setLibPage(1);
                }}
                placeholder="Buscar por nombre, músculo o equipamiento..."
                className={`${FIELD_INPUT_CLASS} sm:col-span-7 py-2 text-xs`}
              />
              <select
                value={libMuscle}
                onChange={(e) => {
                  setLibMuscle(e.target.value as MuscleGroup | "");
                  setLibPage(1);
                }}
                className={`${FIELD_INPUT_CLASS} sm:col-span-5 py-2 text-xs`}
              >
                <option value="">Todos los músculos</option>
                {visibleMuscles.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {paginatedExercises.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No se encontraron ejercicios con ese filtro.
              </div>
            ) : (
              <div className="space-y-2">
                {paginatedExercises.map((ex) => {
                  const isSelected = selectedExIds.includes(ex.id);
                  const thumbUrl = ex.youtubeVideoId
                    ? getYouTubeThumbnailUrl(ex.youtubeVideoId)
                    : ex.fallbackMediaUrl;
                  const equipLabel = (ex.equipment ?? [])
                    .slice(0, 2)
                    .map((eq) => EQUIPMENT_LABELS[eq] ?? eq)
                    .join(", ");

                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => togglePickExercise(ex.id)}
                      className={`w-full flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                        isSelected
                          ? "border-brand-accent bg-brand-accent/10"
                          : "border-border bg-secondary/30 hover:bg-secondary/60"
                      }`}
                    >
                      <div className="w-16 aspect-video rounded-lg overflow-hidden border border-border bg-secondary shrink-0">
                        {thumbUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumbUrl}
                            alt={ex.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <BrandMediaPlaceholder compact />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate">
                          {ex.name}
                        </div>
                        <div className="text-xs text-muted-foreground truncate mt-0.5">
                          {MUSCLE_LABELS[ex.primaryMuscle] ?? ex.primaryMuscle}
                          {equipLabel ? ` · ${equipLabel}` : ""}
                          {ex.category
                            ? ` · ${CATEGORY_LABELS[ex.category]}`
                            : ""}
                        </div>
                      </div>
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full border shrink-0 transition-colors ${
                          isSelected
                            ? "border-brand-accent bg-brand-accent text-brand-accent-fg"
                            : "border-border text-transparent"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {libTotalPages > 1 && (
              <div className="flex items-center justify-between pt-2 border-t border-border text-xs text-muted-foreground">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safeLibPage <= 1}
                  onClick={() => setLibPage((p) => Math.max(1, p - 1))}
                  className="h-8 text-xs"
                >
                  Anterior
                </Button>
                <span className="tabular-metrics">
                  Página {safeLibPage} de {libTotalPages} (
                  {filteredExercises.length})
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safeLibPage >= libTotalPages}
                  onClick={() =>
                    setLibPage((p) => Math.min(libTotalPages, p + 1))
                  }
                  className="h-8 text-xs"
                >
                  Siguiente
                </Button>
              </div>
            )}
          </div>
        ) : tacticalBoards.length === 0 ? (
          <div className="py-10 text-center text-xs text-muted-foreground">
            Todavía no tienes pizarras tácticas creadas. Créalas desde la sección{" "}
            <strong>Pizarras</strong>.
          </div>
        ) : (
          <div className="space-y-2.5">
            {tacticalBoards.map((board) => {
              const isPreview = previewBoardId === board.id;
              return (
                <div
                  key={board.id}
                  className="rounded-xl border border-border bg-secondary/35 p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">
                        {board.title}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {board.steps?.length || 1} paso(s) ·{" "}
                        {board.pitchType === "full"
                          ? "Cancha completa"
                          : "Media cancha"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setPreviewBoardId(isPreview ? null : board.id)
                        }
                        className="text-xs h-8 px-3"
                      >
                        {isPreview ? "Ocultar" : "Ver"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          if (pickerTargetBlockId) {
                            addItemsToBlock(pickerTargetBlockId, [
                              buildTacticalItem(board),
                            ]);
                          }
                          setPreviewBoardId(null);
                          setPickerTargetBlockId(null);
                        }}
                        className="text-xs h-8 px-3 font-bold uppercase"
                      >
                        + Agregar
                      </Button>
                    </div>
                  </div>
                  {isPreview && (
                    <div className="pt-2 border-t border-border">
                      <TacticalBoardCanvas
                        title={board.title}
                        sport={board.sport}
                        pitchType={board.pitchType}
                        steps={board.steps}
                        durationPerStepMs={board.durationPerStepMs}
                        editable={false}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </FormDrawer>
    </form>
  );
}
