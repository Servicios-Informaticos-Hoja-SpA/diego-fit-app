"use client";

import { useCallback, useEffect, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { TacticalBoardCanvas } from "@/components/tactical/TacticalBoardCanvas";
import { Button } from "@/components/ui/button";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  buildNextStepFromArrows,
  createInitialTacticalStep,
  type PitchType,
  type TacticalBoardDoc,
  type TacticalStep,
} from "@/types/tactical";

export default function CoachTacticalBoardsPage() {
  const { profile } = useAuth();
  const [boards, setBoards] = useState<TacticalBoardDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  // Editor state
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [freeMode, setFreeMode] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [pitchType, setPitchType] = useState<PitchType>("full");
  const [steps, setSteps] = useState<TacticalStep[]>([
    createInitialTacticalStep(1),
  ]);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const triggerReload = useCallback(() => setReloadTick((n) => n + 1), []);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    async function load() {
      try {
        const db = getFirebaseDb();
        const q =
          profile!.role === "master"
            ? query(collection(db, "tacticalBoards"))
            : query(
                collection(db, "tacticalBoards"),
                where("coachId", "==", profile!.uid)
              );
        const snap = await getDocs(q);
        if (!cancelled) {
          const list = snap.docs.map(
            (d) => ({ ...(d.data() as TacticalBoardDoc), id: d.id })
          );
          list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          setBoards(list);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [profile, reloadTick]);

  function startNewBoard() {
    setEditingBoardId(null);
    setTitle("");
    setDescription("");
    setPitchType("full");
    setSteps([createInitialTacticalStep(1)]);
    setActiveStepIndex(0);
    setNotice(null);
    setIsEditing(true);
  }

  function openBoard(board: TacticalBoardDoc) {
    setEditingBoardId(board.id);
    setTitle(board.title);
    setDescription(board.description);
    setPitchType(board.pitchType);
    setSteps(board.steps.length > 0 ? board.steps : [createInitialTacticalStep(1)]);
    setActiveStepIndex(0);
    setNotice(null);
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

      const payload: TacticalBoardDoc = {
        id: ref.id,
        coachId: profile.uid,
        title: title.trim(),
        description: description.trim(),
        pitchType,
        durationPerStepMs: 1400,
        steps,
        createdAt: editingBoardId
          ? boards.find((b) => b.id === editingBoardId)?.createdAt || nowIso
          : nowIso,
        updatedAt: nowIso,
      };

      // Strip any optional `undefined` keys (e.g. piece.label or arrow.sourcePieceId)
      // because Firestore rejects `undefined` values inside nested arrays/objects.
      const cleanPayload = JSON.parse(JSON.stringify(payload)) as TacticalBoardDoc;
      await setDoc(ref, cleanPayload);
      setEditingBoardId(ref.id);
      setNotice("Pizarra táctica guardada.");
      triggerReload();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteBoard(boardId: string) {
    await deleteDoc(doc(getFirebaseDb(), "tacticalBoards", boardId));
    if (editingBoardId === boardId) {
      setIsEditing(false);
    }
    triggerReload();
  }

  const activeStep = steps[activeStepIndex] ?? steps[0];

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
              Cancha completa / media · Diapositivas y animación
            </div>
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight mt-1">
              PIZARRAS TÁCTICAS
            </h1>
          </div>

          <div className="flex flex-wrap gap-2">
            {!isEditing && !freeMode && (
              <Button
                variant="outline"
                onClick={() => {
                  setEditingBoardId(null);
                  setTitle("");
                  setDescription("");
                  setPitchType("full");
                  setSteps([createInitialTacticalStep(1)]);
                  setActiveStepIndex(0);
                  setFreeMode(true);
                }}
                className="rounded-full font-bold uppercase tracking-wider px-5 h-10"
              >
                Pizarra libre (en cancha)
              </Button>
            )}
            <Button
              onClick={() => {
                if (isEditing || freeMode) {
                  setIsEditing(false);
                  setFreeMode(false);
                } else {
                  startNewBoard();
                }
              }}
              className="rounded-full font-bold uppercase tracking-wider px-5 h-10"
            >
              {isEditing || freeMode ? "Volver a galería" : "+ Nueva pizarra"}
            </Button>
          </div>
        </div>

        {freeMode ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-brand-accent">
                  Modo cancha en vivo
                </span>
                <select
                  value={pitchType}
                  onChange={(e) => setPitchType(e.target.value as PitchType)}
                  className="rounded-xl border border-input bg-secondary px-3 py-1.5 text-xs font-medium"
                >
                  <option value="full">Cancha completa</option>
                  <option value="half">Media cancha</option>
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
                className="rounded-full text-xs font-semibold"
              >
                Guardar como jugada
              </Button>
            </div>
            <TacticalBoardCanvas
              pitchType={pitchType}
              steps={steps}
              activeStepIndex={activeStepIndex}
              editable={true}
              onStepsChange={setSteps}
              onActiveStepChange={setActiveStepIndex}
            />
          </div>
        ) : isEditing ? (
          <form onSubmit={handleSaveBoard} className="space-y-5">
            <div className="rounded-2xl border border-border bg-card p-5 grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5 space-y-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Título de la jugada / ejercicio *
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Salida bajo presión + desmarque"
                  className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                />
              </div>

              <div className="md:col-span-4 space-y-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Descripción breve
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Objetivo táctico de la secuencia"
                  className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                />
              </div>

              <div className="md:col-span-3 space-y-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Tipo de cancha
                </label>
                <select
                  value={pitchType}
                  onChange={(e) => setPitchType(e.target.value as PitchType)}
                  className="w-full rounded-xl border border-input bg-secondary px-3 py-2 text-sm"
                >
                  <option value="full">Cancha completa</option>
                  <option value="half">Media cancha</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {/* Interactive Pitch Canvas */}
              <div className="xl:col-span-8">
                <TacticalBoardCanvas
                  pitchType={pitchType}
                  steps={steps}
                  editable
                  activeStepIndex={activeStepIndex}
                  onActiveStepChange={setActiveStepIndex}
                  onStepsChange={setSteps}
                />
              </div>

              {/* Right Column: Steps / Slides & Notes */}
              <div className="xl:col-span-4 rounded-2xl border border-border bg-card p-5 space-y-4 h-fit">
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
                  Dibujá flechas desde un jugador o la pelota (desplazamiento,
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
                  {notice && (
                    <p className="text-xs text-brand-accent">{notice}</p>
                  )}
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
          <div className="rounded-2xl border border-border bg-card p-10 text-center text-xs uppercase tracking-widest text-muted-foreground">
            Cargando pizarras...
          </div>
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {boards.map((board) => {
              const isOwn = board.coachId === profile?.uid;
              return (
                <article
                  key={board.id}
                  className="rounded-2xl border border-border bg-card p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs uppercase tracking-wider text-muted-foreground">
                        {board.pitchType === "full"
                          ? "Cancha completa"
                          : "Media cancha"}{" "}
                        · {board.steps.length} paso(s)
                      </div>
                      <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight mt-0.5">
                        {board.title}
                      </h2>
                      {board.description && (
                        <p className="text-xs text-muted-foreground mt-1">
                          {board.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <TacticalBoardCanvas
                    title={board.title}
                    pitchType={board.pitchType}
                    steps={board.steps}
                    durationPerStepMs={board.durationPerStepMs}
                    editable={false}
                  />

                  {isOwn && (
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openBoard(board)}
                        className="text-xs"
                      >
                        Editar
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDeleteBoard(board.id)}
                        className="text-xs text-muted-foreground hover:text-destructive"
                      >
                        Eliminar
                      </Button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
