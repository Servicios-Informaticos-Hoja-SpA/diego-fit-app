"use client";

import { useState } from "react";
import {
  DndContext,
  useDraggable,
  useDroppable,
  type DragEndEvent,
} from "@dnd-kit/core";
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ExerciseDoc } from "@/types/exercise";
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
  onSave: (draft: {
    type: SessionType;
    title: string;
    estimatedMinutes: number | null;
    focusTags: string[];
    coachNotes: string;
    phases: SessionPhase[];
  }) => Promise<void>;
  onSaveBlockTemplate?: (name: string, block: SessionBlock) => Promise<void>;
  onSaveRoutineTemplate?: (
    name: string,
    routine: {
      type: SessionType;
      title: string;
      estimatedMinutes: number | null;
      focusTags: string[];
      coachNotes: string;
      phases: SessionPhase[];
    }
  ) => Promise<void>;
  onCancel: () => void;
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function DraggableLibraryExercise({
  exercise,
  onQuickAdd,
}: {
  exercise: ExerciseDoc;
  onQuickAdd: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `lib_ex_${exercise.id}`,
      data: { kind: "exercise", exercise },
    });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/40 px-2.5 py-2 text-xs ${
        isDragging ? "opacity-50 z-50 shadow-lg" : ""
      }`}
    >
      <div
        {...listeners}
        {...attributes}
        className="flex items-center gap-2 min-w-0 flex-1 cursor-grab active:cursor-grabbing"
      >
        <GripVertical className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        <span className="truncate font-medium">{exercise.name}</span>
      </div>
      <button
        type="button"
        onClick={onQuickAdd}
        title="Agregar al bloque seleccionado"
        className="shrink-0 text-brand-accent hover:underline font-semibold px-1"
      >
        +
      </button>
    </div>
  );
}

function DraggableLibraryBoard({
  board,
  onQuickAdd,
}: {
  board: TacticalBoardDoc;
  onQuickAdd: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `lib_board_${board.id}`,
      data: { kind: "tactical_board", board },
    });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/40 px-2.5 py-2 text-xs ${
        isDragging ? "opacity-50 z-50 shadow-lg" : ""
      }`}
    >
      <div
        {...listeners}
        {...attributes}
        className="flex items-center gap-2 min-w-0 flex-1 cursor-grab active:cursor-grabbing"
      >
        <GripVertical className="h-3.5 w-3.5 text-brand-complementary shrink-0" />
        <span className="truncate font-medium">{board.title}</span>
      </div>
      <button
        type="button"
        onClick={onQuickAdd}
        title="Agregar pizarra al bloque seleccionado"
        className="shrink-0 text-brand-complementary hover:underline font-semibold px-1"
      >
        +
      </button>
    </div>
  );
}

function DroppableBlockContainer({
  blockId,
  selected,
  onSelect,
  children,
}: {
  blockId: string;
  selected: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `drop_blk_${blockId}` });
  return (
    <div
      ref={setNodeRef}
      onClick={onSelect}
      className="rounded-xl border p-4 space-y-3 transition-colors"
      style={{
        borderColor: isOver
          ? "var(--brand-accent)"
          : selected
          ? "var(--brand-accent-border)"
          : "var(--border)",
        backgroundColor: isOver ? "var(--brand-accent-soft)" : "var(--card)",
      }}
    >
      {children}
    </div>
  );
}

export function SessionEditor({
  initialSession,
  exercises,
  tacticalBoards,
  blockTemplates,
  routineTemplates,
  lastLoadsByExercise = {},
  submitLabel = "Guardar sesión",
  onSave,
  onSaveBlockTemplate,
  onSaveRoutineTemplate,
  onCancel,
}: SessionEditorProps) {
  const [type, setType] = useState<SessionType>(
    initialSession?.type ?? "training"
  );
  const [title, setTitle] = useState(
    initialSession?.title ??
      (initialSession?.type === "rest" ? "Día de descanso" : "")
  );
  const [estimatedMinutes, setEstimatedMinutes] = useState(
    initialSession?.estimatedMinutes ? String(initialSession.estimatedMinutes) : "50"
  );
  const [focusTagsText, setFocusTagsText] = useState(
    (initialSession?.focusTags ?? []).join(", ")
  );
  const [coachNotes, setCoachNotes] = useState(initialSession?.coachNotes ?? "");
  const [phases, setPhases] = useState<SessionPhase[]>(
    initialSession?.phases && initialSession.phases.length > 0
      ? initialSession.phases
      : createEmptyPhases()
  );

  const [activeBlockId, setActiveBlockId] = useState<string>(
    phases[1]?.blocks[0]?.id ?? phases[0]?.blocks[0]?.id ?? ""
  );
  const [expandedSetsItemId, setExpandedSetsItemId] = useState<string | null>(
    null
  );
  const [libSearch, setLibSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);

  const filteredExercises = exercises
    .filter((ex) => {
      if (!libSearch.trim()) return true;
      const q = libSearch.trim().toLowerCase();
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.aliases.some((a) => a.toLowerCase().includes(q))
      );
    })
    .slice(0, 30);

  function addItemToBlock(blockId: string, item: SessionItem) {
    setPhases((prev) =>
      prev.map((ph) => ({
        ...ph,
        blocks: ph.blocks.map((blk) =>
          blk.id === blockId ? { ...blk, items: [...blk.items, item] } : blk
        ),
      }))
    );
  }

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
          targetTimeSec: 300,
          restSec: 0,
        },
      ],
    };
  }

  function handleDragEnd(event: DragEndEvent) {
    const overId = event.over?.id;
    const data = event.active.data.current as
      | { kind: "exercise"; exercise: ExerciseDoc }
      | { kind: "tactical_board"; board: TacticalBoardDoc }
      | undefined;

    if (!overId || !data) return;
    const overStr = String(overId);
    if (!overStr.startsWith("drop_blk_")) return;
    const targetBlockId = overStr.replace("drop_blk_", "");

    if (data.kind === "exercise") {
      addItemToBlock(targetBlockId, buildExerciseItem(data.exercise));
      setActiveBlockId(targetBlockId);
    } else if (data.kind === "tactical_board") {
      addItemToBlock(targetBlockId, buildTacticalItem(data.board));
      setActiveBlockId(targetBlockId);
    }
  }

  function addBlock(phaseKey: SessionPhaseKey) {
    const newBlk: SessionBlock = {
      id: uid("blk"),
      name: "Nuevo sub-bloque",
      format: "standard",
      items: [],
    };
    setPhases((prev) =>
      prev.map((ph) =>
        ph.phase === phaseKey ? { ...ph, blocks: [...ph.blocks, newBlk] } : ph
      )
    );
    setActiveBlockId(newBlk.id);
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

  function moveItem(
    phaseKey: SessionPhaseKey,
    blockId: string,
    itemIndex: number,
    delta: -1 | 1
  ) {
    setPhases((prev) =>
      prev.map((ph) => {
        if (ph.phase !== phaseKey) return ph;
        return {
          ...ph,
          blocks: ph.blocks.map((blk) => {
            if (blk.id !== blockId) return blk;
            const targetIdx = itemIndex + delta;
            if (targetIdx < 0 || targetIdx >= blk.items.length) return blk;
            const copy = [...blk.items];
            const [moved] = copy.splice(itemIndex, 1);
            copy.splice(targetIdx, 0, moved);
            return { ...blk, items: copy };
          }),
        };
      })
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
    if (p.phases) setPhases(JSON.parse(JSON.stringify(p.phases)));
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
    setActiveBlockId(cloned.id);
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
        coachNotes: coachNotes.trim(),
        phases: type === "rest" ? [] : phases,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <DndContext onDragEnd={handleDragEnd}>
      <form onSubmit={handleFormSubmit} className="space-y-5">
        {/* Session Header Metadata */}
        <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div className="flex items-center gap-2">
              {(["training", "tactical", "rest"] as SessionType[]).map((t) => (
                <Button
                  key={t}
                  type="button"
                  size="sm"
                  variant={type === t ? "default" : "outline"}
                  onClick={() => {
                    setType(t);
                    if (t === "rest" && !title) setTitle("Día de descanso");
                  }}
                  className="text-xs"
                >
                  {t === "training"
                    ? "Entrenamiento"
                    : t === "tactical"
                    ? "Sesión táctica"
                    : "Día de descanso"}
                </Button>
              ))}
            </div>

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
                className="rounded-lg border border-input bg-secondary px-2.5 py-1.5 text-xs"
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
            <div className="text-xs text-brand-accent">{templateNotice}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6 space-y-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Título de la sesión *
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Tren inferior + Potencia"
                className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
            </div>

            {type !== "rest" && (
              <>
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Duración (min)
                  </label>
                  <input
                    type="number"
                    min={5}
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(e.target.value)}
                    className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm tabular-metrics"
                  />
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Foco / categorías (separadas por coma)
                  </label>
                  <input
                    value={focusTagsText}
                    onChange={(e) => setFocusTagsText(e.target.value)}
                    placeholder="Fuerza, Pesos libres, Fútbol"
                    className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {type === "rest"
                ? "Indicaciones de recuperación / descanso para el alumno"
                : "Notas generales de la sesión para el alumno"}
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
              className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Builder Split: Phases (Left) + Draggable Library & Tactical Boards (Right) */}
        {type !== "rest" && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-8 space-y-5">
              {phases.map((phaseObj) => (
                <div key={phaseObj.phase} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-widest text-brand-accent">
                      {PHASE_LABELS[phaseObj.phase]}
                    </span>
                    <div className="flex items-center gap-2">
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
                          className="rounded-lg border border-input bg-secondary px-2 py-1 text-xs"
                        >
                          <option value="">+ Desde plantilla...</option>
                          {blockTemplates.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => addBlock(phaseObj.phase)}
                        className="text-xs h-7"
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" /> Sub-bloque
                      </Button>
                    </div>
                  </div>

                  {phaseObj.blocks.map((block) => (
                    <DroppableBlockContainer
                      key={block.id}
                      blockId={block.id}
                      selected={activeBlockId === block.id}
                      onSelect={() => setActiveBlockId(block.id)}
                    >
                      <div className="flex flex-wrap items-end gap-2 border-b border-border pb-3">
                        <div className="flex-1 min-w-[140px] space-y-1">
                          <label className="text-xs uppercase tracking-wider text-muted-foreground">
                            Nombre del bloque
                          </label>
                          <input
                            value={block.name}
                            onChange={(e) =>
                              updateBlock(phaseObj.phase, block.id, {
                                name: e.target.value,
                              })
                            }
                            className="w-full rounded-lg border border-input bg-secondary/50 px-2.5 py-1.5 text-xs font-bold uppercase"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs uppercase tracking-wider text-muted-foreground">
                            Formato
                          </label>
                          <select
                            value={block.format}
                            onChange={(e) =>
                              updateBlock(phaseObj.phase, block.id, {
                                format: e.target.value as BlockFormat,
                              })
                            }
                            className="block rounded-lg border border-input bg-secondary px-2 py-1.5 text-xs"
                          >
                            {Object.entries(BLOCK_FORMAT_LABELS).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                        </div>

                        {(block.format === "circuit" ||
                          block.format === "tabata" ||
                          block.format === "emom") && (
                          <div className="space-y-1">
                            <label className="text-xs uppercase tracking-wider text-muted-foreground">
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
                              className="block w-20 rounded-lg border border-input bg-secondary px-2 py-1.5 text-xs tabular-metrics"
                            />
                          </div>
                        )}

                        {(block.format === "amrap" ||
                          block.format === "emom" ||
                          block.format === "tabata") && (
                          <div className="space-y-1">
                            <label className="text-xs uppercase tracking-wider text-muted-foreground">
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
                              className="block w-20 rounded-lg border border-input bg-secondary px-2 py-1.5 text-xs tabular-metrics"
                            />
                          </div>
                        )}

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
                            className="text-xs h-8"
                          >
                            Guardar bloque
                          </Button>
                        )}

                        <button
                          type="button"
                          onClick={() => deleteBlock(phaseObj.phase, block.id)}
                          className="text-muted-foreground hover:text-destructive p-1.5"
                          title="Eliminar sub-bloque"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Items in block */}
                      {block.items.length === 0 ? (
                        <div className="py-5 text-center text-xs text-muted-foreground border border-dashed border-border rounded-lg">
                          Arrastrá ejercicios o pizarras tácticas desde el panel
                          derecho (o pulsá +) para agregarlos a este bloque.
                        </div>
                      ) : (
                        <div className="divide-y divide-border">
                          {block.items.map((item, idx) => {
                            const firstSet = item.sets[0] ?? { setNumber: 1 };
                            const isExpanded = expandedSetsItemId === item.id;
                            const isTactical = item.itemType === "tactical_board";
                            const lastLoad = item.exerciseId
                              ? lastLoadsByExercise[item.exerciseId]
                              : undefined;

                            return (
                              <div key={item.id} className="py-3 space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="flex items-center gap-2 text-sm font-semibold">
                                      <span>
                                        {idx + 1}. {item.exerciseNameSnapshot}
                                      </span>
                                      {isTactical && (
                                        <span className="text-xs uppercase tracking-wider text-brand-complementary font-bold">
                                          · Jugada táctica
                                        </span>
                                      )}
                                    </div>
                                    {lastLoad && (
                                      <div className="text-xs text-brand-accent tabular-metrics mt-0.5">
                                        Última carga real: {lastLoad}
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        moveItem(phaseObj.phase, block.id, idx, -1)
                                      }
                                      className="p-1 text-muted-foreground hover:text-foreground"
                                      title="Subir"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        moveItem(phaseObj.phase, block.id, idx, 1)
                                      }
                                      className="p-1 text-muted-foreground hover:text-foreground"
                                      title="Bajar"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        removeItem(
                                          phaseObj.phase,
                                          block.id,
                                          item.id
                                        )
                                      }
                                      className="p-1 text-muted-foreground hover:text-destructive"
                                      title="Quitar"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {/* TACTICAL ITEM: only relevant fields (Duration + Tactical Notes) */}
                                {isTactical ? (
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                                    <div className="sm:col-span-3 space-y-1">
                                      <label className="text-xs uppercase tracking-wider text-muted-foreground">
                                        Duración (seg)
                                      </label>
                                      <input
                                        type="number"
                                        min={10}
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
                                        placeholder="300"
                                        className="w-full rounded-lg border border-input bg-secondary/50 px-2.5 py-1.5 text-xs tabular-metrics"
                                      />
                                    </div>
                                    <div className="sm:col-span-9 space-y-1">
                                      <label className="text-xs uppercase tracking-wider text-muted-foreground">
                                        Indicación táctica para esta jugada
                                      </label>
                                      <input
                                        value={item.notes ?? ""}
                                        onChange={(e) =>
                                          updateItem(
                                            phaseObj.phase,
                                            block.id,
                                            item.id,
                                            (it) => ({
                                              ...it,
                                              notes: e.target.value,
                                            })
                                          )
                                        }
                                        placeholder="Ej. Repetir secuencia a ritmo de partido y revisar animación antes de ejecutar."
                                        className="w-full rounded-lg border border-input bg-secondary/50 px-2.5 py-1.5 text-xs"
                                      />
                                    </div>
                                  </div>
                                ) : (
                                  /* STANDARD EXERCISE: labeled inputs + optional per-set overrides */
                                  <>
                                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                                      <div className="space-y-1">
                                        <label className="text-xs uppercase tracking-wider text-muted-foreground">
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
                                              Number(e.target.value)
                                            )
                                          }
                                          className="w-full rounded-lg border border-input bg-secondary/50 px-2 py-1.5 text-xs tabular-metrics"
                                        />
                                      </div>

                                      <div className="space-y-1">
                                        <label className="text-xs uppercase tracking-wider text-muted-foreground">
                                          Reps / Rango
                                        </label>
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
                                          className="w-full rounded-lg border border-input bg-secondary/50 px-2 py-1.5 text-xs tabular-metrics"
                                        />
                                      </div>

                                      <div className="space-y-1">
                                        <label className="text-xs uppercase tracking-wider text-muted-foreground">
                                          Peso (kg)
                                        </label>
                                        <input
                                          type="number"
                                          step="0.5"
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
                                          placeholder="—"
                                          className="w-full rounded-lg border border-input bg-secondary/50 px-2 py-1.5 text-xs tabular-metrics"
                                        />
                                      </div>

                                      <div className="space-y-1">
                                        <label className="text-xs uppercase tracking-wider text-muted-foreground">
                                          Tiempo (s)
                                        </label>
                                        <input
                                          type="number"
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
                                          placeholder="—"
                                          className="w-full rounded-lg border border-input bg-secondary/50 px-2 py-1.5 text-xs tabular-metrics"
                                        />
                                      </div>

                                      <div className="space-y-1">
                                        <label className="text-xs uppercase tracking-wider text-muted-foreground">
                                          Descanso (s)
                                        </label>
                                        <input
                                          type="number"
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
                                          className="w-full rounded-lg border border-input bg-secondary/50 px-2 py-1.5 text-xs tabular-metrics"
                                        />
                                      </div>

                                      <div className="space-y-1">
                                        <label className="text-xs uppercase tracking-wider text-muted-foreground">
                                          Tempo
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
                                          placeholder="3-1-1"
                                          className="w-full rounded-lg border border-input bg-secondary/50 px-2 py-1.5 text-xs tabular-metrics"
                                        />
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                      <input
                                        value={item.notes ?? ""}
                                        onChange={(e) =>
                                          updateItem(
                                            phaseObj.phase,
                                            block.id,
                                            item.id,
                                            (it) => ({
                                              ...it,
                                              notes: e.target.value,
                                            })
                                          )
                                        }
                                        placeholder="Nota técnica / distancia / RPE para este ejercicio..."
                                        className="flex-1 rounded-lg border border-input bg-secondary/30 px-2.5 py-1.5 text-xs"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedSetsItemId(
                                            isExpanded ? null : item.id
                                          )
                                        }
                                        className="text-xs text-muted-foreground hover:text-foreground underline"
                                      >
                                        {isExpanded
                                          ? "Ocultar series"
                                          : "Personalizar por serie"}
                                      </button>
                                    </div>

                                    {isExpanded && (
                                      <div className="space-y-1.5 pt-2 pl-3 border-l-2 border-border">
                                        <div className="grid grid-cols-6 gap-1.5 text-xs uppercase tracking-wider text-muted-foreground">
                                          <span>Serie</span>
                                          <span>Reps</span>
                                          <span>Peso (kg)</span>
                                          <span>Dist. (m)</span>
                                          <span>RPE</span>
                                          <span>RIR</span>
                                        </div>
                                        {item.sets.map((s, sIdx) => (
                                          <div
                                            key={s.setNumber}
                                            className="grid grid-cols-6 gap-1.5 items-center text-xs"
                                          >
                                            <span className="font-semibold tabular-metrics text-muted-foreground">
                                              S{s.setNumber}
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
                                              className="rounded border border-input bg-secondary px-1.5 py-1 tabular-metrics"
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
                                              className="rounded border border-input bg-secondary px-1.5 py-1 tabular-metrics"
                                            />
                                            <input
                                              type="number"
                                              value={s.targetDistanceM ?? ""}
                                              onChange={(e) =>
                                                updateSingleSetField(
                                                  phaseObj.phase,
                                                  block.id,
                                                  item.id,
                                                  sIdx,
                                                  "targetDistanceM",
                                                  e.target.value
                                                    ? Number(e.target.value)
                                                    : null
                                                )
                                              }
                                              placeholder="m"
                                              className="rounded border border-input bg-secondary px-1.5 py-1 tabular-metrics"
                                            />
                                            <input
                                              type="number"
                                              min={1}
                                              max={10}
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
                                              placeholder="1-10"
                                              className="rounded border border-input bg-secondary px-1.5 py-1 tabular-metrics"
                                            />
                                            <input
                                              type="number"
                                              min={0}
                                              max={5}
                                              value={s.targetRir ?? ""}
                                              onChange={(e) =>
                                                updateSingleSetField(
                                                  phaseObj.phase,
                                                  block.id,
                                                  item.id,
                                                  sIdx,
                                                  "targetRir",
                                                  e.target.value
                                                    ? Number(e.target.value)
                                                    : null
                                                )
                                              }
                                              placeholder="0-5"
                                              className="rounded border border-input bg-secondary px-1.5 py-1 tabular-metrics"
                                            />
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </DroppableBlockContainer>
                  ))}
                </div>
              ))}
            </div>

            {/* Right Sidebar: Draggable Exercises + Draggable Tactical Boards */}
            <div className="xl:col-span-4 space-y-4">
              <div className="rounded-2xl border border-border bg-card p-4 space-y-3 sticky top-4">
                <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Ejercicios (arrastrar o pulsar +)
                </div>
                <input
                  type="search"
                  value={libSearch}
                  onChange={(e) => setLibSearch(e.target.value)}
                  placeholder="Filtrar ejercicios..."
                  className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-1.5 text-xs"
                />
                <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                  {filteredExercises.map((ex) => (
                    <DraggableLibraryExercise
                      key={ex.id}
                      exercise={ex}
                      onQuickAdd={() => {
                        if (activeBlockId) {
                          addItemToBlock(activeBlockId, buildExerciseItem(ex));
                        }
                      }}
                    />
                  ))}
                </div>

                {tacticalBoards.length > 0 && (
                  <div className="pt-3 border-t border-border space-y-2">
                    <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                      Pizarras tácticas (arrastrar o +)
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1.5">
                      {tacticalBoards.map((board) => (
                        <DraggableLibraryBoard
                          key={board.id}
                          board={board}
                          onQuickAdd={() => {
                            if (activeBlockId) {
                              addItemToBlock(
                                activeBlockId,
                                buildTacticalItem(board)
                              );
                            }
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
          <div>
            {onSaveRoutineTemplate && type !== "rest" && title.trim() && (
              <Button
                type="button"
                variant="outline"
                size="sm"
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
                Guardar rutina como plantilla
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              className="rounded-full"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="rounded-full font-bold uppercase tracking-wider px-6"
            >
              {saving ? "Guardando..." : submitLabel}
            </Button>
          </div>
        </div>
      </form>
    </DndContext>
  );
}
