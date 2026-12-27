"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, SlidersHorizontal } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import {
  BrandMediaPlaceholder,
  YouTubeFacade,
} from "@/components/media/YouTubeFacade";
import { Button } from "@/components/ui/button";
import { useCoachParameters } from "@/hooks/useCoachParameters";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
  FormSection,
  SegmentedControl,
} from "@/components/ui/FormDrawer";
import {
  ExerciseGridSkeleton,
  ListCardSkeleton,
} from "@/components/ui/Skeletons";
import { useToast } from "@/components/ui/ToastProvider";
import {
  invalidateCache,
  loadCoachExercisesCached,
} from "@/lib/cache/client-cache";
import {
  extractYouTubeVideoId,
  getYouTubeThumbnailUrl,
} from "@/lib/media/youtube";
import {
  type EquipmentType,
  type ExerciseCategory,
  type ExerciseDoc,
  type ExerciseMetricType,
  type ExerciseScope,
  type MuscleGroup,
} from "@/types/exercise";

interface SearchResponse {
  items: ExerciseDoc[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  newlyImportedCount: number;
  externalApiConfigured: boolean;
}

export default function CoachExerciseLibraryPage() {
  const { profile, getIdToken } = useAuth();
  const toast = useToast();
  const {
    visibleMuscles,
    visibleEquipment,
    visibleCategories,
    visibleMetricTypes,
    muscleLabel,
    equipmentLabel,
    categoryLabel,
    metricLabel,
  } = useCoachParameters();
  const isMaster = profile?.role === "master";

  const [items, setItems] = useState<ExerciseDoc[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [pageLimit, setPageLimit] = useState(6);

  useEffect(() => {
    function computeLimit() {
      const h = window.innerHeight;
      const w = window.innerWidth;
      if (viewMode === "list") {
        setPageLimit(Math.max(4, Math.min(8, Math.floor((h - 270) / 74))));
      } else {
        const cols = w >= 1280 ? 3 : w >= 768 ? 2 : 1;
        const rows = cols === 1 ? 4 : 2;
        setPageLimit(cols * rows);
      }
    }
    computeLimit();
    window.addEventListener("resize", computeLimit);
    return () => window.removeEventListener("resize", computeLimit);
  }, [viewMode]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [externalConfigured, setExternalConfigured] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  // Filters
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | "">("");
  const [equipment, setEquipment] = useState<EquipmentType | "">("");
  const [metricType, setMetricType] = useState<ExerciseMetricType | "">("");
  const [scopeFilter, setScopeFilter] = useState<"all" | "global" | "personal">(
    "all"
  );
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const activeFilterCount =
    (muscle ? 1 : 0) +
    (equipment ? 1 : 0) +
    (metricType ? 1 : 0) +
    (scopeFilter !== "all" ? 1 : 0);

  // Create/Edit panel
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ExerciseDoc | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState("");
  const [scope, setScope] = useState<ExerciseScope>("personal");
  const [primaryMuscle, setPrimaryMuscle] = useState<MuscleGroup>("cuadriceps");
  const [selectedEquipment, setSelectedEquipment] = useState<EquipmentType[]>([
    "peso_corporal",
  ]);
  const [category, setCategory] = useState<ExerciseCategory>("fuerza");
  const [defaultMetricType, setDefaultMetricType] =
    useState<ExerciseMetricType>("weight_reps");
  const [unilateral, setUnilateral] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [technicalCues, setTechnicalCues] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [youtubeStartSec, setYoutubeStartSec] = useState("");
  const [youtubeEndSec, setYoutubeEndSec] = useState("");
  const [fallbackMediaUrl, setFallbackMediaUrl] = useState("");
  const [alternativeIds, setAlternativeIds] = useState<string[]>([]);

  // Detail preview modal
  const [previewExercise, setPreviewExercise] = useState<ExerciseDoc | null>(
    null
  );

  const triggerReload = useCallback(() => {
    if (profile) invalidateCache(`exercises:${profile.uid}`);
    setReloadTick((n) => n + 1);
  }, [profile]);

  const executeSearch = useCallback(
    async (includeExternal = false): Promise<SearchResponse | null> => {
      if (!profile) return null;

      // External API Ninjas lookup goes through the server route
      if (includeExternal) {
        try {
          const token = await getIdToken();
          if (token) {
            const params = new URLSearchParams({
              scope: scopeFilter,
              page: String(page),
              limit: String(pageLimit),
              includeExternal: "true",
            });
            if (q.trim()) params.set("q", q.trim());
            if (muscle) params.set("muscle", muscle);
            if (equipment) params.set("equipment", equipment);
            if (metricType) params.set("metricType", metricType);

            const res = await fetch(
              `/api/exercises/search?${params.toString()}`,
              {
                headers: { Authorization: `Bearer ${token}` },
              }
            );
            if (res.ok) {
              const data = (await res.json()) as SearchResponse;
              if (data.newlyImportedCount > 0) {
                invalidateCache(`exercises:${profile.uid}`);
              }
              return data;
            }
          }
        } catch {
          // Fall through to local cached catalog
        }
      }

      // Fast cached local catalog (shared with /coach/plantillas and /coach/alumnos/[clientId])
      try {
        const allExercises = await loadCoachExercisesCached(profile.uid);
        const scoped = allExercises.filter((ex) => {
          if (scopeFilter === "global") return ex.scope === "global";
          if (scopeFilter === "personal") {
            return ex.scope === "personal" && ex.ownerCoachId === profile.uid;
          }
          return true;
        });

        const qLower = q.trim().toLowerCase();
        const filtered = scoped.filter((ex) => {
          if (muscle && ex.primaryMuscle !== muscle) return false;
          if (equipment && !ex.equipment.includes(equipment)) return false;
          if (metricType && ex.defaultMetricType !== metricType) return false;
          if (qLower) {
            const hay = [ex.name, ...(ex.aliases ?? []), ex.instructions]
              .join(" ")
              .toLowerCase();
            if (!hay.includes(qLower)) return false;
          }
          return true;
        });

        const limit = pageLimit;
        const totalItems = filtered.length;
        const pages = Math.max(1, Math.ceil(totalItems / limit));
        const safePage = Math.min(page, pages);
        const start = (safePage - 1) * limit;

        return {
          items: filtered.slice(start, start + limit),
          total: totalItems,
          page: safePage,
          limit,
          totalPages: pages,
          newlyImportedCount: 0,
          externalApiConfigured: true,
        };
      } catch {
        return null;
      }
    },
    [profile, getIdToken, scopeFilter, page, pageLimit, q, muscle, equipment, metricType]
  );

  function goToPage(nextPage: number) {
    if (nextPage === page) return;
    setPage(nextPage);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  function applyFilterChange(updater: () => void) {
    setPage(1);
    updater();
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    async function load() {
      try {
        const data = await executeSearch(false);
        if (data && !cancelled) {
          setItems(data.items);
          setTotal(data.total);
          setTotalPages(data.totalPages);
          setExternalConfigured(data.externalApiConfigured);
          if (data.newlyImportedCount > 0) {
            toast.success(
              `Se incorporaron ${data.newlyImportedCount} ejercicios nuevos al catálogo global.`
            );
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [profile, executeSearch, reloadTick, toast]);

  async function handleExpandFromApi() {
    const data = await executeSearch(true);
    if (data) {
      setItems(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      if (data.newlyImportedCount > 0) {
        toast.success(
          `Se importaron ${data.newlyImportedCount} ejercicios nuevos (sin máquinas ni poleas).`
        );
      } else {
        toast.info(
          "No se encontraron ejercicios nuevos en la API externa para este filtro."
        );
      }
    }
  }

  function openCreateForm() {
    setEditing(null);
    setName("");
    setScope(isMaster ? "global" : "personal");
    setPrimaryMuscle("cuadriceps");
    setSelectedEquipment(["peso_corporal"]);
    setCategory("fuerza");
    setDefaultMetricType("weight_reps");
    setUnilateral(false);
    setInstructions("");
    setTechnicalCues("");
    setYoutubeUrl("");
    setYoutubeStartSec("");
    setYoutubeEndSec("");
    setFallbackMediaUrl("");
    setAlternativeIds([]);
    setFormError(null);
    setShowForm(true);
  }

  function openEditForm(ex: ExerciseDoc) {
    setEditing(ex);
    setName(ex.name);
    setScope(ex.scope);
    setPrimaryMuscle(ex.primaryMuscle);
    setSelectedEquipment(ex.equipment);
    setCategory(ex.category);
    setDefaultMetricType(ex.defaultMetricType);
    setUnilateral(ex.unilateral);
    setInstructions(ex.instructions);
    setTechnicalCues(ex.technicalCues || "");
    setYoutubeUrl(ex.youtubeUrl || "");
    setYoutubeStartSec(
      ex.youtubeStartSec !== null && ex.youtubeStartSec !== undefined
        ? String(ex.youtubeStartSec)
        : ""
    );
    setYoutubeEndSec(
      ex.youtubeEndSec !== null && ex.youtubeEndSec !== undefined
        ? String(ex.youtubeEndSec)
        : ""
    );
    setFallbackMediaUrl(ex.fallbackMediaUrl || "");
    setAlternativeIds(ex.alternativeExerciseIds || []);
    setFormError(null);
    setShowForm(true);
  }

  function toggleEquipment(eq: EquipmentType) {
    setSelectedEquipment((prev) =>
      prev.includes(eq)
        ? prev.length > 1
          ? prev.filter((x) => x !== eq)
          : prev
        : [...prev, eq]
    );
  }

  function toggleAlternative(id: string) {
    setAlternativeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) return;

      const payload = {
        ...(editing ? {} : { scope }),
        name,
        primaryMuscle,
        equipment: selectedEquipment,
        category,
        defaultMetricType,
        unilateral,
        instructions,
        technicalCues: technicalCues.trim() || null,
        youtubeUrl: youtubeUrl.trim() || null,
        youtubeStartSec: youtubeStartSec ? Number(youtubeStartSec) : null,
        youtubeEndSec: youtubeEndSec ? Number(youtubeEndSec) : null,
        fallbackMediaUrl: fallbackMediaUrl.trim() || null,
        alternativeExerciseIds: alternativeIds,
      };

      const url = editing
        ? `/api/exercises/${editing.id}`
        : "/api/exercises";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const body = await res.json();
      if (!res.ok) {
        setFormError(body.error || "No se pudo guardar el ejercicio.");
        return;
      }

      setShowForm(false);
      setEditing(null);
      triggerReload();
    } finally {
      setSaving(false);
    }
  }

  async function handleClone(ex: ExerciseDoc) {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/exercises/${ex.id}/clone`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      toast.success(
        `Clonaste "${ex.name}" a tu biblioteca personal para personalizarlo.`
      );
      triggerReload();
    }
  }

  async function handleArchive(ex: ExerciseDoc) {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/exercises/${ex.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ archived: true }),
    });
    if (res.ok) {
      triggerReload();
    }
  }

  const liveVideoId = extractYouTubeVideoId(youtubeUrl);

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="flex flex-col gap-4 lg:h-[calc(100dvh-4rem)]">
        {/* Header */}
        <div className="shrink-0 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
              BIBLIOTECA
              <span className="hidden sm:inline"> DE EJERCICIOS</span>
            </h1>
            <Button
              size="sm"
              onClick={showForm ? () => setShowForm(false) : openCreateForm}
              className="sm:hidden rounded-full font-bold uppercase tracking-wider px-3.5 h-8 text-[11px] shrink-0"
            >
              {showForm ? "Cerrar" : "+ Nuevo"}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-border bg-card p-0.5 sm:p-1">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`px-2.5 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold transition-colors ${
                  viewMode === "grid"
                    ? "bg-brand-accent text-black"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Tarjetas
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`px-2.5 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold transition-colors ${
                  viewMode === "list"
                    ? "bg-brand-accent text-black"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Lista
              </button>
            </div>
            {externalConfigured && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleExpandFromApi}
                className="rounded-full text-[11px] sm:text-xs font-semibold h-8 sm:h-9 px-3"
              >
                Ampliar catálogo
              </Button>
            )}
            <Button
              onClick={showForm ? () => setShowForm(false) : openCreateForm}
              className="hidden sm:inline-flex rounded-full font-bold uppercase tracking-wider px-5 h-10"
            >
              {showForm ? "Cerrar formulario" : "+ Nuevo ejercicio"}
            </Button>
          </div>
        </div>

        {/* Create / Edit Exercise Slide-Over Drawer */}
        <FormDrawer
          open={showForm}
          onClose={() => setShowForm(false)}
          size="lg"
          eyebrow={editing ? "Editar ejercicio" : "Biblioteca de ejercicios"}
          title={editing ? editing.name : "NUEVO EJERCICIO"}
          subtitle="Configura la ficha técnica, el equipamiento permitido y el video de YouTube no listado."
          footer={
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowForm(false)}
                className="w-full sm:w-auto rounded-full px-5 h-10 text-xs font-semibold"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                form="exercise-editor-form"
                disabled={saving}
                className="w-full sm:w-auto rounded-full font-bold uppercase tracking-wider px-6 h-10 text-xs"
              >
                {saving
                  ? "Guardando..."
                  : editing
                  ? "Guardar cambios"
                  : "Crear ejercicio"}
              </Button>
            </div>
          }
        >
          <form
            id="exercise-editor-form"
            onSubmit={handleSubmit}
            className="space-y-6"
          >
            <FormSection title="1. Identidad y clasificación">
              {!editing && isMaster && (
                <div>
                  <label className={FIELD_LABEL_CLASS}>Alcance</label>
                  <SegmentedControl
                    value={scope}
                    onChange={setScope}
                    options={[
                      { value: "global", label: "Biblioteca global" },
                      { value: "personal", label: "Solo personal" },
                    ]}
                  />
                </div>
              )}

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Nombre en español *
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Sentadilla búlgara con mancuernas"
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={FIELD_LABEL_CLASS}>Grupo muscular</label>
                  <select
                    value={primaryMuscle}
                    onChange={(e) =>
                      setPrimaryMuscle(e.target.value as MuscleGroup)
                    }
                    className={FIELD_INPUT_CLASS}
                  >
                    {visibleMuscles.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={FIELD_LABEL_CLASS}>Categoría</label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as ExerciseCategory)
                    }
                    className={FIELD_INPUT_CLASS}
                  >
                    {visibleCategories.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={FIELD_LABEL_CLASS}>Tipo de carga</label>
                  <select
                    value={defaultMetricType}
                    onChange={(e) =>
                      setDefaultMetricType(
                        e.target.value as ExerciseMetricType
                      )
                    }
                    className={FIELD_INPUT_CLASS}
                  >
                    {visibleMetricTypes.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </FormSection>

            <FormSection
              title="2. Equipamiento y ejecución"
              description="Pesos libres, movilidad, funcional y bandas (sin máquinas ni poleas)."
            >
              <div className="flex flex-wrap gap-1.5">
                {visibleEquipment.map((opt) => {
                  const k = opt.key as EquipmentType;
                  const label = opt.label;
                  const active = selectedEquipment.includes(k);
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => toggleEquipment(k)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                        active
                          ? "border-brand-accent bg-brand-accent/15 text-foreground"
                          : "border-border bg-secondary/30 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setUnilateral((v) => !v)}
                className="w-full flex items-center justify-between rounded-xl border border-border bg-secondary/35 px-4 py-2.5 text-left hover:bg-secondary/60 transition-colors"
              >
                <span className="text-xs font-semibold">
                  Ejercicio unilateral (izquierda / derecha)
                </span>
                <span
                  className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                    unilateral
                      ? "bg-brand-accent"
                      : "bg-secondary border border-border"
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full transition-transform ${
                      unilateral
                        ? "translate-x-4 bg-brand-accent-fg"
                        : "translate-x-0 bg-muted-foreground"
                    }`}
                  />
                </span>
              </button>

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Instrucciones paso a paso
                </label>
                <textarea
                  rows={3}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Describí la postura inicial, ejecución y respiración..."
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Clave técnica / cue (opcional)
                </label>
                <input
                  value={technicalCues}
                  onChange={(e) => setTechnicalCues(e.target.value)}
                  placeholder="Ej. Rodilla alineada con el pie, torso firme"
                  className={FIELD_INPUT_CLASS}
                />
              </div>
            </FormSection>

            <FormSection
              title="3. Video de YouTube o Foto demostrativa"
              description="Puedes agregar un video de YouTube (no listado o normal), una foto por URL, o ambos. Si lo dejas vacío se mostrará el logo de tu marca."
            >
              <div>
                <label className={FIELD_LABEL_CLASS}>URL de YouTube (opcional)</label>
                <input
                  type="url"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="https://youtu.be/..."
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  URL de foto / imagen demostrativa (opcional)
                </label>
                <input
                  type="url"
                  value={fallbackMediaUrl}
                  onChange={(e) => setFallbackMediaUrl(e.target.value)}
                  placeholder="https://.../foto-ejercicio.jpg"
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              {youtubeUrl.trim() && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={FIELD_LABEL_CLASS}>Inicio (seg)</label>
                    <input
                      type="number"
                      min={0}
                      value={youtubeStartSec}
                      onChange={(e) => setYoutubeStartSec(e.target.value)}
                      placeholder="Opcional"
                      className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                    />
                  </div>
                  <div>
                    <label className={FIELD_LABEL_CLASS}>Fin (seg)</label>
                    <input
                      type="number"
                      min={0}
                      value={youtubeEndSec}
                      onChange={(e) => setYoutubeEndSec(e.target.value)}
                      placeholder="Opcional"
                      className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                    />
                  </div>
                </div>
              )}

              <YouTubeFacade
                videoId={liveVideoId}
                title={name || "Previsualización"}
                startSec={youtubeStartSec ? Number(youtubeStartSec) : null}
                endSec={youtubeEndSec ? Number(youtubeEndSec) : null}
                fallbackMediaUrl={fallbackMediaUrl.trim() || null}
              />
            </FormSection>

            {items.length > 0 && (
              <FormSection
                title="4. Alternativas aprobadas (opcional)"
                description="El alumno podrá sustituir por una de estas opciones si no tiene el elemento."
              >
                <div className="max-h-36 overflow-y-auto rounded-xl border border-border bg-secondary/25 p-2.5 space-y-1.5">
                  {items
                    .filter((it) => it.id !== editing?.id)
                    .map((cand) => (
                      <label
                        key={cand.id}
                        className="flex items-center gap-2.5 text-xs py-1 px-1.5 rounded-lg hover:bg-secondary/50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={alternativeIds.includes(cand.id)}
                          onChange={() => toggleAlternative(cand.id)}
                        />
                        <span className="truncate">{cand.name}</span>
                      </label>
                    ))}
                </div>
              </FormSection>
            )}

            {formError && (
              <p className="text-xs text-destructive border-l-2 border-destructive pl-3 py-1">
                {formError}
              </p>
            )}
          </form>
        </FormDrawer>

        {/* Filter Bar (Search + collapsible Filtros on mobile so exercises show immediately; full 5-col bar on desktop) */}
        <div className="shrink-0 space-y-2 lg:space-y-0 lg:grid lg:grid-cols-5 lg:gap-2.5">
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={q}
              onChange={(e) => {
                const val = e.target.value;
                applyFilterChange(() => setQ(val));
              }}
              placeholder="Buscar ejercicio..."
              className="flex-1 min-w-0 rounded-xl border border-input bg-card px-3 py-1.5 sm:py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => setShowMobileFilters((v) => !v)}
              className={`lg:hidden inline-flex items-center gap-1.5 rounded-xl border px-3 h-10 text-xs font-semibold shrink-0 transition-colors ${
                showMobileFilters || activeFilterCount > 0
                  ? "border-brand-accent bg-brand-accent/15 text-foreground"
                  : "border-input bg-card text-muted-foreground"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filtros</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg px-1 text-[10px] font-black tabular-metrics">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          <div
            className={`${
              showMobileFilters ? "grid" : "hidden"
            } lg:contents grid-cols-2 gap-2`}
          >
            <select
              value={muscle}
              onChange={(e) => {
                const val = e.target.value as MuscleGroup | "";
                applyFilterChange(() => setMuscle(val));
              }}
              className="rounded-xl border border-input bg-card px-2.5 py-1.5 sm:py-2 text-xs min-w-0"
            >
              <option value="">Músculos</option>
              {visibleMuscles.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={equipment}
              onChange={(e) => {
                const val = e.target.value as EquipmentType | "";
                applyFilterChange(() => setEquipment(val));
              }}
              className="rounded-xl border border-input bg-card px-2.5 py-1.5 sm:py-2 text-xs min-w-0"
            >
              <option value="">Equipamiento</option>
              {visibleEquipment.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={metricType}
              onChange={(e) => {
                const val = e.target.value as ExerciseMetricType | "";
                applyFilterChange(() => setMetricType(val));
              }}
              className="rounded-xl border border-input bg-card px-2.5 py-1.5 sm:py-2 text-xs min-w-0"
            >
              <option value="">Tipo de carga</option>
              {visibleMetricTypes.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={scopeFilter}
              onChange={(e) => {
                const val = e.target.value as "all" | "global" | "personal";
                applyFilterChange(() => setScopeFilter(val));
              }}
              className="rounded-xl border border-input bg-card px-2.5 py-1.5 sm:py-2 text-xs min-w-0"
            >
              <option value="all">Origen: Todos</option>
              <option value="global">Solo Global</option>
              <option value="personal">Solo Personal</option>
            </select>
          </div>
        </div>

        {/* Scrollable Content Region (keeps header, filters & pagination fixed) */}
        <div
          ref={scrollContainerRef}
          className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1"
        >
        {/* Visual Card Grid with inline previews */}
        {loading ? (
          viewMode === "list" ? (
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <ListCardSkeleton rows={pageLimit} />
            </div>
          ) : (
            <ExerciseGridSkeleton count={pageLimit} />
          )
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-2">
            <p className="text-sm text-muted-foreground">
              No se encontraron ejercicios con los filtros seleccionados.
            </p>
          </div>
        ) : viewMode === "list" ? (
          <div className="rounded-2xl border border-border bg-card divide-y divide-border overflow-hidden">
            {items.map((ex) => {
              const canEdit =
                ex.scope === "personal"
                  ? ex.ownerCoachId === profile?.uid
                  : isMaster;
              const thumbUrl = ex.youtubeVideoId
                ? getYouTubeThumbnailUrl(ex.youtubeVideoId)
                : ex.fallbackMediaUrl;

              return (
                <div
                  key={ex.id}
                  className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-secondary/20 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-16 h-11 rounded-lg overflow-hidden bg-secondary shrink-0">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={ex.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <BrandMediaPlaceholder compact />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-brand-accent truncate">
                        {muscleLabel(ex.primaryMuscle)} ·{" "}
                        {metricLabel(ex.defaultMetricType)}
                      </div>
                      <div className="text-sm font-bold truncate">{ex.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {ex.equipment.map((e) => equipmentLabel(e)).join(", ")}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 shrink-0 sm:w-80">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPreviewExercise(ex)}
                      className="text-xs h-8 px-2"
                    >
                      Ver
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleClone(ex)}
                      className="text-xs h-8 px-2"
                    >
                      Clonar
                    </Button>
                    {canEdit ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditForm(ex)}
                        className="text-xs h-8 px-2"
                      >
                        Editar
                      </Button>
                    ) : (
                      <span />
                    )}
                    {canEdit ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleArchive(ex)}
                        className="text-xs h-8 px-2 text-muted-foreground hover:text-destructive"
                      >
                        Archivar
                      </Button>
                    ) : (
                      <span />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((ex) => {
              const canEdit =
                ex.scope === "personal"
                  ? ex.ownerCoachId === profile?.uid
                  : isMaster;
              const thumbUrl = ex.youtubeVideoId
                ? getYouTubeThumbnailUrl(ex.youtubeVideoId)
                : ex.fallbackMediaUrl;

              return (
                <article
                  key={ex.id}
                  className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col"
                >
                  {/* Visual Preview Area */}
                  <button
                    type="button"
                    onClick={() => setPreviewExercise(ex)}
                    className="group relative aspect-[16/8.2] w-full bg-secondary/40 overflow-hidden text-left border-b border-border"
                  >
                    {thumbUrl ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={thumbUrl}
                          alt={ex.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        {ex.youtubeVideoId && (
                          <span className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover:bg-black/15 transition-colors">
                            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg shadow-md">
                              <Play className="h-4 w-4 fill-current ml-0.5" />
                            </span>
                          </span>
                        )}
                      </>
                    ) : (
                      <BrandMediaPlaceholder />
                    )}
                  </button>

                  {/* Card Metadata & Actions */}
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted-foreground">
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              ex.scope === "global"
                                ? "var(--brand-accent)"
                                : "var(--brand-complementary)",
                          }}
                        />
                        <span className="truncate">
                          {muscleLabel(ex.primaryMuscle)} ·{" "}
                          {metricLabel(ex.defaultMetricType)}
                        </span>
                      </div>

                      <h2 className="text-sm font-bold leading-snug line-clamp-1">
                        {ex.name}
                      </h2>

                      <p className="text-xs text-muted-foreground line-clamp-1 leading-relaxed">
                        {ex.technicalCues || ex.instructions}
                      </p>

                      <div className="text-xs text-muted-foreground/80 pt-1">
                        {ex.equipment.map((e) => equipmentLabel(e)).join(" · ")}
                      </div>
                    </div>

                    <div
                      className="grid gap-1.5 pt-3 border-t border-border text-xs"
                      style={{
                        gridTemplateColumns: `repeat(${
                          1 + (ex.scope === "global" ? 1 : 0) + (canEdit ? 2 : 0)
                        }, minmax(0, 1fr))`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewExercise(ex)}
                        className="inline-flex h-8 w-full items-center justify-center rounded-lg border border-border bg-secondary/40 px-2 font-semibold text-foreground hover:border-brand-accent hover:text-brand-accent transition-colors whitespace-nowrap"
                      >
                        Ver
                      </button>

                      {ex.scope === "global" && (
                        <button
                          type="button"
                          onClick={() => handleClone(ex)}
                          className="inline-flex h-8 w-full items-center justify-center rounded-lg border border-border px-2 font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors whitespace-nowrap"
                        >
                          Clonar
                        </button>
                      )}
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(ex)}
                            className="inline-flex h-8 w-full items-center justify-center rounded-lg border border-border px-2 font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors whitespace-nowrap"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleArchive(ex)}
                            className="inline-flex h-8 w-full items-center justify-center rounded-lg border border-border px-2 font-medium text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-colors whitespace-nowrap"
                          >
                            Archivar
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="shrink-0 flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-border text-xs text-muted-foreground">
            <span className="tabular-metrics">
              Mostrando página {page} de {totalPages} · {total} ejercicios en
              total
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => goToPage(Math.max(1, page - 1))}
              >
                Anterior
              </Button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .slice(Math.max(0, page - 3), Math.min(totalPages, page + 2))
                .map((pNum) => (
                  <Button
                    key={pNum}
                    variant={pNum === page ? "default" : "outline"}
                    size="sm"
                    disabled={loading}
                    onClick={() => goToPage(pNum)}
                    className="w-8 px-0 tabular-metrics"
                  >
                    {pNum}
                  </Button>
                ))}
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages || loading}
                onClick={() => goToPage(Math.min(totalPages, page + 1))}
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}

        {/* Detail / Video Modal */}
        {previewExercise && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 px-4 sm:px-6 backdrop-blur-sm"
            style={{
              paddingTop: "calc(env(safe-area-inset-top) + 1rem)",
              paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)",
            }}
            onClick={() => setPreviewExercise(null)}
          >
            <div
              className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 sm:p-6 pb-8 space-y-4 max-h-full overflow-y-auto shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs uppercase tracking-widest text-muted-foreground">
                    {muscleLabel(previewExercise.primaryMuscle)} ·{" "}
                    {categoryLabel(previewExercise.category)}
                  </div>
                  <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight mt-0.5">
                    {previewExercise.name}
                  </h2>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewExercise(null)}
                >
                  Cerrar
                </Button>
              </div>

              <YouTubeFacade
                videoId={previewExercise.youtubeVideoId}
                title={previewExercise.name}
                startSec={previewExercise.youtubeStartSec}
                endSec={previewExercise.youtubeEndSec}
                fallbackMediaUrl={previewExercise.fallbackMediaUrl}
              />

              {previewExercise.instructions && (
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Ejecución paso a paso
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {previewExercise.instructions}
                  </p>
                </div>
              )}

              {previewExercise.technicalCues && (
                <div className="border-l-2 border-brand-accent pl-3 py-1 text-xs">
                  <strong>Clave técnica:</strong> {previewExercise.technicalCues}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
