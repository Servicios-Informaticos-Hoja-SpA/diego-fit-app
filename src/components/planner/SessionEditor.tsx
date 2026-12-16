"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardList,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { BrandMediaPlaceholder } from "@/components/media/YouTubeFacade";
import { TacticalBoardCanvas } from "@/components/tactical/TacticalBoardCanvas";
import { Button } from "@/components/ui/button";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
  SegmentedControl,
} from "@/components/ui/FormDrawer";
import { getYouTubeThumbnailUrl } from "@/lib/media/youtube";
import {
  CATEGORY_LABELS,
  EQUIPMENT_LABELS,
  MUSCLE_LABELS,
  type ExerciseDoc,
  type MuscleGroup,
} from "@/types/exercise";
import {
  BLOCK_FORMAT_LABELS,
  createEmptyPhases,
  PHASE_LABELS,
  type BlockFormat,
  type PrescribedSet,
  type ScheduledSessionDoc,
  type SessionBlock,
  type SessionItem,
  type SessionPhase,
  type SessionPhaseKey,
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
    phases: SessionPhase[];
  }) => Promise<void>;
  onCancel: () => void;
  /** "block" = standalone block template editor (single block, no session metadata) */
  mode?: "session" | "block";
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function hasItemsInPhase(phases: SessionPhase[], key: SessionPhaseKey): boolean {
  const ph = phases.find((p) => p.phase === key);
  return Boolean(ph && ph.blocks.some((b) => b.items.length > 0));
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
  const initialPhases: SessionPhase[] = isBlockMode
    ? [
        {
          phase: "main",
          blocks: initialSession?.phases?.find((p) => p.phase === "main")
            ?.blocks?.length
            ? initialSession.phases.find((p) => p.phase === "main")!.blocks.slice(0, 1)
            : [
                {
                  id: "blk_tpl_1",
                  name: "Bloque",
                  format: "standard",
                  items: [],
                },
              ],
        },
      ]
    : initialSession?.phases && initialSession.phases.length > 0
    ? initialSession.phases
    : createEmptyPhases();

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
  const [phases, setPhases] = useState<SessionPhase[]>(initialPhases);

  // On-demand phases: only "main" is open by default; "pre" and "post" expand if populated or clicked
  const [showPre, setShowPre] = useState(() =>
    hasItemsInPhase(initialPhases, "pre")
  );
  const [showPost, setShowPost] = useState(() =>
    hasItemsInPhase(initialPhases, "post")
  );

  // Per-item expandable "Más" panel & per-set override panel
  const [advancedItemId, setAdvancedItemId] = useState<string | null>(null);
  const [collapsedBlocks, setCollapsedBlocks] = useState<Record<string, boolean>>({});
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
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [runKind, setRunKind] = useState("Fondo / Rodaje");
  const [runDistanceKm, setRunDistanceKm] = useState("");
  const [runTargetPace, setRunTargetPace] = useState("");
  const [runTargetZone, setRunTargetZone] = useState("");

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
    setPhases((prev) =>
      prev.map((ph) => ({
        ...ph,
        blocks: ph.blocks.map((blk) =>
          blk.id === blockId
            ? { ...blk, items: [...blk.items, ...newItems] }
            : blk
        ),
      }))
    );
  }

  function openPicker(blockId: string, mode: "exercise" | "tactical") {
    setPickerTargetBlockId(blockId);
    setPickerMode(mode);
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

  function addBlockToPhase(phaseKey: SessionPhaseKey) {
    const newBlock: SessionBlock = {
      id: uid("blk"),
      name:
        phaseKey === "pre"
          ? "Entrada en calor"
          : phaseKey === "post"
          ? "Core / Vuelta a la calma"
          : "Bloque principal",
      format: "standard",
      items: [],
    };
    setPhases((prev) =>
      prev.map((ph) =>
        ph.phase === phaseKey ? { ...ph, blocks: [...ph.blocks, newBlock] } : ph
      )
    );
  }

  function updateBlock(
    phaseKey: SessionPhaseKey,
    blockId: string,
    patch: Partial<SessionBlock>
  ) {
    setPhases((prev) =>
      prev.map((ph) =>
        ph.phase === phaseKey
          ? {
              ...ph,
              blocks: ph.blocks.map((b) =>
                b.id === blockId ? { ...b, ...patch } : b
              ),
            }
          : ph
      )
    );
  }

  function deleteBlock(phaseKey: SessionPhaseKey, blockId: string) {
    setPhases((prev) =>
      prev.map((ph) =>
        ph.phase === phaseKey
          ? { ...ph, blocks: ph.blocks.filter((b) => b.id !== blockId) }
          : ph
      )
    );
  }

  function updateItem(
    phaseKey: SessionPhaseKey,
    blockId: string,
    itemId: string,
    updater: (item: SessionItem) => SessionItem
  ) {
    setPhases((prev) =>
      prev.map((ph) =>
        ph.phase === phaseKey
          ? {
              ...ph,
              blocks: ph.blocks.map((b) =>
                b.id === blockId
                  ? {
                      ...b,
                      items: b.items.map((it) =>
                        it.id === itemId ? updater(it) : it
                      ),
                    }
                  : b
              ),
            }
          : ph
      )
    );
  }

  function moveItem(
    phaseKey: SessionPhaseKey,
    blockId: string,
    idx: number,
    dir: -1 | 1
  ) {
    setPhases((prev) =>
      prev.map((ph) =>
        ph.phase === phaseKey
          ? {
              ...ph,
              blocks: ph.blocks.map((b) => {
                if (b.id !== blockId) return b;
                const nextIdx = idx + dir;
                if (nextIdx < 0 || nextIdx >= b.items.length) return b;
                const copy = [...b.items];
                const [moved] = copy.splice(idx, 1);
                copy.splice(nextIdx, 0, moved);
                return { ...b, items: copy };
              }),
            }
          : ph
      )
    );
  }

  function removeItem(phaseKey: SessionPhaseKey, blockId: string, itemId: string) {
    setPhases((prev) =>
      prev.map((ph) =>
        ph.phase === phaseKey
          ? {
              ...ph,
              blocks: ph.blocks.map((b) =>
                b.id === blockId
                  ? { ...b, items: b.items.filter((it) => it.id !== itemId) }
                  : b
              ),
            }
          : ph
      )
    );
  }

  function updateSetCount(
    phaseKey: SessionPhaseKey,
    blockId: string,
    itemId: string,
    nextCount: number
  ) {
    const safe = Math.max(1, Math.min(12, nextCount));
    updateItem(phaseKey, blockId, itemId, (item) => {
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
    phaseKey: SessionPhaseKey,
    blockId: string,
    itemId: string,
    field: keyof PrescribedSet,
    value: unknown
  ) {
    updateItem(phaseKey, blockId, itemId, (item) => ({
      ...item,
      sets: item.sets.map((s) => ({ ...s, [field]: value })),
    }));
  }

  function updateSingleSetField(
    phaseKey: SessionPhaseKey,
    blockId: string,
    itemId: string,
    setIndex: number,
    field: keyof PrescribedSet,
    value: unknown
  ) {
    updateItem(phaseKey, blockId, itemId, (item) => ({
      ...item,
      sets: item.sets.map((s, idx) =>
        idx === setIndex ? { ...s, [field]: value } : s
      ),
    }));
  }

  function applyRoutineTemplate(tpl: TemplateDoc) {
    const p = tpl.payload as Partial<ScheduledSessionDoc>;
    if (!p) return;
    if (p.type) setType(p.type);
    if (p.title) setTitle(p.title);
    if (p.estimatedMinutes) setEstimatedMinutes(String(p.estimatedMinutes));
    if (p.focusTags) setFocusTagsText(p.focusTags.join(", "));
    if (p.coachNotes) setCoachNotes(p.coachNotes);
    if (p.phases) {
      const cloned: SessionPhase[] = JSON.parse(JSON.stringify(p.phases));
      setPhases(cloned);
      if (hasItemsInPhase(cloned, "pre")) setShowPre(true);
      if (hasItemsInPhase(cloned, "post")) setShowPost(true);
    }
    setTemplateNotice(`Plantilla "${tpl.name}" cargada como copia independiente.`);
  }

  function applyBlockTemplate(phaseKey: SessionPhaseKey, tpl: TemplateDoc) {
    const blk = tpl.payload as SessionBlock;
    if (!blk) return;
    const cloned: SessionBlock = {
      ...JSON.parse(JSON.stringify(blk)),
      id: uid("blk"),
    };
    setPhases((prev) =>
      prev.map((ph) =>
        ph.phase === phaseKey ? { ...ph, blocks: [...ph.blocks, cloned] } : ph
      )
    );
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSave({
        type,
        title: title.trim(),
        estimatedMinutes: estimatedMinutes ? Number(estimatedMinutes) : null,
        focusTags: focusTagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        coachNotes: [
          type === "running"
            ? [
                `Tipo: ${runKind}`,
                runDistanceKm ? `Distancia: ${runDistanceKm} km` : "",
                runTargetPace ? `Ritmo objetivo: ${runTargetPace} /km` : "",
                runTargetZone ? `Zona/FC: ${runTargetZone}` : "",
              ].filter(Boolean).join(" · ")
            : "",
          coachNotes.trim(),
        ].filter(Boolean).join("\n"),
        phases: type === "rest" ? [] : phases,
      });
    } finally {
      setSaving(false);
    }
  }

  const visiblePhases = phases.filter(
    (ph) =>
      ph.phase === "main" ||
      (ph.phase === "pre" && showPre) ||
      (ph.phase === "post" && showPost)
  );

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      {isBlockMode ? (
        <div className="rounded-2xl border border-border bg-card p-5">
          <label className={FIELD_LABEL_CLASS}>Nombre de la plantilla de bloque *</label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Activación de cadera + core"
            className={FIELD_INPUT_CLASS}
          />
        </div>
      ) : (
      <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3.5">
          <SegmentedControl
            value={type}
            onChange={(t) => {
              setType(t);
              if (t === "rest" && !title) setTitle("Día de descanso");
            }}
            options={[
              { value: "training", label: "Entrenamiento" },
              { value: "running", label: "Corrida" },
              { value: "tactical", label: "Táctica" },
              { value: "rest", label: "Descanso" },
            ]}
            className="w-full sm:max-w-md"
          />

          {routineTemplates.length > 0 && type !== "rest" && (
            <select
              defaultValue=""
              onChange={(e) => {
                const found = routineTemplates.find(
                  (r) => r.id === e.target.value
                );
                if (found) applyRoutineTemplate(found);
                e.target.value = "";
              }}
              className="rounded-xl border border-input bg-secondary/60 px-3 py-2 text-xs font-medium"
            >
              <option value="">Cargar plantilla de rutina...</option>
              {routineTemplates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {templateNotice && (
          <div className="text-xs text-brand-accent border-l-2 border-brand-accent pl-3 py-0.5">
            {templateNotice}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
          <div className="sm:col-span-6">
            <label className={FIELD_LABEL_CLASS}>Título de la sesión *</label>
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
        <div className="rounded-2xl border border-brand-accent/30 bg-card p-5 space-y-3">
          <div className="text-xs font-bold uppercase tracking-widest text-brand-accent">
            Parámetros de corrida
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className={FIELD_LABEL_CLASS}>Tipo de sesión</label>
              <select
                value={runKind}
                onChange={(e) => setRunKind(e.target.value)}
                className={FIELD_INPUT_CLASS}
              >
                <option value="Fondo / Rodaje">Fondo / Rodaje</option>
                <option value="Intervalos / Pasadas">Intervalos / Pasadas</option>
                <option value="Tempo / Umbral">Tempo / Umbral</option>
                <option value="Regenerativo">Regenerativo</option>
                <option value="Trail / Desnivel">Trail / Desnivel</option>
              </select>
            </div>
            <div>
              <label className={FIELD_LABEL_CLASS}>Distancia objetivo (km)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={runDistanceKm}
                onChange={(e) => setRunDistanceKm(e.target.value)}
                placeholder="Ej. 8.5"
                className={`${FIELD_INPUT_CLASS} tabular-metrics`}
              />
            </div>
            <div>
              <label className={FIELD_LABEL_CLASS}>Ritmo objetivo (min/km)</label>
              <input
                value={runTargetPace}
                onChange={(e) => setRunTargetPace(e.target.value)}
                placeholder="Ej. 5:15"
                className={`${FIELD_INPUT_CLASS} tabular-metrics`}
              />
            </div>
            <div>
              <label className={FIELD_LABEL_CLASS}>Zona / FC objetivo</label>
              <input
                value={runTargetZone}
                onChange={(e) => setRunTargetZone(e.target.value)}
                placeholder="Ej. Z2 · 140-152 bpm"
                className={FIELD_INPUT_CLASS}
              />
            </div>
          </div>
        </div>
      )}

      {/* Full-Width Clean Builder */}
      {type !== "rest" && (
        <div className="space-y-5">
          {/* Quick On-Demand Phase Toggles */}
          {!isBlockMode && (!showPre || !showPost) && (
            <div className="flex flex-wrap items-center gap-2">
              {!showPre && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowPre(true)}
                  className="rounded-full text-xs h-8 gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar calentamiento (Pre)
                </Button>
              )}
              {!showPost && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowPost(true)}
                  className="rounded-full text-xs h-8 gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar post-entreno (Post)
                </Button>
              )}
            </div>
          )}

          {visiblePhases.map((phaseObj) => (
            <div key={phaseObj.phase} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-brand-accent">
                  {isBlockMode ? "Contenido del bloque" : PHASE_LABELS[phaseObj.phase]}
                </span>
                {!isBlockMode && (
                <div className="flex flex-wrap items-center gap-2">
                  {blockTemplates.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const tpl = blockTemplates.find(
                          (b) => b.id === e.target.value
                        );
                        if (tpl) applyBlockTemplate(phaseObj.phase, tpl);
                        e.target.value = "";
                      }}
                      className="rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs"
                    >
                      <option value="">+ Cargar bloque plantilla...</option>
                      {blockTemplates.map((bt) => (
                        <option key={bt.id} value={bt.id}>
                          {bt.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addBlockToPhase(phaseObj.phase)}
                    className="text-xs h-8 gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Sub-bloque
                  </Button>
                </div>
                )}
              </div>

              {phaseObj.blocks.map((block) => {
                const isCollapsed = Boolean(collapsedBlocks[block.id]);
                return (
                <div
                  key={block.id}
                  className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4"
                >
                  {/* Block Header */}
                  <div className={`flex flex-wrap items-end gap-2.5 ${isCollapsed ? "" : "border-b border-border pb-3"}`}>
                    <div className="flex-1 min-w-[160px]">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                        Nombre del bloque
                      </label>
                      <input
                        value={block.name}
                        onChange={(e) =>
                          updateBlock(phaseObj.phase, block.id, {
                            name: e.target.value,
                          })
                        }
                        className="w-full rounded-xl border border-input bg-secondary/40 px-3 py-2 text-xs font-bold uppercase tracking-wider"
                      />
                    </div>

                    <div className="min-w-[165px]">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                        Formato
                      </label>
                      <select
                        value={block.format}
                        onChange={(e) =>
                          updateBlock(phaseObj.phase, block.id, {
                            format: e.target.value as BlockFormat,
                          })
                        }
                        className="w-full rounded-xl border border-input bg-secondary px-2.5 py-2 text-xs"
                      >
                        {Object.entries(BLOCK_FORMAT_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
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
                            updateBlock(phaseObj.phase, block.id, {
                              rounds: e.target.value
                                ? Number(e.target.value)
                                : null,
                            })
                          }
                          className="w-full rounded-xl border border-input bg-secondary px-2.5 py-2 text-xs tabular-metrics"
                        />
                      </div>
                    )}

                    {(block.format === "amrap" || block.format === "emom") && (
                      <div className="w-24">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                          Tiempo (s)
                        </label>
                        <input
                          type="number"
                          min={10}
                          value={block.timeCapSec ?? ""}
                          onChange={(e) =>
                            updateBlock(phaseObj.phase, block.id, {
                              timeCapSec: e.target.value
                                ? Number(e.target.value)
                                : null,
                            })
                          }
                          className="w-full rounded-xl border border-input bg-secondary px-2.5 py-2 text-xs tabular-metrics"
                        />
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 ml-auto">
                      {onSaveBlockTemplate && block.items.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            await onSaveBlockTemplate(block.name, block);
                            setTemplateNotice(
                              `Bloque "${block.name}" guardado como plantilla reutilizable.`
                            );
                          }}
                          className="text-xs h-8 whitespace-nowrap"
                        >
                          Guardar bloque
                        </Button>
                      )}
                      {phaseObj.blocks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteBlock(phaseObj.phase, block.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-destructive"
                          title="Eliminar sub-bloque"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Block Items (Clean 1-line compact cards) */}
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="tabular-metrics">
                      {block.items.length} ejercicio(s)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedBlocks((prev) => ({
                          ...prev,
                          [block.id]: !isCollapsed,
                        }))
                      }
                      className="font-semibold text-brand-accent hover:underline"
                    >
                      {isCollapsed ? "Expandir ejercicios" : "Minimizar ejercicios"}
                    </button>
                  </div>

                  {!isCollapsed && (
                  <>
                  {block.items.length > 0 && (
                    <div className="divide-y divide-border">
                      {block.items.map((item, idx) => {
                        const firstSet = item.sets[0] ?? { setNumber: 1 };
                        const isTactical = item.itemType === "tactical_board";
                        const isAdvancedOpen = advancedItemId === item.id;
                        const isExpandedSets = expandedSetsItemId === item.id;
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
                                    moveItem(phaseObj.phase, block.id, idx, -1)
                                  }
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
                                  title="Subir"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    moveItem(phaseObj.phase, block.id, idx, 1)
                                  }
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
                                  title="Bajar"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    removeItem(phaseObj.phase, block.id, item.id)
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
                                        phaseObj.phase,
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
                                        phaseObj.phase,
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
                                          phaseObj.phase,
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
                                            phaseObj.phase,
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
                                            phaseObj.phase,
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
                                          phaseObj.phase,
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
                                          phaseObj.phase,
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

                                {/* Advanced panel (hidden until coach clicks "Más") */}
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
                                          value={firstSet.targetTimeSec ?? ""}
                                          onChange={(e) =>
                                            updateAllSetsField(
                                              phaseObj.phase,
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
                                              phaseObj.phase,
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
                                              phaseObj.phase,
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
                                            phaseObj.phase,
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
                                                  phaseObj.phase,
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
                                                  phaseObj.phase,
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
                                                  phaseObj.phase,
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
                                                  phaseObj.phase,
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
                  </>
                  )}
                </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Sticky Footer Actions */}
      <div className="sticky bottom-20 lg:bottom-4 z-30 rounded-2xl border border-border bg-card/95 backdrop-blur-md p-3.5 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          {!isBlockMode && onSaveRoutineTemplate && type !== "rest" && title.trim() && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto text-xs rounded-full"
              onClick={async () => {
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
                  phases,
                });
                setTemplateNotice(
                  `Rutina "${title.trim()}" guardada como plantilla reutilizable.`
                );
              }}
            >
              Guardar como plantilla
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            className="w-full sm:w-auto rounded-full text-xs h-10 px-5"
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto rounded-full font-bold uppercase tracking-wider text-xs h-10 px-6 whitespace-nowrap"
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
            ? "Seleccioná uno o varios ejercicios y agregalos juntos al bloque."
            : "Elegí una jugada táctica para insertarla en el bloque."
        }
        footer={
          pickerMode === "exercise" ? (
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground text-center sm:text-left">
                {selectedExIds.length === 0
                  ? "Tocá los ejercicios que quieras sumar"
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
                {Object.entries(MUSCLE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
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
            Todavía no tenés pizarras tácticas creadas. Crealas desde la sección{" "}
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
