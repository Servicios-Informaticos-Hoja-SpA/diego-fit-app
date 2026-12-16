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
  writeBatch,
} from "firebase/firestore";
import { CalendarPlus, Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { SessionEditor } from "@/components/planner/SessionEditor";
import { Button } from "@/components/ui/button";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
} from "@/components/ui/FormDrawer";
import { addDaysIso, getSantiagoTodayIso, getWeekStartMonday } from "@/lib/date/santiago";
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

type EditorMode = "block" | "routine" | "week";

const DAY_NAMES = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

interface WeekItem {
  type: SessionType;
  title: string;
  estimatedMinutes: number | null;
  focusTags: string[];
  coachNotes: string;
  phases: SessionPhase[];
}

interface ClientOption {
  uid: string;
  displayName?: string;
  email?: string;
}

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
  const [editorMode, setEditorMode] = useState<EditorMode | null>(null);
  const [assigning, setAssigning] = useState<TemplateDoc | null>(null);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [assignClientId, setAssignClientId] = useState("");
  const [assignDate, setAssignDate] = useState(() => getSantiagoTodayIso());
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [weekName, setWeekName] = useState("");
  const [weekDays, setWeekDays] = useState<Array<WeekItem | null>>(
    Array.from({ length: 7 }, () => null)
  );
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
    closeEditor();
    setNotice(`Plantilla de rutina "${draft.title}" guardada correctamente.`);
  }

  function closeEditor() {
    setEditorMode(null);
    setEditingTemplate(null);
  }

  function startNew(mode: EditorMode) {
    setEditingTemplate(null);
    setWeekName("");
    setWeekDays(Array.from({ length: 7 }, () => null));
    setEditorMode(mode);
  }

  function startEdit(tpl: TemplateDoc) {
    setEditingTemplate(tpl);
    if (tpl.kind === "week") {
      const raw = tpl.payload as { sessions?: Array<Record<string, unknown>> };
      const days: Array<WeekItem | null> = Array.from({ length: 7 }, () => null);
      for (const it of raw?.sessions ?? []) {
        const off = Math.max(0, Math.min(6, Number(it.dayOffset ?? 0)));
        days[off] = {
          type: (it.type as SessionType) ?? "training",
          title: String(it.title ?? "Sesión"),
          estimatedMinutes: (it.estimatedMinutes as number | null) ?? null,
          focusTags: (it.focusTags as string[]) ?? [],
          coachNotes: String(it.coachNotes ?? ""),
          phases: (it.phases as SessionPhase[]) ?? [],
        };
      }
      setWeekName(tpl.name);
      setWeekDays(days);
      setEditorMode("week");
    } else {
      setEditorMode(tpl.kind === "block" ? "block" : "routine");
    }
  }

  async function handleSaveBlockTemplate(draft: {
    title: string;
    phases: SessionPhase[];
  }) {
    const blk = draft.phases[0]?.blocks[0];
    if (!blk) return;
    const payload: SessionBlock = { ...blk, name: draft.title };
    await saveTemplateDoc(
      "block",
      draft.title,
      payload as unknown as Record<string, unknown>,
      editingTemplate?.id
    );
    closeEditor();
    setNotice(`Bloque "${draft.title}" guardado.`);
  }

  async function handleSaveWeekTemplate() {
    const name = weekName.trim();
    if (!name) return;
    const sessions = weekDays
      .map((d, dayOffset) => (d ? { dayOffset, ...d } : null))
      .filter(Boolean);
    if (sessions.length === 0) return;
    // Wrapped in a map to satisfy firestore.rules (`payload is map`)
    await saveTemplateDoc(
      "week",
      name,
      { sessions } as unknown as Record<string, unknown>,
      editingTemplate?.id
    );
    closeEditor();
    setNotice(`Semana "${name}" guardada.`);
  }

  async function openAssign(tpl: TemplateDoc) {
    if (!profile) return;
    setAssigning(tpl);
    setAssignError(null);
    setAssignClientId("");
    setAssignDate(
      tpl.kind === "week"
        ? getWeekStartMonday(getSantiagoTodayIso())
        : getSantiagoTodayIso()
    );
    if (clients.length > 0) return;
    let list: ClientOption[] = [];
    try {
      const token = await getIdToken();
      if (token) {
        const res = await fetch(
          `/api/admin/users?role=client&coachId=${profile.uid}&status=active&limit=50`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.ok) list = ((await res.json()).items ?? []) as ClientOption[];
      }
    } catch {
      // fallback below
    }
    if (list.length === 0) {
      const snap = await getDocs(
        query(
          collection(getFirebaseDb(), "users"),
          where("coachId", "==", profile.uid)
        )
      );
      list = snap.docs
        .map((d) => ({ ...(d.data() as ClientOption & { role?: string; active?: boolean }), uid: d.id }))
        .filter((u) => (u as { role?: string }).role === "client" && (u as { active?: boolean }).active !== false);
    }
    setClients(list);
  }

  async function handleAssign() {
    if (!profile || !assigning || !assignClientId || !assignDate) return;
    setAssignBusy(true);
    setAssignError(null);
    try {
      const db = getFirebaseDb();
      const nowIso = new Date().toISOString();
      const batch = writeBatch(db);
      const make = (item: Record<string, unknown>, date: string, order: number) => {
        const ref = doc(collection(db, "scheduledSessions"));
        batch.set(
          ref,
          JSON.parse(
            JSON.stringify({
              id: ref.id,
              coachId: profile.uid,
              clientId: assignClientId,
              date,
              weekStartDate: getWeekStartMonday(date),
              order,
              type: item.type ?? "training",
              title: item.title ?? assigning.name,
              estimatedMinutes: item.estimatedMinutes ?? null,
              focusTags: item.focusTags ?? [],
              coachNotes: item.coachNotes ?? "",
              sourceTemplateId: assigning.id,
              phases: item.phases ?? [],
              status: "scheduled",
              activeLock: null,
              createdAt: nowIso,
              updatedAt: nowIso,
            })
          )
        );
      };
      if (assigning.kind === "week") {
        const monday = getWeekStartMonday(assignDate);
        const items =
          (assigning.payload as { sessions?: Array<Record<string, unknown>> })
            ?.sessions ?? [];
        items.forEach((it, idx) =>
          make(it, addDaysIso(monday, Number(it.dayOffset ?? 0)), idx)
        );
      } else {
        make(assigning.payload as Record<string, unknown>, assignDate, 0);
      }
      await batch.commit();
      const who = clients.find((c) => c.uid === assignClientId);
      setNotice(
        `"${assigning.name}" asignada a ${who?.displayName || who?.email || "alumno"}.`
      );
      setAssigning(null);
    } catch {
      setAssignError("No se pudo asignar. Intentá nuevamente.");
    } finally {
      setAssignBusy(false);
    }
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

          {editorMode ? (
            <Button
              variant="outline"
              onClick={closeEditor}
              className="rounded-full font-bold uppercase tracking-wider px-5 h-10"
            >
              Volver a plantillas
            </Button>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {([
                ["block", "Bloque"],
                ["routine", "Rutina"],
                ["week", "Semana"],
              ] as const).map(([m, label]) => (
                <Button
                  key={m}
                  onClick={() => startNew(m)}
                  className="rounded-full font-bold uppercase tracking-wider h-10 px-2.5 sm:px-4 text-xs gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {label}
                </Button>
              ))}
            </div>
          )}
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

        {editorMode === "week" ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-card p-5">
              <label className={FIELD_LABEL_CLASS}>Nombre de la semana *</label>
              <input
                value={weekName}
                onChange={(e) => setWeekName(e.target.value)}
                placeholder="Ej. Semana de pretemporada · fuerza"
                className={FIELD_INPUT_CLASS}
              />
            </div>
            <div className="rounded-2xl border border-border bg-card divide-y divide-border">
              {DAY_NAMES.map((dayName, i) => {
                const item = weekDays[i];
                return (
                  <div
                    key={dayName}
                    className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:items-center"
                  >
                    <div className="sm:col-span-3 text-xs font-bold uppercase tracking-widest">
                      {dayName}
                    </div>
                    <div className="sm:col-span-6 text-sm truncate">
                      {item ? (
                        <span>
                          {item.type === "rest" ? "Descanso" : item.title}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Sin sesión</span>
                      )}
                    </div>
                    <div className="sm:col-span-3 grid grid-cols-1 gap-1.5">
                      <select
                        value=""
                        onChange={(e) => {
                          const v = e.target.value;
                          if (!v) return;
                          setWeekDays((prev) => {
                            const next = [...prev];
                            if (v === "__rest") {
                              next[i] = {
                                type: "rest",
                                title: "Día de descanso",
                                estimatedMinutes: null,
                                focusTags: [],
                                coachNotes: "",
                                phases: [],
                              };
                            } else if (v === "__none") {
                              next[i] = null;
                            } else {
                              const tpl = routineTemplates.find((r) => r.id === v);
                              if (tpl) {
                                const p = JSON.parse(
                                  JSON.stringify(tpl.payload)
                                ) as Partial<WeekItem>;
                                next[i] = {
                                  type: p.type ?? "training",
                                  title: p.title ?? tpl.name,
                                  estimatedMinutes: p.estimatedMinutes ?? null,
                                  focusTags: p.focusTags ?? [],
                                  coachNotes: p.coachNotes ?? "",
                                  phases: p.phases ?? [],
                                };
                              }
                            }
                            return next;
                          });
                        }}
                        className={`${FIELD_INPUT_CLASS} py-2 text-xs`}
                      >
                        <option value="">{item ? "Cambiar..." : "Elegir rutina..."}</option>
                        {routineTemplates.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                        <option value="__rest">Día de descanso</option>
                        {item && <option value="__none">Quitar sesión</option>}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
            {routineTemplates.length === 0 && (
              <p className="text-xs text-muted-foreground">
                Primero creá plantillas de <strong>Rutina</strong> para poder armarlas en una semana.
              </p>
            )}
            <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
              <Button variant="outline" onClick={closeEditor} className="rounded-full h-10 px-5 text-xs">
                Cancelar
              </Button>
              <Button
                onClick={handleSaveWeekTemplate}
                disabled={!weekName.trim() || weekDays.every((d) => !d)}
                className="rounded-full h-10 px-6 text-xs font-bold uppercase tracking-wider"
              >
                {editingTemplate ? "Actualizar semana" : "Guardar semana"}
              </Button>
            </div>
          </div>
        ) : editorMode === "block" ? (
          <SessionEditor
            mode="block"
            initialSession={
              editingTemplate
                ? {
                    title: editingTemplate.name,
                    phases: [
                      {
                        phase: "main",
                        blocks: [editingTemplate.payload as SessionBlock],
                      },
                    ],
                  }
                : undefined
            }
            exercises={exercises}
            tacticalBoards={tacticalBoards}
            blockTemplates={[]}
            routineTemplates={[]}
            submitLabel={editingTemplate ? "Actualizar bloque" : "Guardar bloque"}
            onSave={handleSaveBlockTemplate}
            onCancel={closeEditor}
          />
        ) : editorMode === "routine" ? (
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
            onCancel={closeEditor}
          />
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {(["all", "block", "routine", "week"] as const).map(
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
                  Todavía no guardaste plantillas de este tipo. Usá los botones{" "}
                  <strong>Bloque</strong>, <strong>Rutina</strong> o{" "}
                  <strong>Semana</strong> arriba para crear la primera.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {visible.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                      <div className="grid grid-cols-3 gap-1.5 shrink-0">
                        {tpl.kind !== "block" ? (
                          <Button
                            size="sm"
                            onClick={() => openAssign(tpl)}
                            className="text-xs gap-1"
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                            Asignar
                          </Button>
                        ) : (
                          <span />
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => startEdit(tpl)}
                          className="text-xs gap-1"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Editar
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDelete(tpl.id)}
                          className="text-xs gap-1 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Borrar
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

      <FormDrawer
        open={Boolean(assigning)}
        onClose={() => setAssigning(null)}
        eyebrow={assigning ? KIND_LABELS[assigning.kind] : ""}
        title="ASIGNAR A ALUMNO"
        subtitle={assigning?.name}
        footer={
          <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
            <Button variant="outline" onClick={() => setAssigning(null)} className="rounded-full h-10 px-5 text-xs">
              Cancelar
            </Button>
            <Button
              onClick={handleAssign}
              disabled={assignBusy || !assignClientId || !assignDate}
              className="rounded-full h-10 px-6 text-xs font-bold uppercase tracking-wider"
            >
              {assignBusy ? "Asignando..." : "Asignar"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={FIELD_LABEL_CLASS}>Alumno *</label>
            <select
              value={assignClientId}
              onChange={(e) => setAssignClientId(e.target.value)}
              className={FIELD_INPUT_CLASS}
            >
              <option value="">Seleccionar alumno...</option>
              {clients.map((c) => (
                <option key={c.uid} value={c.uid}>
                  {c.displayName || c.email}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={FIELD_LABEL_CLASS}>
              {assigning?.kind === "week" ? "Semana que comienza (se ajusta al lunes) *" : "Fecha *"}
            </label>
            <input
              type="date"
              value={assignDate}
              onChange={(e) => setAssignDate(e.target.value)}
              className={FIELD_INPUT_CLASS}
            />
            {assigning?.kind === "week" && assignDate && (
              <p className="text-xs text-muted-foreground mt-1.5">
                Se cargará desde el lunes {getWeekStartMonday(assignDate)}.
              </p>
            )}
          </div>
          {assignError && (
            <p className="text-xs text-destructive border-l-2 border-destructive pl-3">
              {assignError}
            </p>
          )}
        </div>
      </FormDrawer>
    </AppShell>
  );
}
