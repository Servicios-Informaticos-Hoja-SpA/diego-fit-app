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
import { Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { SessionEditor } from "@/components/planner/SessionEditor";
import { Button } from "@/components/ui/button";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { ExerciseDoc } from "@/types/exercise";
import type {
  ScheduledSessionDoc,
  SessionBlock,
  SessionPhase,
  SessionType,
  TemplateDoc,
  TemplateKind,
} from "@/types/routine";
import type { TacticalBoardDoc } from "@/types/tactical";

const KIND_LABELS: Record<TemplateKind, string> = {
  block: "Bloques",
  routine: "Rutinas",
  day: "Días",
  week: "Semanas",
};

export default function CoachTemplatesPage() {
  const { profile, getIdToken } = useAuth();
  const [templates, setTemplates] = useState<TemplateDoc[]>([]);
  const [exercises, setExercises] = useState<ExerciseDoc[]>([]);
  const [tacticalBoards, setTacticalBoards] = useState<TacticalBoardDoc[]>([]);
  const [filter, setFilter] = useState<"all" | TemplateKind>("all");
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  // Direct template creation / editing state
  const [creatingRoutine, setCreatingRoutine] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<TemplateDoc | null>(
    null
  );
  const [notice, setNotice] = useState<string | null>(null);

  const triggerReload = useCallback(() => setReloadTick((n) => n + 1), []);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    async function load() {
      try {
        const db = getFirebaseDb();
        const [tplSnap, boardsSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, "templates"),
              where("coachId", "==", profile!.uid)
            )
          ),
          getDocs(
            query(
              collection(db, "tacticalBoards"),
              where("coachId", "==", profile!.uid)
            )
          ),
        ]);

        if (!cancelled) {
          setTemplates(
            tplSnap.docs
              .map((d) => ({ ...(d.data() as TemplateDoc), id: d.id }))
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          );
          setTacticalBoards(
            boardsSnap.docs.map(
              (d) => ({ ...(d.data() as TacticalBoardDoc), id: d.id })
            )
          );
        }

        let loadedEx: ExerciseDoc[] = [];
        const token = await getIdToken();
        if (token && !cancelled) {
          try {
            const exRes = await fetch("/api/exercises/search?limit=200", {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (exRes.ok && !cancelled) {
              const exData = await exRes.json();
              loadedEx = exData.items ?? [];
            }
          } catch {
            // Fall through to direct Firestore fallback
          }
        }
        if (loadedEx.length === 0 && !cancelled) {
          const [globalExSnap, ownExSnap] = await Promise.all([
            getDocs(
              query(collection(db, "exercises"), where("scope", "==", "global"))
            ),
            getDocs(
              query(
                collection(db, "exercises"),
                where("ownerCoachId", "==", profile!.uid)
              )
            ),
          ]);
          const exMap = new Map<string, ExerciseDoc>();
          for (const snap of [globalExSnap, ownExSnap]) {
            for (const d of snap.docs) {
              const raw = d.data() as Omit<ExerciseDoc, "id">;
              if (!raw.archived) exMap.set(d.id, { ...raw, id: d.id });
            }
          }
          loadedEx = Array.from(exMap.values()).sort((a, b) =>
            a.name.localeCompare(b.name, "es")
          );
        }
        if (!cancelled) {
          setExercises(loadedEx);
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
  }, [profile, getIdToken, reloadTick]);

  async function saveTemplateDoc(
    kind: TemplateKind,
    name: string,
    payload: Record<string, unknown>,
    existingId?: string
  ) {
    if (!profile) return;
    const db = getFirebaseDb();
    const nowIso = new Date().toISOString();
    const ref = existingId
      ? doc(db, "templates", existingId)
      : doc(collection(db, "templates"));

    const existing = existingId
      ? templates.find((t) => t.id === existingId)
      : undefined;

    const clean = JSON.parse(
      JSON.stringify({
        id: ref.id,
        coachId: profile.uid,
        kind,
        name,
        payload,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      })
    );
    await setDoc(ref, clean);
    triggerReload();
  }

  async function handleSaveRoutineTemplate(draft: {
    type: SessionType;
    title: string;
    estimatedMinutes: number | null;
    focusTags: string[];
    coachNotes: string;
    phases: SessionPhase[];
  }) {
    await saveTemplateDoc(
      "routine",
      draft.title,
      draft as unknown as Record<string, unknown>,
      editingTemplate?.id
    );
    setCreatingRoutine(false);
    setEditingTemplate(null);
    setNotice(`Plantilla de rutina "${draft.title}" guardada correctamente.`);
  }

  async function handleDelete(id: string) {
    await deleteDoc(doc(getFirebaseDb(), "templates", id));
    triggerReload();
  }

  const blockTemplates = templates.filter((t) => t.kind === "block");
  const routineTemplates = templates.filter((t) => t.kind === "routine");
  const visible =
    filter === "all"
      ? templates
      : templates.filter((t) => t.kind === filter);

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
              Reutilización total · Copias independientes por alumno
            </div>
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight mt-1">
              PLANTILLAS REUTILIZABLES
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              Creá y editá plantillas de rutinas o bloques directamente acá, o
              guardá semanas completas desde el planificador de un alumno.
            </p>
          </div>

          <Button
            onClick={() => {
              if (creatingRoutine || editingTemplate) {
                setCreatingRoutine(false);
                setEditingTemplate(null);
              } else {
                setCreatingRoutine(true);
              }
            }}
            className="rounded-full font-bold uppercase tracking-wider px-5 h-10"
          >
            {creatingRoutine || editingTemplate
              ? "Volver a plantillas"
              : "+ Nueva plantilla de rutina"}
          </Button>
        </div>

        {notice && (
          <div className="flex items-center justify-between border-l-2 border-brand-accent bg-card px-4 py-2.5 text-xs">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-muted-foreground"
            >
              Cerrar
            </button>
          </div>
        )}

        {creatingRoutine || editingTemplate ? (
          <SessionEditor
            initialSession={
              editingTemplate
                ? (editingTemplate.payload as Partial<ScheduledSessionDoc>)
                : undefined
            }
            exercises={exercises}
            tacticalBoards={tacticalBoards}
            blockTemplates={blockTemplates}
            routineTemplates={routineTemplates}
            submitLabel={
              editingTemplate
                ? "Actualizar plantilla de rutina"
                : "Guardar nueva plantilla de rutina"
            }
            onSave={handleSaveRoutineTemplate}
            onSaveBlockTemplate={async (name: string, blk: SessionBlock) =>
              saveTemplateDoc(
                "block",
                name,
                blk as unknown as Record<string, unknown>
              )
            }
            onCancel={() => {
              setCreatingRoutine(false);
              setEditingTemplate(null);
            }}
          />
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {(["all", "block", "routine", "day", "week"] as const).map(
                (k) => (
                  <Button
                    key={k}
                    size="sm"
                    variant={filter === k ? "default" : "outline"}
                    onClick={() => setFilter(k)}
                    className="text-xs"
                  >
                    {k === "all" ? "Todas" : KIND_LABELS[k]}
                  </Button>
                )
              )}
            </div>

            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              {loading ? (
                <div className="p-8 text-center text-xs uppercase tracking-widest text-muted-foreground">
                  Cargando plantillas...
                </div>
              ) : visible.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  Todavía no guardaste plantillas de este tipo. Pulsá{" "}
                  <strong>+ Nueva plantilla de rutina</strong> arriba para crear
                  la primera.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {visible.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="p-4 sm:px-5 flex items-center justify-between gap-4"
                    >
                      <div>
                        <div className="text-xs uppercase tracking-wider text-brand-accent font-semibold">
                          {KIND_LABELS[tpl.kind]}
                        </div>
                        <div className="text-sm font-bold mt-0.5">
                          {tpl.name}
                        </div>
                        <div className="text-xs text-muted-foreground tabular-metrics mt-0.5">
                          Actualizada:{" "}
                          {new Date(tpl.updatedAt).toLocaleDateString("es-CL")}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {tpl.kind === "routine" && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setEditingTemplate(tpl)}
                            className="text-xs"
                          >
                            Editar
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDelete(tpl.id)}
                          className="text-xs text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" />
                          Eliminar
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
