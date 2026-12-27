"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
import { CalendarPlus, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { SessionEditor } from "@/components/planner/SessionEditor";
import { BackButton } from "@/components/ui/BackButton";
import { Button } from "@/components/ui/button";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
} from "@/components/ui/FormDrawer";
import { ListCardSkeleton } from "@/components/ui/Skeletons";
import { useToast } from "@/components/ui/ToastProvider";
import {
  addDaysIso,
  getSantiagoTodayIso,
  getWeekStartMonday,
} from "@/lib/date/santiago";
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

const DAY_NAMES = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

const PAGE_SIZE_OPTIONS = [5, 10] as const;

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
  firstName?: string;
  lastName?: string;
  displayName?: string;
  email?: string;
}

const KIND_LABELS: Record<TemplateKind, string> = {
  block: "Bloques",
  routine: "Rutinas",
  day: "Días",
  week: "Semanas",
};

function formatClientLabel(c: ClientOption): string {
  const full = `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim();
  return full || c.displayName || c.email || "Alumno";
}

export default function CoachTemplatesPage() {
  const { profile, getIdToken } = useAuth();
  const toast = useToast();
  const [templates, setTemplates] = useState<TemplateDoc[]>([]);
  const [exercises, setExercises] = useState<ExerciseDoc[]>([]);
  const [tacticalBoards, setTacticalBoards] = useState<TacticalBoardDoc[]>([]);
  const [filter, setFilter] = useState<"all" | "block" | "routine" | "week">(
    "all"
  );
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<5 | 10>(5);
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
    toast.success(`Plantilla de rutina "${draft.title}" guardada.`);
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
    toast.success(`Bloque "${draft.title}" guardado.`);
  }

  async function handleSaveWeekTemplate() {
    const name = weekName.trim();
    if (!name) return;
    const sessions = weekDays
      .map((d, dayOffset) => (d ? { dayOffset, ...d } : null))
      .filter(Boolean);
    if (sessions.length === 0) return;
    try {
      await saveTemplateDoc(
        "week",
        name,
        { sessions } as unknown as Record<string, unknown>,
        editingTemplate?.id
      );
      closeEditor();
      toast.success(`Semana "${name}" guardada.`);
    } catch {
      toast.error("No se pudo guardar la plantilla de semana.");
    }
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
        .map((d) => ({
          ...(d.data() as ClientOption & { role?: string; active?: boolean }),
          uid: d.id,
        }))
        .filter(
          (u) =>
            (u as { role?: string }).role === "client" &&
            (u as { active?: boolean }).active !== false
        );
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
      const make = (
        item: Record<string, unknown>,
        date: string,
        order: number
      ) => {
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
              runningPlan: item.runningPlan ?? null,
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
      toast.success(
        `"${assigning.name}" asignada a ${who ? formatClientLabel(who) : "alumno"}.`
      );
      setAssigning(null);
    } catch {
      setAssignError("No se pudo asignar. Intentá nuevamente.");
      toast.error("No se pudo asignar la plantilla.");
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleDelete(tpl: TemplateDoc) {
    try {
      await deleteDoc(doc(getFirebaseDb(), "templates", tpl.id));
      toast.info(`Plantilla "${tpl.name}" eliminada.`);
      triggerReload();
    } catch {
      toast.error("No se pudo eliminar la plantilla.");
    }
  }

  const blockTemplates = useMemo(
    () => templates.filter((t) => t.kind === "block"),
    [templates]
  );
  const routineTemplates = useMemo(
    () => templates.filter((t) => t.kind === "routine"),
    [templates]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      if (filter !== "all" && t.kind !== filter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [templates, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            {editorMode && (
              <BackButton label="Volver a plantillas" onClick={closeEditor} />
            )}
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
              {editorMode === "block"
                ? editingTemplate
                  ? "EDITAR BLOQUE"
                  : "NUEVO BLOQUE"
                : editorMode === "routine"
                ? editingTemplate
                  ? "EDITAR RUTINA"
                  : "NUEVA RUTINA"
                : editorMode === "week"
                ? editingTemplate
                  ? "EDITAR SEMANA"
                  : "NUEVA SEMANA"
                : "PLANTILLAS"}
            </h1>
          </div>

          {!editorMode && (
            <div data-tour="template-create-btns" className="grid grid-cols-3 gap-2">
              {(
                [
                  ["block", "Bloque"],
                  ["routine", "Rutina"],
                  ["week", "Semana"],
                ] as const
              ).map(([m, label]) => (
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
                              const tpl = routineTemplates.find(
                                (r) => r.id === v
                              );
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
                        <option value="">
                          {item ? "Cambiar..." : "Elegir rutina..."}
                        </option>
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
                Primero creá plantillas de <strong>Rutina</strong> para poder
                armarlas en una semana.
              </p>
            )}
            <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
              <Button
                variant="outline"
                onClick={closeEditor}
                className="rounded-full h-10 px-5 text-xs"
              >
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
            {/* Search & Kind Filters */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Buscar plantilla por nombre..."
                  className="w-full rounded-xl border border-input bg-card pl-10 pr-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 shrink-0">
                {(["all", "block", "routine", "week"] as const).map((k) => (
                  <Button
                    key={k}
                    size="sm"
                    variant={filter === k ? "default" : "outline"}
                    onClick={() => {
                      setFilter(k);
                      setPage(1);
                    }}
                    className="h-9 rounded-lg text-xs px-3"
                  >
                    {k === "all" ? "Todas" : KIND_LABELS[k]}
                  </Button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              {loading ? (
                <ListCardSkeleton rows={pageSize} />
              ) : paginated.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  {search.trim()
                    ? `No se encontraron plantillas que coincidan con "${search.trim()}".`
                    : "Todavía no guardaste plantillas de este tipo. Usá los botones Bloque, Rutina o Semana arriba para crear la primera."}
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {paginated.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider">
                          <span className="text-brand-accent font-semibold">
                            {KIND_LABELS[tpl.kind]}
                          </span>
                          <span className="text-muted-foreground tabular-metrics">
                            · Actualizada{" "}
                            {new Date(tpl.updatedAt).toLocaleDateString("es-CL")}
                          </span>
                        </div>
                        <div className="text-sm font-bold mt-0.5 truncate">
                          {tpl.name}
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
                          onClick={() => handleDelete(tpl)}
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

            {/* Pagination Controls */}
            {filtered.length > 5 && (
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="tabular-metrics">
                    Página {safePage} de {totalPages} ({filtered.length}{" "}
                    plantillas)
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <span>Mostrar:</span>
                    <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
                      {PAGE_SIZE_OPTIONS.map((size) => (
                        <button
                          key={size}
                          type="button"
                          onClick={() => {
                            setPageSize(size);
                            setPage(1);
                          }}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold tabular-metrics transition-colors ${
                            pageSize === size
                              ? "bg-brand-accent text-brand-accent-fg"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                {totalPages > 1 && (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Anterior
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Siguiente
                    </Button>
                  </div>
                )}
              </div>
            )}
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
            <Button
              variant="outline"
              onClick={() => setAssigning(null)}
              className="rounded-full h-10 px-5 text-xs"
            >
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
                  {formatClientLabel(c)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={FIELD_LABEL_CLASS}>
              {assigning?.kind === "week"
                ? "Semana que comienza (se ajusta al lunes) *"
                : "Fecha *"}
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
