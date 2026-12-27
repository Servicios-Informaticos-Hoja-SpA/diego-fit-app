"use client";

import { useEffect, useState } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/ToastProvider";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  BENCHMARK_UNIT_LABELS,
  ROM_UNIT_LABELS,
  type BenchmarkUnit,
  type RomUnit,
} from "@/types/assessment";
import {
  buildDefaultCoachParameters,
  mergeWithDefaultCoachParameters,
  slugifyParamKey,
  type BenchmarkPresetItem,
  type CoachParametersDoc,
  type MappedParamItem,
  type RomPresetItem,
} from "@/types/coachParameters";
import { METRIC_LABELS, type ExerciseMetricType } from "@/types/exercise";
import { BLOCK_FORMAT_LABELS, type BlockFormat } from "@/types/routine";

type SectionKey =
  | "muscles"
  | "equipment"
  | "categories"
  | "blockFormats"
  | "metricTypes"
  | "running"
  | "assessments";

const SECTION_TABS: Array<{ key: SectionKey; label: string }> = [
  { key: "muscles", label: "Músculos" },
  { key: "equipment", label: "Equipamiento" },
  { key: "categories", label: "Categorías" },
  { key: "blockFormats", label: "Formatos de bloque" },
  { key: "metricTypes", label: "Tipos de carga" },
  { key: "running", label: "Corrida" },
  { key: "assessments", label: "Evaluaciones" },
];

type SimpleListField =
  | "muscles"
  | "equipment"
  | "categories"
  | "runningKindsContinuous"
  | "runningKindsBlocks"
  | "benchmarkCategories";

const PAGE_SIZE = 6;

function PaginationBar({
  page,
  totalPages,
  totalItems,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (next: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
      <span className="tabular-metrics">
        Página <strong className="text-foreground">{page}</strong> de{" "}
        <strong className="text-foreground">{totalPages}</strong> · {totalItems}{" "}
        ítems
      </span>
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="h-8 rounded-lg px-2.5 text-xs gap-1"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Anterior</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="h-8 rounded-lg px-2.5 text-xs gap-1"
        >
          <span className="hidden sm:inline">Siguiente</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

export function CoachParametersCard() {
  const { profile } = useAuth();
  const toast = useToast();
  const coachId = profile?.uid ?? "";

  const [section, setSection] = useState<SectionKey>("muscles");
  const [draft, setDraft] = useState<CoachParametersDoc>(() =>
    buildDefaultCoachParameters(coachId)
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Search, hidden filter & pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [showHiddenOnly, setShowHiddenOnly] = useState(false);
  const [pageByKey, setPageByKey] = useState<Record<string, number>>({});

  // Running sub-tab & Assessment sub-tab (keeps mobile super compact!)
  const [runningSubTab, setRunningSubTab] = useState<"continuous" | "blocks">(
    "continuous"
  );
  const [assessmentSubTab, setAssessmentSubTab] = useState<
    "categories" | "rom" | "benchmarks"
  >("categories");

  // Add-item form states
  const [newLabel, setNewLabel] = useState("");
  const [newBaseBlock, setNewBaseBlock] = useState<BlockFormat>("standard");
  const [newBaseMetric, setNewBaseMetric] =
    useState<ExerciseMetricType>("weight_reps");

  // ROM preset add form
  const [newRomName, setNewRomName] = useState("");
  const [newRomUnit, setNewRomUnit] = useState<RomUnit>("cm");
  const [newRomBilateral, setNewRomBilateral] = useState(true);
  const [newRomHint, setNewRomHint] = useState("");

  // Benchmark preset add form
  const [newBmName, setNewBmName] = useState("");
  const [newBmCategory, setNewBmCategory] = useState("fuerza");
  const [newBmUnit, setNewBmUnit] = useState<BenchmarkUnit>("kg");

  function getPage(listKey: string): number {
    return pageByKey[listKey] ?? 1;
  }

  function setPage(listKey: string, next: number) {
    setPageByKey((prev) => ({ ...prev, [listKey]: Math.max(1, next) }));
  }

  function switchSection(next: SectionKey) {
    setSection(next);
    setSearchQuery("");
    setShowHiddenOnly(false);
    setNewLabel("");
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!coachId) {
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        const snap = await getDoc(
          doc(getFirebaseDb(), "coachParameters", coachId)
        );
        if (!cancelled) {
          if (snap.exists()) {
            setDraft(
              mergeWithDefaultCoachParameters(
                snap.data() as Partial<CoachParametersDoc>,
                coachId
              )
            );
          } else {
            setDraft(buildDefaultCoachParameters(coachId));
          }
        }
      } catch {
        if (!cancelled) {
          setDraft(buildDefaultCoachParameters(coachId));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [coachId]);

  function updateDraft(
    updater: (prev: CoachParametersDoc) => CoachParametersDoc
  ) {
    setDraft((prev) => updater(prev));
    setDirty(true);
  }

  async function handleSave() {
    if (!coachId) return;
    setSaving(true);
    try {
      const payload: CoachParametersDoc = {
        ...draft,
        coachId,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(getFirebaseDb(), "coachParameters", coachId), payload);
      setDraft(payload);
      setDirty(false);
      toast.success(
        "Parámetros guardados.",
        "Los desplegables se actualizarán con tu configuración."
      );
    } catch {
      toast.error(
        "No se pudieron guardar los parámetros.",
        "Verifica las reglas de Firestore o tu conexión."
      );
    } finally {
      setSaving(false);
    }
  }

  function handleAddSimple(field: SimpleListField, useRawLabelAsKey = false) {
    const label = newLabel.trim();
    if (!label) return;
    const baseKey = useRawLabelAsKey ? label : slugifyParamKey(label);
    if (!baseKey) return;

    const existing = draft[field];
    let key = baseKey;
    let suffix = 2;
    while (existing.some((i) => i.key.toLowerCase() === key.toLowerCase())) {
      key = useRawLabelAsKey ? `${label} ${suffix}` : `${baseKey}_${suffix}`;
      suffix += 1;
    }

    const nextLength = existing.length + 1;
    updateDraft((prev) => ({
      ...prev,
      [field]: [...prev[field], { key, label, hidden: false, isDefault: false }],
    }));
    setNewLabel("");
    setSearchQuery("");
    setShowHiddenOnly(false);
    setPage(field, Math.ceil(nextLength / PAGE_SIZE));
  }

  function handleAddBlockFormat() {
    const label = newLabel.trim();
    if (!label) return;
    const baseKey = slugifyParamKey(label);
    if (!baseKey) return;

    let key = baseKey;
    let suffix = 2;
    while (draft.blockFormats.some((i) => i.key === key)) {
      key = `${baseKey}_${suffix}`;
      suffix += 1;
    }

    const nextItem: MappedParamItem<BlockFormat> = {
      key,
      label,
      baseType: newBaseBlock,
      hidden: false,
      isDefault: false,
    };
    const nextLength = draft.blockFormats.length + 1;
    updateDraft((prev) => ({
      ...prev,
      blockFormats: [...prev.blockFormats, nextItem],
    }));
    setNewLabel("");
    setSearchQuery("");
    setShowHiddenOnly(false);
    setPage("blockFormats", Math.ceil(nextLength / PAGE_SIZE));
  }

  function handleAddMetricType() {
    const label = newLabel.trim();
    if (!label) return;
    const baseKey = slugifyParamKey(label);
    if (!baseKey) return;

    let key = baseKey;
    let suffix = 2;
    while (draft.metricTypes.some((i) => i.key === key)) {
      key = `${baseKey}_${suffix}`;
      suffix += 1;
    }

    const nextItem: MappedParamItem<ExerciseMetricType> = {
      key,
      label,
      baseType: newBaseMetric,
      hidden: false,
      isDefault: false,
    };
    const nextLength = draft.metricTypes.length + 1;
    updateDraft((prev) => ({
      ...prev,
      metricTypes: [...prev.metricTypes, nextItem],
    }));
    setNewLabel("");
    setSearchQuery("");
    setShowHiddenOnly(false);
    setPage("metricTypes", Math.ceil(nextLength / PAGE_SIZE));
  }

  function handleAddRomPreset() {
    const name = newRomName.trim();
    if (!name) return;
    const item: RomPresetItem = {
      id: `rom_${Date.now()}`,
      name,
      unit: newRomUnit,
      bilateral: newRomBilateral,
      hint: newRomHint.trim() || undefined,
      hidden: false,
    };
    const nextLength = draft.romPresets.length + 1;
    updateDraft((prev) => ({
      ...prev,
      romPresets: [...prev.romPresets, item],
    }));
    setNewRomName("");
    setNewRomHint("");
    setSearchQuery("");
    setShowHiddenOnly(false);
    setPage("romPresets", Math.ceil(nextLength / PAGE_SIZE));
  }

  function handleAddBenchmarkPreset() {
    const name = newBmName.trim();
    if (!name) return;
    const item: BenchmarkPresetItem = {
      id: `bm_${Date.now()}`,
      name,
      category: newBmCategory,
      unit: newBmUnit,
      hidden: false,
    };
    const nextLength = draft.benchmarkPresets.length + 1;
    updateDraft((prev) => ({
      ...prev,
      benchmarkPresets: [...prev.benchmarkPresets, item],
    }));
    setNewBmName("");
    setSearchQuery("");
    setShowHiddenOnly(false);
    setPage("benchmarkPresets", Math.ceil(nextLength / PAGE_SIZE));
  }

  function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= list.length) return list;
    const copy = [...list];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    return copy;
  }

  function restoreDefaultsForSection(target: SectionKey) {
    const defs = buildDefaultCoachParameters(coachId);
    updateDraft((prev) => {
      if (target === "running") {
        return {
          ...prev,
          runningKindsContinuous: defs.runningKindsContinuous,
          runningKindsBlocks: defs.runningKindsBlocks,
        };
      }
      if (target === "assessments") {
        return {
          ...prev,
          benchmarkCategories: defs.benchmarkCategories,
          romPresets: defs.romPresets,
          benchmarkPresets: defs.benchmarkPresets,
        };
      }
      return {
        ...prev,
        [target]: defs[target],
      };
    });
    setPageByKey({});
    toast.info("Valores base restaurados. Guarda cambios para aplicar.");
  }

  function renderFilterBar(hiddenCount: number, listKey: string) {
    return (
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(listKey, 1);
            }}
            placeholder="Buscar opción..."
            className="w-full h-9 rounded-xl border border-input bg-background pl-8 pr-8 text-xs sm:text-sm"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setPage(listKey, 1);
              }}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setShowHiddenOnly((v) => !v);
            setPage(listKey, 1);
          }}
          className={`inline-flex items-center gap-1.5 h-9 rounded-xl border px-3 text-xs font-semibold shrink-0 transition-colors ${
            showHiddenOnly
              ? "border-amber-500/40 bg-amber-500/15 text-amber-400"
              : "border-input bg-background text-muted-foreground hover:text-foreground"
          }`}
        >
          <EyeOff className="h-3.5 w-3.5" />
          <span>Ocultos</span>
          {hiddenCount > 0 && (
            <span className="tabular-metrics text-[10.5px] opacity-80">
              ({hiddenCount})
            </span>
          )}
        </button>
      </div>
    );
  }

  function renderSimpleList(
    title: string,
    field: SimpleListField,
    placeholder: string,
    useRawLabelAsKey = false
  ) {
    const items = draft[field];
    const hiddenCount = items.filter((i) => i.hidden).length;
    const q = searchQuery.trim().toLowerCase();
    const filtered = items
      .map((item, originalIndex) => ({ item, originalIndex }))
      .filter(({ item }) => {
        if (showHiddenOnly && !item.hidden) return false;
        if (q && !item.label.toLowerCase().includes(q)) return false;
        return true;
      });

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(getPage(field), totalPages);
    const slice = filtered.slice(
      (currentPage - 1) * PAGE_SIZE,
      currentPage * PAGE_SIZE
    );

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {title}
          </h3>
          <span className="text-[11px] text-muted-foreground tabular-metrics">
            {items.length - hiddenCount} visibles · {items.length} total
          </span>
        </div>

        {renderFilterBar(hiddenCount, field)}

        <div className="divide-y divide-border rounded-xl border border-border bg-secondary/15 overflow-hidden">
          {slice.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              {showHiddenOnly
                ? "No hay opciones ocultas en esta sección."
                : "No se encontraron opciones con ese filtro."}
            </div>
          ) : (
            slice.map(({ item, originalIndex }) => (
              <div
                key={item.key}
                className={`flex items-center gap-2 px-3 py-2.5 transition-opacity ${
                  item.hidden ? "opacity-60 bg-secondary/10" : ""
                }`}
              >
                <input
                  value={item.label}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDraft((prev) => ({
                      ...prev,
                      [field]: prev[field].map((x, i) =>
                        i === originalIndex ? { ...x, label: val } : x
                      ),
                    }));
                  }}
                  aria-label={`Nombre de ${item.label}`}
                  className="flex-1 min-w-0 h-9 rounded-lg border border-transparent bg-transparent hover:border-input focus:border-input focus:bg-card px-2 text-sm focus:outline-none"
                />
                {item.hidden && (
                  <span className="hidden sm:inline text-[10px] font-semibold uppercase tracking-wider text-amber-400 px-2 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 shrink-0">
                    Oculto
                  </span>
                )}
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    title="Subir"
                    disabled={originalIndex === 0}
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        [field]: moveItem(prev[field], originalIndex, -1),
                      }))
                    }
                    className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-25"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Bajar"
                    disabled={originalIndex === items.length - 1}
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        [field]: moveItem(prev[field], originalIndex, 1),
                      }))
                    }
                    className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-25"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={
                      item.hidden
                        ? "Mostrar en desplegables"
                        : "Ocultar de desplegables (conserva históricos)"
                    }
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        [field]: prev[field].map((x, i) =>
                          i === originalIndex ? { ...x, hidden: !x.hidden } : x
                        ),
                      }))
                    }
                    className={`p-1.5 rounded-lg transition-colors ${
                      item.hidden
                        ? "text-amber-400 hover:bg-amber-500/10"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    {item.hidden ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <PaginationBar
          page={currentPage}
          totalPages={totalPages}
          totalItems={filtered.length}
          onPageChange={(next) => setPage(field, next)}
        />

        <div className="rounded-xl border border-dashed border-border bg-secondary/10 p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Agregar nueva opción
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddSimple(field, useRawLabelAsKey);
                }
              }}
              placeholder={placeholder}
              className="flex-1 h-9 rounded-xl border border-input bg-card px-3 text-sm"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => handleAddSimple(field, useRawLabelAsKey)}
              className="h-9 rounded-xl px-4 text-xs font-semibold gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar
            </Button>
          </div>
        </div>
      </div>
    );
  }

  function renderMappedList<TBase extends string>(
    title: string,
    field: "blockFormats" | "metricTypes",
    baseLabels: Record<TBase, string>,
    newBaseValue: TBase,
    onNewBaseChange: (val: TBase) => void,
    onAdd: () => void,
    placeholder: string
  ) {
    const items = draft[field] as MappedParamItem<TBase>[];
    const hiddenCount = items.filter((i) => i.hidden).length;
    const q = searchQuery.trim().toLowerCase();
    const filtered = items
      .map((item, originalIndex) => ({ item, originalIndex }))
      .filter(({ item }) => {
        if (showHiddenOnly && !item.hidden) return false;
        if (
          q &&
          !`${item.label} ${baseLabels[item.baseType] ?? ""}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      });

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(getPage(field), totalPages);
    const slice = filtered.slice(
      (currentPage - 1) * PAGE_SIZE,
      currentPage * PAGE_SIZE
    );

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {title}
          </h3>
          <span className="text-[11px] text-muted-foreground tabular-metrics">
            {items.length - hiddenCount} visibles · {items.length} total
          </span>
        </div>

        <p className="text-xs text-muted-foreground">
          Renombra etiquetas, oculta opciones o crea alias mapeados a un
          comportamiento base sin romper registros históricos.
        </p>

        {renderFilterBar(hiddenCount, field)}

        <div className="divide-y divide-border rounded-xl border border-border bg-secondary/15 overflow-hidden">
          {slice.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              {showHiddenOnly
                ? "No hay opciones ocultas en esta sección."
                : "No se encontraron opciones con ese filtro."}
            </div>
          ) : (
            slice.map(({ item, originalIndex }) => (
              <div
                key={item.key}
                className={`flex flex-col sm:flex-row sm:items-center gap-2 px-3 py-2.5 transition-opacity ${
                  item.hidden ? "opacity-60 bg-secondary/10" : ""
                }`}
              >
                <div className="flex-1 min-w-0 space-y-1 sm:space-y-0 sm:flex sm:items-center sm:gap-2">
                  <input
                    value={item.label}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateDraft((prev) => ({
                        ...prev,
                        [field]: prev[field].map((x, i) =>
                          i === originalIndex ? { ...x, label: val } : x
                        ),
                      }));
                    }}
                    aria-label={`Nombre de ${item.label}`}
                    className="w-full sm:flex-1 min-w-0 h-9 rounded-lg border border-transparent bg-transparent hover:border-input focus:border-input focus:bg-card px-2 text-sm focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5 px-2 sm:px-0">
                    <span className="text-[10.5px] font-mono text-muted-foreground bg-secondary/60 px-2 py-0.5 rounded-md shrink-0">
                      Base: {baseLabels[item.baseType] ?? item.baseType}
                    </span>
                    {item.hidden && (
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-400 px-2 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 shrink-0">
                        Oculto
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-end gap-0.5 shrink-0">
                  <button
                    type="button"
                    title="Subir"
                    disabled={originalIndex === 0}
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        [field]: moveItem(
                          prev[field] as MappedParamItem<TBase>[],
                          originalIndex,
                          -1
                        ),
                      }))
                    }
                    className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-25"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Bajar"
                    disabled={originalIndex === items.length - 1}
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        [field]: moveItem(
                          prev[field] as MappedParamItem<TBase>[],
                          originalIndex,
                          1
                        ),
                      }))
                    }
                    className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-25"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={
                      item.hidden
                        ? "Mostrar en desplegables"
                        : "Ocultar de desplegables (conserva históricos)"
                    }
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        [field]: prev[field].map((x, i) =>
                          i === originalIndex ? { ...x, hidden: !x.hidden } : x
                        ),
                      }))
                    }
                    className={`p-1.5 rounded-lg transition-colors ${
                      item.hidden
                        ? "text-amber-400 hover:bg-amber-500/10"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    {item.hidden ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <PaginationBar
          page={currentPage}
          totalPages={totalPages}
          totalItems={filtered.length}
          onPageChange={(next) => setPage(field, next)}
        />

        <div className="rounded-xl border border-dashed border-border bg-secondary/10 p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Crear alias personalizado
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder={placeholder}
              className="flex-1 h-9 rounded-xl border border-input bg-card px-3 text-sm"
            />
            <select
              value={newBaseValue}
              onChange={(e) => onNewBaseChange(e.target.value as TBase)}
              aria-label={`Comportamiento base para ${title}`}
              className="h-9 rounded-xl border border-input bg-card px-3 text-xs font-semibold sm:w-52"
            >
              {(Object.keys(baseLabels) as TBase[]).map((k) => (
                <option key={k} value={k}>
                  Base: {baseLabels[k]}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onAdd}
              className="h-9 rounded-xl px-4 text-xs font-semibold gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar
            </Button>
          </div>
        </div>
      </div>
    );
  }

  function renderRomPresets() {
    const items = draft.romPresets;
    const hiddenCount = items.filter((p) => p.hidden).length;
    const q = searchQuery.trim().toLowerCase();
    const filtered = items
      .map((item, originalIndex) => ({ item, originalIndex }))
      .filter(({ item }) => {
        if (showHiddenOnly && !item.hidden) return false;
        if (q && !item.name.toLowerCase().includes(q)) return false;
        return true;
      });
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(getPage("romPresets"), totalPages);
    const slice = filtered.slice(
      (currentPage - 1) * PAGE_SIZE,
      currentPage * PAGE_SIZE
    );

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Tests ROM precargados
          </h3>
          <span className="text-[11px] text-muted-foreground tabular-metrics">
            {items.length - hiddenCount} visibles · {items.length} total
          </span>
        </div>

        {renderFilterBar(hiddenCount, "romPresets")}

        <div className="divide-y divide-border rounded-xl border border-border bg-secondary/15 overflow-hidden">
          {slice.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              Sin tests ROM para este filtro.
            </div>
          ) : (
            slice.map(({ item: p, originalIndex }) => (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 ${
                  p.hidden ? "opacity-60 bg-secondary/10" : ""
                }`}
              >
                <div className="flex-1 min-w-0 space-y-1">
                  <input
                    value={p.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateDraft((prev) => ({
                        ...prev,
                        romPresets: prev.romPresets.map((x, i) =>
                          i === originalIndex ? { ...x, name: val } : x
                        ),
                      }));
                    }}
                    className="w-full h-8 rounded-lg border border-transparent bg-transparent hover:border-input focus:border-input focus:bg-card px-2 text-sm focus:outline-none"
                  />
                  <div className="px-2 text-[10.5px] font-mono text-muted-foreground">
                    {ROM_UNIT_LABELS[p.unit]} ·{" "}
                    {p.bilateral ? "Bilateral" : "Unilateral"}
                  </div>
                </div>
                <button
                  type="button"
                  title={p.hidden ? "Mostrar" : "Ocultar"}
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      romPresets: prev.romPresets.map((x, i) =>
                        i === originalIndex ? { ...x, hidden: !x.hidden } : x
                      ),
                    }))
                  }
                  className={`p-1.5 rounded-lg shrink-0 ${
                    p.hidden
                      ? "text-amber-400 hover:bg-amber-500/10"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }`}
                >
                  {p.hidden ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            ))
          )}
        </div>

        <PaginationBar
          page={currentPage}
          totalPages={totalPages}
          totalItems={filtered.length}
          onPageChange={(next) => setPage("romPresets", next)}
        />

        <div className="rounded-xl border border-dashed border-border bg-secondary/10 p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Agregar test ROM
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_130px_auto_auto] gap-2">
            <input
              value={newRomName}
              onChange={(e) => setNewRomName(e.target.value)}
              placeholder="Ej: Dorsiflexión..."
              className="h-9 rounded-xl border border-input bg-card px-3 text-sm"
            />
            <select
              value={newRomUnit}
              onChange={(e) => setNewRomUnit(e.target.value as RomUnit)}
              className="h-9 rounded-xl border border-input bg-card px-2.5 text-xs font-semibold"
            >
              {(Object.keys(ROM_UNIT_LABELS) as RomUnit[]).map((u) => (
                <option key={u} value={u}>
                  {ROM_UNIT_LABELS[u]}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 h-9 px-3 rounded-xl border border-input bg-card text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={newRomBilateral}
                onChange={(e) => setNewRomBilateral(e.target.checked)}
                className="accent-brand-accent"
              />
              Bilateral
            </label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAddRomPreset}
              className="h-9 rounded-xl px-4 text-xs font-semibold gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar
            </Button>
          </div>
        </div>
      </div>
    );
  }

  function renderBenchmarkPresets() {
    const items = draft.benchmarkPresets;
    const hiddenCount = items.filter((p) => p.hidden).length;
    const q = searchQuery.trim().toLowerCase();
    const filtered = items
      .map((item, originalIndex) => ({ item, originalIndex }))
      .filter(({ item }) => {
        if (showHiddenOnly && !item.hidden) return false;
        if (q && !item.name.toLowerCase().includes(q)) return false;
        return true;
      });
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(getPage("benchmarkPresets"), totalPages);
    const slice = filtered.slice(
      (currentPage - 1) * PAGE_SIZE,
      currentPage * PAGE_SIZE
    );

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Benchmarks precargados
          </h3>
          <span className="text-[11px] text-muted-foreground tabular-metrics">
            {items.length - hiddenCount} visibles · {items.length} total
          </span>
        </div>

        {renderFilterBar(hiddenCount, "benchmarkPresets")}

        <div className="divide-y divide-border rounded-xl border border-border bg-secondary/15 overflow-hidden">
          {slice.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              Sin benchmarks para este filtro.
            </div>
          ) : (
            slice.map(({ item: p, originalIndex }) => (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 ${
                  p.hidden ? "opacity-60 bg-secondary/10" : ""
                }`}
              >
                <div className="flex-1 min-w-0 space-y-1">
                  <input
                    value={p.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateDraft((prev) => ({
                        ...prev,
                        benchmarkPresets: prev.benchmarkPresets.map((x, i) =>
                          i === originalIndex ? { ...x, name: val } : x
                        ),
                      }));
                    }}
                    className="w-full h-8 rounded-lg border border-transparent bg-transparent hover:border-input focus:border-input focus:bg-card px-2 text-sm focus:outline-none"
                  />
                  <div className="px-2 text-[10.5px] font-mono text-muted-foreground">
                    {draft.benchmarkCategories.find((c) => c.key === p.category)
                      ?.label ?? p.category}{" "}
                    · {BENCHMARK_UNIT_LABELS[p.unit] || "libre"}
                  </div>
                </div>
                <button
                  type="button"
                  title={p.hidden ? "Mostrar" : "Ocultar"}
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      benchmarkPresets: prev.benchmarkPresets.map((x, i) =>
                        i === originalIndex ? { ...x, hidden: !x.hidden } : x
                      ),
                    }))
                  }
                  className={`p-1.5 rounded-lg shrink-0 ${
                    p.hidden
                      ? "text-amber-400 hover:bg-amber-500/10"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }`}
                >
                  {p.hidden ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            ))
          )}
        </div>

        <PaginationBar
          page={currentPage}
          totalPages={totalPages}
          totalItems={filtered.length}
          onPageChange={(next) => setPage("benchmarkPresets", next)}
        />

        <div className="rounded-xl border border-dashed border-border bg-secondary/10 p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Agregar benchmark
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_100px_auto] gap-2">
            <input
              value={newBmName}
              onChange={(e) => setNewBmName(e.target.value)}
              placeholder="Ej: Salto CMJ..."
              className="h-9 rounded-xl border border-input bg-card px-3 text-sm"
            />
            <select
              value={newBmCategory}
              onChange={(e) => setNewBmCategory(e.target.value)}
              className="h-9 rounded-xl border border-input bg-card px-2.5 text-xs font-semibold"
            >
              {draft.benchmarkCategories
                .filter((c) => !c.hidden)
                .map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
            </select>
            <select
              value={newBmUnit}
              onChange={(e) => setNewBmUnit(e.target.value as BenchmarkUnit)}
              className="h-9 rounded-xl border border-input bg-card px-2.5 text-xs font-semibold"
            >
              {(Object.keys(BENCHMARK_UNIT_LABELS) as BenchmarkUnit[]).map(
                (u) => (
                  <option key={u} value={u}>
                    {BENCHMARK_UNIT_LABELS[u] || "libre"}
                  </option>
                )
              )}
            </select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAddBenchmarkPreset}
              className="h-9 rounded-xl px-4 text-xs font-semibold gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando parámetros...
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-4 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold uppercase tracking-tight">
            Parámetros del entrenador
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Las opciones se ocultan en lugar de eliminarse para proteger tus
            registros históricos.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => restoreDefaultsForSection(section)}
            className="h-9 rounded-full text-xs gap-1.5 px-3.5 justify-center"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restaurar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving || !dirty}
            onClick={() => void handleSave()}
            className="h-9 rounded-full text-xs font-bold uppercase tracking-wider gap-1.5 px-4 justify-center"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {saving ? "Guardando..." : "Guardar"}
          </Button>
        </div>
      </div>

      {/* Mobile section dropdown (clean, no horizontal overflow) */}
      <div className="sm:hidden">
        <select
          value={section}
          onChange={(e) => switchSection(e.target.value as SectionKey)}
          aria-label="Seleccionar categoría de parámetros"
          className="w-full h-10 rounded-xl border border-input bg-secondary/40 px-3 text-sm font-semibold"
        >
          {SECTION_TABS.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {/* Desktop section pills */}
      <div className="hidden sm:flex items-center gap-1.5 flex-wrap">
        {SECTION_TABS.map((t) => {
          const active = section === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => switchSection(t.key)}
              className="rounded-full px-3.5 py-1.5 text-xs font-semibold shrink-0 border transition-colors"
              style={{
                backgroundColor: active
                  ? "var(--brand-accent)"
                  : "var(--secondary)",
                color: active
                  ? "var(--brand-accent-fg)"
                  : "var(--muted-foreground)",
                borderColor: active ? "var(--brand-accent)" : "var(--border)",
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {section === "muscles" &&
        renderSimpleList(
          "Grupos musculares",
          "muscles",
          "Ej: Antebrazos, Cuello, Zona lumbar..."
        )}

      {section === "equipment" &&
        renderSimpleList(
          "Equipamiento",
          "equipment",
          "Ej: Máquina Smith, Polea, Trineo..."
        )}

      {section === "categories" &&
        renderSimpleList(
          "Categorías de ejercicio",
          "categories",
          "Ej: Rehabilitación, Prevención, Pliometría..."
        )}

      {section === "blockFormats" &&
        renderMappedList(
          "Formatos de bloque",
          "blockFormats",
          BLOCK_FORMAT_LABELS,
          newBaseBlock,
          setNewBaseBlock,
          handleAddBlockFormat,
          "Ej: WOD por tiempo, Escalera..."
        )}

      {section === "metricTypes" &&
        renderMappedList(
          "Tipos de carga",
          "metricTypes",
          METRIC_LABELS,
          newBaseMetric,
          setNewBaseMetric,
          handleAddMetricType,
          "Ej: Potencia (Watts), RPE + Tiempo..."
        )}

      {section === "running" && (
        <div className="space-y-4">
          <div className="inline-flex rounded-xl border border-border bg-secondary/40 p-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setRunningSubTab("continuous");
                setSearchQuery("");
                setShowHiddenOnly(false);
              }}
              className={`flex-1 sm:flex-none rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                runningSubTab === "continuous"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Continuo
            </button>
            <button
              type="button"
              onClick={() => {
                setRunningSubTab("blocks");
                setSearchQuery("");
                setShowHiddenOnly(false);
              }}
              className={`flex-1 sm:flex-none rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                runningSubTab === "blocks"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Bloques / tramos
            </button>
          </div>
          {runningSubTab === "continuous"
            ? renderSimpleList(
                "Tipos de corrida · Continuo",
                "runningKindsContinuous",
                "Ej: Rodaje suave...",
                true
              )
            : renderSimpleList(
                "Tipos de corrida · Por bloques",
                "runningKindsBlocks",
                "Ej: Cuestas cortas...",
                true
              )}
        </div>
      )}

      {section === "assessments" && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 sm:inline-flex rounded-xl border border-border bg-secondary/40 p-1 w-full sm:w-auto">
            {(
              [
                ["categories", "Categorías"],
                ["rom", "Tests ROM"],
                ["benchmarks", "Benchmarks"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setAssessmentSubTab(k);
                  setSearchQuery("");
                  setShowHiddenOnly(false);
                }}
                className={`rounded-lg px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  assessmentSubTab === k
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {assessmentSubTab === "categories" &&
            renderSimpleList(
              "Categorías de benchmark",
              "benchmarkCategories",
              "Ej: Movilidad, Agilidad específica..."
            )}
          {assessmentSubTab === "rom" && renderRomPresets()}
          {assessmentSubTab === "benchmarks" && renderBenchmarkPresets()}
        </div>
      )}

      {dirty && (
        <div className="sticky bottom-3 z-20 flex items-center justify-between gap-3 rounded-xl border border-brand-accent-border bg-card/95 backdrop-blur-xs shadow-lg px-4 py-2.5 text-xs">
          <span className="font-semibold text-foreground">
            Cambios sin guardar
          </span>
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() => void handleSave()}
            className="h-8 rounded-full text-xs font-bold uppercase tracking-wider px-4 shrink-0"
          >
            {saving ? "Guardando..." : "Guardar cambios"}
          </Button>
        </div>
      )}
    </div>
  );
}
