"use client";

import { useCallback, useEffect, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  List,
  Pencil,
  Play,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import {
  TacticalBoardAssignModal,
  TacticalFolderModal,
  type SimpleClientOption,
} from "@/components/tactical/TacticalAssignModals";
import { TacticalBoardCanvas } from "@/components/tactical/TacticalBoardCanvas";
import { TacticalBoardThumbnail } from "@/components/tactical/TacticalBoardThumbnail";
import { TacticalBoardViewerModal } from "@/components/tactical/TacticalBoardViewerModal";
import { BackButton } from "@/components/ui/BackButton";
import { Button } from "@/components/ui/button";
import { ExerciseGridSkeleton } from "@/components/ui/Skeletons";
import { useToast } from "@/components/ui/ToastProvider";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  SPORT_CONFIG,
  TACTICAL_SPORT_LIST,
  buildNextStepFromArrows,
  createInitialTacticalStep,
  type PitchType,
  type TacticalBoardDoc,
  type TacticalFolderDoc,
  type TacticalSport,
  type TacticalStep,
} from "@/types/tactical";

export default function CoachTacticalBoardsPage() {
  const { profile } = useAuth();
  const toast = useToast();
  const [boards, setBoards] = useState<TacticalBoardDoc[]>([]);
  const [folders, setFolders] = useState<TacticalFolderDoc[]>([]);
  const [clients, setClients] = useState<SimpleClientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const [sportFilter, setSportFilter] = useState<TacticalSport | "all">("all");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [viewingBoard, setViewingBoard] = useState<TacticalBoardDoc | null>(
    null
  );

  // Folder / assignment modal state
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<TacticalFolderDoc | null>(
    null
  );
  const [assigningBoard, setAssigningBoard] =
    useState<TacticalBoardDoc | null>(null);
  const [savingAssignment, setSavingAssignment] = useState(false);

  // Editor state
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [freeMode, setFreeMode] = useState(false);
  const [sport, setSport] = useState<TacticalSport>("football");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [pitchType, setPitchType] = useState<PitchType>("full");
  const [steps, setSteps] = useState<TacticalStep[]>([
    createInitialTacticalStep(1, "football"),
  ]);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [saving, setSaving] = useState(false);

  const triggerReload = useCallback(() => setReloadTick((n) => n + 1), []);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    async function load() {
      try {
        const db = getFirebaseDb();
        const isMaster = profile!.role === "master";
        const boardsQ = isMaster
          ? query(collection(db, "tacticalBoards"))
          : query(
              collection(db, "tacticalBoards"),
              where("coachId", "==", profile!.uid)
            );
        const foldersQ = isMaster
          ? query(collection(db, "tacticalFolders"))
          : query(
              collection(db, "tacticalFolders"),
              where("coachId", "==", profile!.uid)
            );
        const clientsQ = isMaster
          ? query(collection(db, "users"), where("role", "==", "client"))
          : query(
              collection(db, "users"),
              where("role", "==", "client"),
              where("coachId", "==", profile!.uid)
            );

        const [boardsRes, foldersRes, clientsRes] = await Promise.allSettled([
          getDocs(boardsQ),
          getDocs(foldersQ),
          getDocs(clientsQ),
        ]);

        if (!cancelled) {
          if (boardsRes.status === "fulfilled") {
            const list = boardsRes.value.docs.map(
              (d) => ({ ...(d.data() as TacticalBoardDoc), id: d.id })
            );
            list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            setBoards(list);
          } else {
            toast.error("No se pudieron cargar las pizarras.");
          }

          if (foldersRes.status === "fulfilled") {
            const fList = foldersRes.value.docs.map(
              (d) => ({ ...(d.data() as TacticalFolderDoc), id: d.id })
            );
            fList.sort((a, b) => a.name.localeCompare(b.name));
            setFolders(fList);
          } else {
            console.warn(
              "[CoachTacticalBoardsPage] tacticalFolders unavailable (deploy firestore.rules):",
              foldersRes.reason
            );
            setFolders([]);
          }

          if (clientsRes.status === "fulfilled") {
            const cList = clientsRes.value.docs.map((d) => {
              const data = d.data() as {
                firstName?: string;
                lastName?: string;
                email?: string;
                active?: boolean;
              };
              return {
                uid: d.id,
                firstName: data.firstName ?? "",
                lastName: data.lastName ?? "",
                email: data.email ?? "",
                active: data.active !== false,
              };
            });
            setClients(
              cList
                .filter((c) => c.active)
                .sort((a, b) =>
                  `${a.firstName} ${a.lastName}`.localeCompare(
                    `${b.firstName} ${b.lastName}`
                  )
                )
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, reloadTick]);

  function handleSportChange(nextSport: TacticalSport) {
    setSport(nextSport);
    const isUntouchedSingleStep =
      !editingBoardId &&
      steps.length === 1 &&
      steps[0].arrows.length === 0 &&
      steps[0].freehandPaths.length === 0 &&
      steps[0].labels.length === 0;
    if (isUntouchedSingleStep) {
      setSteps([createInitialTacticalStep(1, nextSport)]);
      setActiveStepIndex(0);
    }
  }

  function startNewBoard() {
    const initialSport: TacticalSport =
      sportFilter !== "all" ? sportFilter : "football";
    setEditingBoardId(null);
    setSport(initialSport);
    setTitle("");
    setDescription("");
    setPitchType("full");
    setSteps([createInitialTacticalStep(1, initialSport)]);
    setActiveStepIndex(0);
    setIsEditing(true);
  }

  function openBoard(board: TacticalBoardDoc) {
    const boardSport: TacticalSport = board.sport ?? "football";
    setEditingBoardId(board.id);
    setSport(boardSport);
    setTitle(board.title);
    setDescription(board.description);
    setPitchType(board.pitchType);
    setSteps(
      board.steps.length > 0
        ? board.steps
        : [createInitialTacticalStep(1, boardSport)]
    );
    setActiveStepIndex(0);
    setIsEditing(true);
  }

  function handleAddStep() {
    const prev = steps[activeStepIndex] ?? steps[steps.length - 1];
    // Automatically advances anchored players & ball to the endpoints of arrows drawn in `prev`!
    const nextStep = buildNextStepFromArrows(prev, steps.length + 1);
    const nextSteps = [...steps, nextStep];
    setSteps(nextSteps);
    setActiveStepIndex(nextSteps.length - 1);
  }

  function handleDeleteCurrentStep() {
    if (steps.length <= 1) return;
    const next = steps.filter((_, idx) => idx !== activeStepIndex);
    setSteps(next);
    setActiveStepIndex(Math.max(0, activeStepIndex - 1));
  }

  function updateStepMeta(field: "title" | "coachNote", value: string) {
    setSteps((prev) =>
      prev.map((s, idx) =>
        idx === activeStepIndex ? { ...s, [field]: value } : s
      )
    );
  }

  async function handleSaveBoard(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !title.trim()) return;
    setSaving(true);
    try {
      const db = getFirebaseDb();
      const nowIso = new Date().toISOString();
      const ref = editingBoardId
        ? doc(db, "tacticalBoards", editingBoardId)
        : doc(collection(db, "tacticalBoards"));

      const existingBoard = editingBoardId
        ? boards.find((b) => b.id === editingBoardId)
        : undefined;
      const payload: TacticalBoardDoc = {
        id: ref.id,
        coachId: profile.uid,
        sport,
        title: title.trim(),
        description: description.trim(),
        pitchType,
        durationPerStepMs: 1400,
        steps,
        ...(existingBoard?.assignedClientIds
          ? { assignedClientIds: existingBoard.assignedClientIds }
          : {}),
        createdAt: existingBoard?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      // Strip any optional `undefined` keys (e.g. piece.label or arrow.sourcePieceId)
      // because Firestore rejects `undefined` values inside nested arrays/objects.
      const cleanPayload = JSON.parse(JSON.stringify(payload)) as TacticalBoardDoc;
      await setDoc(ref, cleanPayload);
      setEditingBoardId(ref.id);
      toast.success("Pizarra táctica guardada.");
      triggerReload();
    } catch {
      toast.error("No se pudo guardar la pizarra táctica.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveFolder(data: {
    id?: string;
    name: string;
    description: string;
    sport?: TacticalSport;
    boardIds: string[];
    assignedClientIds: string[];
  }) {
    if (!profile) return;
    setSavingAssignment(true);
    try {
      const db = getFirebaseDb();
      const nowIso = new Date().toISOString();
      const ref = data.id
        ? doc(db, "tacticalFolders", data.id)
        : doc(collection(db, "tacticalFolders"));
      const existing = data.id
        ? folders.find((f) => f.id === data.id)
        : undefined;
      const payload: TacticalFolderDoc = {
        id: ref.id,
        coachId: existing?.coachId || profile.uid,
        name: data.name,
        description: data.description || undefined,
        sport: data.sport,
        boardIds: data.boardIds,
        assignedClientIds: data.assignedClientIds,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      const cleanPayload = JSON.parse(JSON.stringify(payload)) as TacticalFolderDoc;
      await setDoc(ref, cleanPayload);
      setFolderModalOpen(false);
      setEditingFolder(null);
      toast.success(data.id ? "Carpeta actualizada." : "Carpeta creada.");
      triggerReload();
    } catch {
      toast.error("No se pudo guardar la carpeta.");
    } finally {
      setSavingAssignment(false);
    }
  }

  async function handleDeleteFolder(folderId: string) {
    try {
      await deleteDoc(doc(getFirebaseDb(), "tacticalFolders", folderId));
      toast.info("Carpeta eliminada.");
      triggerReload();
    } catch {
      toast.error("No se pudo eliminar la carpeta.");
    }
  }

  async function handleSaveBoardAssignment(payload: {
    assignedClientIds: string[];
    folderIds: string[];
  }) {
    if (!assigningBoard || !profile) return;
    setSavingAssignment(true);
    try {
      const db = getFirebaseDb();
      const nowIso = new Date().toISOString();

      await updateDoc(doc(db, "tacticalBoards", assigningBoard.id), {
        assignedClientIds: payload.assignedClientIds,
        updatedAt: nowIso,
      });

      const folderUpdates = folders.map(async (f) => {
        const hasBoard = (f.boardIds ?? []).includes(assigningBoard.id);
        const shouldHave = payload.folderIds.includes(f.id);
        if (hasBoard === shouldHave) return;
        const nextBoardIds = shouldHave
          ? [...(f.boardIds ?? []), assigningBoard.id]
          : (f.boardIds ?? []).filter((id) => id !== assigningBoard.id);
        await updateDoc(doc(db, "tacticalFolders", f.id), {
          boardIds: nextBoardIds,
          updatedAt: nowIso,
        });
      });

      await Promise.all(folderUpdates);
      setAssigningBoard(null);
      toast.success("Asignación actualizada.");
      triggerReload();
    } catch {
      toast.error("No se pudo actualizar la asignación.");
    } finally {
      setSavingAssignment(false);
    }
  }

  async function handleDeleteBoard(boardId: string) {
    await deleteDoc(doc(getFirebaseDb(), "tacticalBoards", boardId));
    if (editingBoardId === boardId) {
      setIsEditing(false);
    }
    toast.info("Pizarra eliminada.");
    triggerReload();
  }

  const activeStep = steps[activeStepIndex] ?? steps[0];

  return (
    <AppShell allowedRoles={["master", "coach"]} fullWidth={isEditing || freeMode}>
      <div
        className={
          freeMode
            ? "space-y-2.5 sm:space-y-3 tactical-landscape-fit"
            : isEditing
            ? "space-y-3 sm:space-y-3.5 tactical-landscape-fit"
            : "space-y-4 sm:space-y-6"
        }
      >
        {freeMode ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <BackButton
                label="Volver"
                onClick={() => {
                  setIsEditing(false);
                  setFreeMode(false);
                }}
              />
              <span className="hidden sm:inline-block h-4 w-px bg-border" />
              <span className="text-xs font-bold uppercase tracking-wider text-brand-accent whitespace-nowrap">
                Pizarra en vivo
              </span>
              <select
                value={sport}
                onChange={(e) =>
                  handleSportChange(e.target.value as TacticalSport)
                }
                aria-label="Deporte"
                className="h-8 rounded-lg border border-input bg-secondary px-2.5 text-xs font-semibold"
              >
                {TACTICAL_SPORT_LIST.map((sp) => (
                  <option key={sp} value={sp}>
                    {SPORT_CONFIG[sp].name}
                  </option>
                ))}
              </select>
              <select
                value={pitchType}
                onChange={(e) => setPitchType(e.target.value as PitchType)}
                aria-label="Superficie"
                className="h-8 rounded-lg border border-input bg-secondary px-2.5 text-xs font-medium"
              >
                <option value="full">
                  {SPORT_CONFIG[sport].fullCourtLabel}
                </option>
                <option value="half">
                  {SPORT_CONFIG[sport].halfCourtLabel}
                </option>
              </select>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setFreeMode(false);
                setIsEditing(true);
              }}
              className="rounded-full h-8 text-xs font-semibold px-3.5"
            >
              Guardar como jugada
            </Button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-1.5">
                {isEditing && (
                  <BackButton
                    label="Volver a pizarras"
                    onClick={() => {
                      setIsEditing(false);
                      setFreeMode(false);
                    }}
                  />
                )}
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
                  PIZARRAS
                  <span className="hidden sm:inline"> TÁCTICAS</span>
                </h1>
              </div>

              {!isEditing && (
                <Button
                  size="sm"
                  onClick={startNewBoard}
                  className="sm:hidden rounded-full font-bold uppercase tracking-wider px-3.5 h-8 text-[11px] shrink-0"
                >
                  + Nueva
                </Button>
              )}
            </div>

            {!isEditing && (
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingFolder(null);
                    setFolderModalOpen(true);
                  }}
                  className="rounded-full font-bold uppercase tracking-wider px-3 sm:px-4 h-8 sm:h-10 text-[11px] sm:text-xs gap-1.5 justify-center"
                >
                  <FolderPlus className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                  <span className="truncate">Carpeta</span>
                </Button>
                <Button
                  data-tour="free-board-btn"
                  variant="outline"
                  onClick={() => {
                    const initialSport: TacticalSport =
                      sportFilter !== "all" ? sportFilter : "football";
                    setEditingBoardId(null);
                    setSport(initialSport);
                    setTitle("");
                    setDescription("");
                    setPitchType("full");
                    setSteps([createInitialTacticalStep(1, initialSport)]);
                    setActiveStepIndex(0);
                    setFreeMode(true);
                  }}
                  className="rounded-full font-bold uppercase tracking-wider px-3 sm:px-5 h-8 sm:h-10 text-[11px] sm:text-xs justify-center"
                >
                  <span className="sm:hidden truncate">En cancha</span>
                  <span className="hidden sm:inline">Pizarra libre (en cancha)</span>
                </Button>
                <Button
                  data-tour="new-board-btn"
                  onClick={startNewBoard}
                  className="hidden sm:inline-flex rounded-full font-bold uppercase tracking-wider px-5 h-10"
                >
                  + Nueva pizarra
                </Button>
              </div>
            )}
          </div>
        )}

        {freeMode ? (
          <TacticalBoardCanvas
            sport={sport}
            pitchType={pitchType}
            steps={steps}
            activeStepIndex={activeStepIndex}
            editable={true}
            onStepsChange={setSteps}
            onActiveStepChange={setActiveStepIndex}
          />
        ) : isEditing ? (
          <form onSubmit={handleSaveBoard} className="space-y-3.5">
            <div className="rounded-2xl border border-border bg-card p-3 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-2.5">
              <div className="md:col-span-4 space-y-0.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Título *
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Salida bajo presión"
                  className="w-full h-9 rounded-lg border border-input bg-secondary/50 px-3 text-sm"
                />
              </div>

              <div className="md:col-span-4 space-y-0.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Descripción breve
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Objetivo táctico"
                  className="w-full h-9 rounded-lg border border-input bg-secondary/50 px-3 text-sm"
                />
              </div>

              <div className="md:col-span-2 space-y-0.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Deporte
                </label>
                <select
                  value={sport}
                  onChange={(e) =>
                    handleSportChange(e.target.value as TacticalSport)
                  }
                  className="w-full h-9 rounded-lg border border-input bg-secondary px-2.5 text-xs font-medium"
                >
                  {TACTICAL_SPORT_LIST.map((sp) => (
                    <option key={sp} value={sp}>
                      {SPORT_CONFIG[sp].name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2 space-y-0.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Superficie
                </label>
                <select
                  value={pitchType}
                  onChange={(e) => setPitchType(e.target.value as PitchType)}
                  className="w-full h-9 rounded-lg border border-input bg-secondary px-2.5 text-xs font-medium"
                >
                  <option value="full">
                    {SPORT_CONFIG[sport].fullCourtLabel}
                  </option>
                  <option value="half">
                    {SPORT_CONFIG[sport].halfCourtLabel}
                  </option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
              {/* Interactive Pitch Studio */}
              <div className="xl:col-span-9 min-w-0">
                <TacticalBoardCanvas
                  sport={sport}
                  pitchType={pitchType}
                  steps={steps}
                  editable
                  activeStepIndex={activeStepIndex}
                  onActiveStepChange={setActiveStepIndex}
                  onStepsChange={setSteps}
                />
              </div>

              {/* Right Column: Steps / Slides & Notes */}
              <div className="xl:col-span-3 rounded-2xl border border-border bg-card p-3.5 space-y-3 h-fit">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Diapositivas ({steps.length})
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAddStep}
                    className="text-xs"
                  >
                    + Agregar paso
                  </Button>
                </div>

                <p className="text-xs text-muted-foreground leading-relaxed">
                  Dibuja flechas desde un jugador o la pelota (desplazamiento,
                  conducción, pase o disparo): al pulsar{" "}
                  <strong>+ Agregar paso</strong>, los jugadores y el balón ya
                  aparecen ubicados en el destino de cada flecha listos para
                  animar.
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {steps.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveStepIndex(idx)}
                      className="px-3 py-1.5 rounded-lg border text-xs font-semibold tabular-metrics transition-colors"
                      style={{
                        borderColor:
                          idx === activeStepIndex
                            ? "var(--brand-accent)"
                            : "var(--border)",
                        color:
                          idx === activeStepIndex
                            ? "var(--brand-accent)"
                            : "var(--muted-foreground)",
                      }}
                    >
                      Paso {idx + 1}
                    </button>
                  ))}
                </div>

                <div className="space-y-3 pt-2 border-t border-border">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Título del paso {activeStepIndex + 1}
                    </label>
                    <input
                      value={activeStep.title}
                      onChange={(e) => updateStepMeta("title", e.target.value)}
                      className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Indicación táctica del paso
                    </label>
                    <textarea
                      rows={3}
                      value={activeStep.coachNote}
                      onChange={(e) =>
                        updateStepMeta("coachNote", e.target.value)
                      }
                      placeholder="Ej. El 10 fija al central y libera el carril exterior para el 7."
                      className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                    />
                  </div>

                  {steps.length > 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleDeleteCurrentStep}
                      className="text-xs text-destructive"
                    >
                      Eliminar paso actual
                    </Button>
                  )}
                </div>

                <div className="pt-3 border-t border-border space-y-2">
                  <Button
                    type="submit"
                    disabled={saving}
                    className="w-full rounded-full font-bold uppercase tracking-wider h-10"
                  >
                    {saving ? "Guardando..." : "Guardar pizarra"}
                  </Button>
                </div>
              </div>
            </div>
          </form>
        ) : loading ? (
          <ExerciseGridSkeleton count={3} />
        ) : boards.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-3">
            <p className="text-sm text-muted-foreground">
              Todavía no creaste ninguna pizarra táctica.
            </p>
            <Button
              onClick={startNewBoard}
              className="rounded-full font-bold uppercase tracking-wider px-5"
            >
              Crear primera pizarra
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Search + Folder Selector + Sport Filter + View Toggle Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
                <div className="relative flex-1 sm:max-w-xs min-w-0">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar pizarra o jugada..."
                    className="w-full h-9 rounded-xl border border-input bg-card pl-9 pr-8 text-sm"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {folders.length > 0 && (() => {
                  const selectedFolder = selectedFolderId
                    ? folders.find((f) => f.id === selectedFolderId) ?? null
                    : null;
                  const canManageSelected =
                    selectedFolder && selectedFolder.coachId === profile?.uid;
                  return (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="relative flex-1 sm:flex-none sm:w-56">
                        <FolderOpen className="h-3.5 w-3.5 text-brand-accent absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          value={selectedFolderId ?? ""}
                          onChange={(e) =>
                            setSelectedFolderId(e.target.value || null)
                          }
                          aria-label="Filtrar por carpeta"
                          className="w-full h-9 rounded-xl border border-input bg-card pl-9 pr-7 text-xs font-semibold text-foreground cursor-pointer"
                        >
                          <option value="">
                            Todas las carpetas ({boards.length})
                          </option>
                          {folders.map((folder) => {
                            const playCount = folder.boardIds?.length ?? 0;
                            const clientCount =
                              folder.assignedClientIds?.length ?? 0;
                            return (
                              <option key={folder.id} value={folder.id}>
                                {folder.name} ({playCount} · {clientCount} al.)
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      {canManageSelected && (
                        <>
                          <button
                            type="button"
                            title={`Editar o asignar carpeta "${selectedFolder.name}"`}
                            aria-label={`Editar carpeta ${selectedFolder.name}`}
                            onClick={() => {
                              setEditingFolder(selectedFolder);
                              setFolderModalOpen(true);
                            }}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title={`Eliminar carpeta "${selectedFolder.name}"`}
                            aria-label={`Eliminar carpeta ${selectedFolder.name}`}
                            onClick={() =>
                              void handleDeleteFolder(selectedFolder.id)
                            }
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {(["all", ...TACTICAL_SPORT_LIST] as const).map((sp) => {
                    const active = sportFilter === sp;
                    const label =
                      sp === "all" ? "Todos" : SPORT_CONFIG[sp].shortName;
                    return (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setSportFilter(sp)}
                        className="rounded-full px-3 py-1 text-xs font-semibold shrink-0 border transition-colors"
                        style={{
                          backgroundColor: active
                            ? "var(--brand-accent)"
                            : "var(--card)",
                          color: active
                            ? "var(--brand-accent-fg)"
                            : "var(--muted-foreground)",
                          borderColor: active
                            ? "var(--brand-accent)"
                            : "var(--border)",
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center rounded-xl border border-border bg-card p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewMode("grid")}
                    title="Vista tarjetas"
                    aria-label="Vista tarjetas"
                    className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                      viewMode === "grid"
                        ? "bg-brand-accent text-brand-accent-fg"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    title="Vista lista"
                    aria-label="Vista lista"
                    className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                      viewMode === "list"
                        ? "bg-brand-accent text-brand-accent-fg"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {(() => {
              const activeFolder = selectedFolderId
                ? folders.find((f) => f.id === selectedFolderId) ?? null
                : null;
              const q = searchQuery.trim().toLowerCase();
              const filteredBoards = boards.filter((b) => {
                if (
                  activeFolder &&
                  !(activeFolder.boardIds ?? []).includes(b.id)
                ) {
                  return false;
                }
                if (
                  sportFilter !== "all" &&
                  (b.sport ?? "football") !== sportFilter
                ) {
                  return false;
                }
                if (q) {
                  const hay = `${b.title} ${b.description ?? ""}`.toLowerCase();
                  if (!hay.includes(q)) return false;
                }
                return true;
              });

              if (filteredBoards.length === 0) {
                const selectedName =
                  sportFilter === "all"
                    ? "este filtro"
                    : SPORT_CONFIG[sportFilter].name;
                return (
                  <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-3">
                    <p className="text-sm text-muted-foreground">
                      No hay pizarras tácticas{" "}
                      {activeFolder
                        ? `en "${activeFolder.name}"`
                        : `para ${selectedName}`}{" "}
                      con estos filtros.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {(sportFilter !== "all" ||
                        selectedFolderId !== null ||
                        searchQuery.trim() !== "") && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setSportFilter("all");
                            setSelectedFolderId(null);
                            setSearchQuery("");
                          }}
                          className="rounded-full text-xs font-semibold px-4"
                        >
                          Limpiar filtros
                        </Button>
                      )}
                      <Button
                        type="button"
                        onClick={startNewBoard}
                        className="rounded-full font-bold uppercase tracking-wider px-5 text-xs"
                      >
                        + Crear pizarra
                        {sportFilter !== "all"
                          ? ` de ${SPORT_CONFIG[sportFilter].shortName}`
                          : ""}
                      </Button>
                    </div>
                  </div>
                );
              }

              if (viewMode === "list") {
                return (
                  <div className="rounded-2xl border border-border bg-card divide-y divide-border overflow-hidden">
                    {filteredBoards.map((board) => {
                      const isOwn = board.coachId === profile?.uid;
                      const bSport = SPORT_CONFIG[board.sport ?? "football"];
                      const directCount = board.assignedClientIds?.length ?? 0;
                      const folderCount = folders.filter((f) =>
                        (f.boardIds ?? []).includes(board.id)
                      ).length;
                      return (
                        <div
                          key={board.id}
                          className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => setViewingBoard(board)}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left"
                          >
                            <div className="w-20 sm:w-24 shrink-0 pointer-events-none">
                              <TacticalBoardThumbnail board={board} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                                <span>
                                  {bSport.shortName} · {board.steps.length} paso(s)
                                </span>
                                {folderCount > 0 && (
                                  <span className="normal-case inline-flex items-center gap-0.5 text-muted-foreground">
                                    · <FolderOpen className="h-3 w-3" /> {folderCount}
                                  </span>
                                )}
                                {directCount > 0 && (
                                  <span className="normal-case inline-flex items-center gap-0.5 text-brand-accent">
                                    · <Users className="h-3 w-3" /> {directCount}
                                  </span>
                                )}
                              </div>
                              <div className="font-bold text-sm truncate">
                                {board.title}
                              </div>
                              {board.description && (
                                <div className="text-xs text-muted-foreground truncate">
                                  {board.description}
                                </div>
                              )}
                            </div>
                          </button>

                          <div className="flex items-center justify-end gap-1 shrink-0">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setViewingBoard(board)}
                              className="h-8 text-xs px-2.5 gap-1"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              Ver
                            </Button>
                            {isOwn && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setAssigningBoard(board)}
                                  title="Asignar a alumnos o carpetas"
                                  className="h-8 text-xs px-2.5 gap-1"
                                >
                                  <Users className="h-3.5 w-3.5" />
                                  <span className="hidden md:inline">Asignar</span>
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openBoard(board)}
                                  title="Editar pizarra"
                                  className="h-8 w-8 p-0"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleDeleteBoard(board.id)}
                                  title="Eliminar pizarra"
                                  className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredBoards.map((board) => {
                    const isOwn = board.coachId === profile?.uid;
                    const bSport = SPORT_CONFIG[board.sport ?? "football"];
                    const directCount = board.assignedClientIds?.length ?? 0;
                    const folderCount = folders.filter((f) =>
                      (f.boardIds ?? []).includes(board.id)
                    ).length;
                    return (
                      <article
                        key={board.id}
                        className="rounded-2xl border border-border bg-card p-3 flex flex-col gap-2.5 hover:border-brand-accent/50 transition-colors"
                      >
                        <TacticalBoardThumbnail
                          board={board}
                          onClick={() => setViewingBoard(board)}
                        />

                        <div className="flex-1 min-w-0 px-0.5 space-y-1">
                          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                            {bSport.name} ·{" "}
                            {board.pitchType === "full"
                              ? bSport.fullCourtLabel
                              : bSport.halfCourtLabel}
                          </div>
                          <button
                            type="button"
                            onClick={() => setViewingBoard(board)}
                            className="text-left font-display text-lg font-extrabold uppercase tracking-tight leading-tight line-clamp-1 hover:text-brand-accent transition-colors"
                          >
                            {board.title}
                          </button>
                          {board.description && (
                            <p className="text-xs text-muted-foreground line-clamp-1">
                              {board.description}
                            </p>
                          )}
                          {(folderCount > 0 || directCount > 0) && (
                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              {folderCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                  <FolderOpen className="h-2.5 w-2.5" />
                                  {folderCount} carpeta{folderCount === 1 ? "" : "s"}
                                </span>
                              )}
                              {directCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-brand-accent/15 px-2 py-0.5 text-[10px] font-semibold text-brand-accent">
                                  <Users className="h-2.5 w-2.5" />
                                  {directCount} alumno{directCount === 1 ? "" : "s"}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {isOwn && (
                          <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-border/70">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setAssigningBoard(board)}
                              className="h-7 text-[11px] px-2.5 gap-1 mr-auto"
                            >
                              <Users className="h-3 w-3" />
                              Asignar
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openBoard(board)}
                              title="Editar pizarra"
                              className="h-7 w-7 p-0"
                            >
                              <Pencil className="h-3 w-3" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleDeleteBoard(board.id)}
                              title="Eliminar pizarra"
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {viewingBoard && (
        <TacticalBoardViewerModal
          board={viewingBoard}
          onClose={() => setViewingBoard(null)}
          onAssign={
            viewingBoard.coachId === profile?.uid
              ? (b) => setAssigningBoard(b)
              : undefined
          }
          onEdit={
            viewingBoard.coachId === profile?.uid
              ? (b) => openBoard(b)
              : undefined
          }
          onDelete={
            viewingBoard.coachId === profile?.uid
              ? (id) => void handleDeleteBoard(id)
              : undefined
          }
        />
      )}

      {folderModalOpen && (
        <TacticalFolderModal
          initial={editingFolder}
          boards={boards}
          clients={clients}
          saving={savingAssignment}
          onClose={() => {
            setFolderModalOpen(false);
            setEditingFolder(null);
          }}
          onSave={handleSaveFolder}
        />
      )}

      {assigningBoard && (
        <TacticalBoardAssignModal
          board={assigningBoard}
          folders={folders}
          clients={clients}
          saving={savingAssignment}
          onClose={() => setAssigningBoard(null)}
          onSave={handleSaveBoardAssignment}
        />
      )}
    </AppShell>
  );
}
