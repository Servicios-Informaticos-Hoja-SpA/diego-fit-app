"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileText,
  Layers,
  Moon,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { ClientAssessmentPanel } from "@/components/assessment/ClientAssessmentPanel";
import { RunningTrackerPanel } from "@/components/running/RunningTrackerPanel";
import { useAuth } from "@/components/auth/AuthProvider";
import { SimpleLineChart } from "@/components/charts/SimpleLineChart";
import { AppShell } from "@/components/layout/AppShell";
import { BrandMediaPlaceholder } from "@/components/media/YouTubeFacade";
import { SharedNotesConversation } from "@/components/notes/SharedNotesConversation";
import { SessionEditor } from "@/components/planner/SessionEditor";
import {
  TemplateSearchPicker,
  type SearchableTemplateOption,
} from "@/components/planner/TemplateSearchPicker";
import { ClientTacticalAssignmentsPanel } from "@/components/tactical/ClientTacticalAssignmentsPanel";
import { TacticalBoardCanvas } from "@/components/tactical/TacticalBoardCanvas";
import { useTheme } from "@/components/theme/ThemeProvider";
import { BackButton } from "@/components/ui/BackButton";
import { Button } from "@/components/ui/button";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
} from "@/components/ui/FormDrawer";
import { WeekPlannerSkeleton } from "@/components/ui/Skeletons";
import { useToast } from "@/components/ui/ToastProvider";
import {
  addDaysIso,
  formatWeekRangeLabel,
  getSantiagoTodayIso,
  getWeekDays,
  getWeekStartMonday,
  isWeekUnlockedForClient,
  shiftWeek,
} from "@/lib/date/santiago";
import {
  buildWeeklyWhatsAppSummary,
  downloadWorkoutHistoryCsv,
  openPrintableClientReport,
  openPrintableWeeklyPlanReport,
} from "@/lib/export/reports";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  invalidateCache,
  loadCoachExercisesCached,
  loadCoachTemplatesCached,
} from "@/lib/cache/client-cache";
import { getYouTubeThumbnailUrl } from "@/lib/media/youtube";
import type { ExerciseDoc } from "@/types/exercise";
import {
  BLOCK_FORMAT_LABELS,
  flattenSessionBlocks,
  type ScheduledSessionDoc,
  type SessionBlock,
  type SessionPhase,
  type SessionType,
  type TemplateDoc,
  type TemplateKind,
} from "@/types/routine";
import type { TacticalBoardDoc } from "@/types/tactical";
import type { UserDoc } from "@/types/user";
import type { WorkoutLogDoc } from "@/types/workout";

interface NoteEntry {
  id: string;
  content: string;
  authorRole?: string;
  scope?: string;
  createdAt: string;
}

interface BodyMetricDoc {
  id: string;
  date: string;
  weightKg: number;
  notes?: string | null;
  recordedBy: string;
  createdAt: string;
}

function formatLoggedSetValue(s: {
  actualWeight?: number | null;
  actualReps?: string;
  actualTimeSec?: number | null;
  actualDistanceM?: number | null;
}): string {
  const hasWeight = typeof s.actualWeight === "number" && s.actualWeight > 0;
  const repOrTime = s.actualReps
    ? `${s.actualReps}${hasWeight ? "" : " reps"}`
    : s.actualTimeSec
    ? `${s.actualTimeSec}s`
    : s.actualDistanceM
    ? `${s.actualDistanceM}m`
    : "";

  if (hasWeight && repOrTime) return `${s.actualWeight}kg × ${repOrTime}`;
  if (hasWeight) return `${s.actualWeight}kg`;
  if (repOrTime) return repOrTime;
  return "Completada";
}

function buildMonthGrid(year: number, monthIndex: number) {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const lastOfMonth = new Date(Date.UTC(year, monthIndex + 1, 0));
  const startDow = (firstOfMonth.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  const totalDays = lastOfMonth.getUTCDate();

  const cells: Array<{ dateIso: string | null; dayNum: number | null }> = [];
  for (let i = 0; i < startDow; i++) {
    cells.push({ dateIso: null, dayNum: null });
  }
  for (let d = 1; d <= totalDays; d++) {
    const mm = String(monthIndex + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    cells.push({ dateIso: `${year}-${mm}-${dd}`, dayNum: d });
  }
  return cells;
}

export default function CoachClientPlannerPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">
            Cargando planificador...
          </div>
        </div>
      }
    >
      <CoachClientPlannerContent />
    </Suspense>
  );
}

function CoachClientPlannerContent() {
  const params = useParams<{ clientId: string }>();
  const searchParams = useSearchParams();
  const clientId = params.clientId;
  const initialTabParam = searchParams.get("tab");
  const autoOpenAssessment = searchParams.get("newAssessment") === "1";
  const { profile, getIdToken } = useAuth();
  const { brand } = useTheme();
  const toast = useToast();

  const todayIso = getSantiagoTodayIso();
  const [client, setClient] = useState<UserDoc | null>(null);
  const [ownerCoachName, setOwnerCoachName] = useState<string | null>(null);
  const [allClientSessions, setAllClientSessions] = useState<
    ScheduledSessionDoc[]
  >([]);
  const [workoutLogs, setWorkoutLogs] = useState<WorkoutLogDoc[]>([]);
  const [exercises, setExercises] = useState<ExerciseDoc[]>([]);
  const [tacticalBoards, setTacticalBoards] = useState<TacticalBoardDoc[]>([]);
  const [templates, setTemplates] = useState<TemplateDoc[]>([]);
  const [privateNotes, setPrivateNotes] = useState<NoteEntry[]>([]);
  const [bodyMetrics, setBodyMetrics] = useState<BodyMetricDoc[]>([]);

  const [activeTab, setActiveTab] = useState<
    "planner" | "history" | "progress" | "assessment" | "tactical" | "notes"
  >(() => (initialTabParam === "assessment" ? "assessment" : "planner"));
  const [calendarView, setCalendarView] = useState<"week" | "month">("week");
  const [historyViewMode, setHistoryViewMode] = useState<"calendar" | "list">(
    "calendar"
  );
  const [selectedHistoryDate, setSelectedHistoryDate] =
    useState<string>(todayIso);
  const [selectedExerciseName, setSelectedExerciseName] = useState<string>("");
  const [reportRange, setReportRange] = useState<"30d" | "90d" | "all" | "custom">("30d");
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");
  const [copiedWeekly, setCopiedWeekly] = useState(false);
  const [newWeight, setNewWeight] = useState("");
  const [newWeightNote, setNewWeightNote] = useState("");
  const [savingMetric, setSavingMetric] = useState(false);
  const [weekStart, setWeekStart] = useState<string>(() =>
    getWeekStartMonday(todayIso)
  );
  const [monthCursor, setMonthCursor] = useState<{
    year: number;
    month: number;
  }>(() => ({
    year: Number(todayIso.slice(0, 4)),
    month: Number(todayIso.slice(5, 7)) - 1,
  }));

  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  // Editor, Day Assign Modal, Save Week Modal & Preview Modal state
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [editingSession, setEditingSession] =
    useState<ScheduledSessionDoc | null>(null);
  const [previewSession, setPreviewSession] =
    useState<ScheduledSessionDoc | null>(null);
  const [assignModalDate, setAssignModalDate] = useState<string | null>(null);
  const [assignSearch, setAssignSearch] = useState("");
  const [assigningRoutineId, setAssigningRoutineId] = useState<string | null>(
    null
  );
  const [showSaveWeekModal, setShowSaveWeekModal] = useState(false);
  const [saveWeekName, setSaveWeekName] = useState("");
  const [savingWeek, setSavingWeek] = useState(false);

  // Notes inputs
  const [newPrivateNote, setNewPrivateNote] = useState("");

  const triggerReload = useCallback(() => setReloadTick((n) => n + 1), []);

  const isReadOnly =
    Boolean(client) &&
    profile?.role === "master" &&
    client?.coachId !== profile.uid;

  useEffect(() => {
    if (
      !profile ||
      !clientId ||
      (profile.role !== "master" && profile.role !== "coach")
    ) {
      return;
    }
    let cancelled = false;

    async function load() {
      try {
        const db = getFirebaseDb();
        const clientSnap = await getDoc(doc(db, "users", clientId));
        if (!clientSnap.exists() || cancelled) return;
        const clientData = clientSnap.data() as UserDoc;
        setClient(clientData);

        if (clientData.coachId && clientData.coachId !== profile!.uid) {
          try {
            const ownerSnap = await getDoc(
              doc(db, "users", clientData.coachId)
            );
            if (ownerSnap.exists() && !cancelled) {
              const owner = ownerSnap.data() as UserDoc;
              setOwnerCoachName(
                `${owner.firstName} ${owner.lastName}`.trim() ||
                  owner.branding?.brandName ||
                  owner.email
              );
            }
          } catch {
            // Non-blocking
          }
        } else {
          setOwnerCoachName(null);
        }

        // Fetch all scheduledSessions for this client + shared cached templates & exercises in parallel
        const [
          sessionsSnap,
          logsSnap,
          boardsSnap,
          loadedTemplates,
          privSnap,
          metricsSnap,
          loadedExercises,
        ] = await Promise.all([
          getDocs(
            query(
              collection(db, "scheduledSessions"),
              where("clientId", "==", clientId)
            )
          ),
          getDocs(
            query(
              collection(db, "workoutLogs"),
              where("clientId", "==", clientId)
            )
          ),
          getDocs(
            query(
              collection(db, "tacticalBoards"),
              where("coachId", "==", profile!.uid)
            )
          ),
          loadCoachTemplatesCached(profile!.uid),
          getDocs(collection(db, "users", clientId, "privateCoachNotes")),
          getDocs(collection(db, "users", clientId, "bodyMetrics")),
          loadCoachExercisesCached(profile!.uid),
        ]);

        if (!cancelled) {
          const sessList = sessionsSnap.docs
            .map((d) => ({ ...(d.data() as ScheduledSessionDoc), id: d.id }))
            .sort((a, b) => a.order - b.order);
          setAllClientSessions(sessList);
          setWorkoutLogs(
            logsSnap.docs
              .map((d) => ({ ...(d.data() as WorkoutLogDoc), id: d.id }))
              .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
          );
          setTacticalBoards(
            boardsSnap.docs.map(
              (d) => ({ ...(d.data() as TacticalBoardDoc), id: d.id })
            )
          );
          setTemplates(loadedTemplates);
          setPrivateNotes(
            privSnap.docs
              .map((d) => ({ ...(d.data() as NoteEntry), id: d.id }))
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          );
          setBodyMetrics(
            metricsSnap.docs
              .map((d) => ({ ...(d.data() as BodyMetricDoc), id: d.id }))
              .sort((a, b) => a.date.localeCompare(b.date))
          );
          setExercises(loadedExercises);
        }
      } catch {
        // Ignore transient permission errors during auth/role transitions
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [profile, clientId, reloadTick, getIdToken]);

  const exercisesById = useMemo(
    () => new Map(exercises.map((e) => [e.id, e])),
    [exercises]
  );
  const boardsById = useMemo(
    () => new Map(tacticalBoards.map((b) => [b.id, b])),
    [tacticalBoards]
  );

  const sessions = useMemo(
    () => allClientSessions.filter((s) => s.weekStartDate === weekStart),
    [allClientSessions, weekStart]
  );

  const weekDays = getWeekDays(weekStart, todayIso);
  const weekUnlocked = isWeekUnlockedForClient(weekStart, todayIso);

  const monthCells = useMemo(
    () => buildMonthGrid(monthCursor.year, monthCursor.month),
    [monthCursor]
  );

  const monthLabel = useMemo(() => {
    const dt = new Date(Date.UTC(monthCursor.year, monthCursor.month, 1));
    return new Intl.DateTimeFormat("es-CL", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(dt);
  }, [monthCursor]);

  async function saveTemplate(
    kind: TemplateKind,
    name: string,
    payload: Record<string, unknown>
  ) {
    if (!profile) return;
    const db = getFirebaseDb();
    const nowIso = new Date().toISOString();
    const ref = doc(collection(db, "templates"));
    const clean = JSON.parse(
      JSON.stringify({
        id: ref.id,
        coachId: profile.uid,
        kind,
        name,
        payload,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
    );
    await setDoc(ref, clean);
    invalidateCache(`templates:${profile.uid}`);
    triggerReload();
  }

  async function handleSaveSession(draft: {
    type: SessionType;
    title: string;
    estimatedMinutes: number | null;
    focusTags: string[];
    coachNotes: string;
    runningPlan?: import("@/types/routine").RunningPlan | null;
    phases: SessionPhase[];
    sourceTemplateId?: string | null;
  }) {
    if (!profile || !editingDate || isReadOnly) return;
    const db = getFirebaseDb();
    const nowIso = new Date().toISOString();
    const daySessions = allClientSessions.filter((s) => s.date === editingDate);

    const ref = editingSession
      ? doc(db, "scheduledSessions", editingSession.id)
      : doc(collection(db, "scheduledSessions"));

    const payload: ScheduledSessionDoc = {
      id: ref.id,
      coachId: profile.uid,
      clientId,
      date: editingDate,
      weekStartDate: getWeekStartMonday(editingDate),
      order: editingSession ? editingSession.order : daySessions.length,
      type: draft.type,
      title: draft.title,
      estimatedMinutes: draft.estimatedMinutes,
      focusTags: draft.focusTags,
      coachNotes: draft.coachNotes,
      runningPlan: draft.runningPlan ?? null,
      sourceTemplateId:
        draft.sourceTemplateId ?? editingSession?.sourceTemplateId ?? null,
      phases: draft.phases,
      status: editingSession?.status ?? "scheduled",
      activeLock: editingSession?.activeLock ?? null,
      createdAt: editingSession?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    const clean = JSON.parse(JSON.stringify(payload));
    await setDoc(ref, clean);
    setEditingDate(null);
    setEditingSession(null);
    toast.success("Rutina guardada en el planificador.");
    triggerReload();
  }

  async function handleAssignRoutineTemplateToDay(
    tpl: TemplateDoc,
    targetDate: string
  ) {
    if (!profile || isReadOnly) return;
    setAssigningRoutineId(tpl.id);
    try {
      const db = getFirebaseDb();
      const nowIso = new Date().toISOString();
      const daySessions = allClientSessions.filter((s) => s.date === targetDate);
      const raw = (tpl.payload ?? {}) as Partial<ScheduledSessionDoc>;
      const flatBlocks = flattenSessionBlocks(raw.phases);
      const nonEmptyBlocks = flatBlocks.filter((b) => b.items.length > 0);
      const blocksToUse = nonEmptyBlocks.length > 0 ? nonEmptyBlocks : flatBlocks;
      const phases: SessionPhase[] =
        raw.type === "rest"
          ? []
          : blocksToUse.length > 0
          ? [{ phase: "main", blocks: blocksToUse }]
          : [];

      const ref = doc(collection(db, "scheduledSessions"));
      const payload: ScheduledSessionDoc = {
        id: ref.id,
        coachId: profile.uid,
        clientId,
        date: targetDate,
        weekStartDate: getWeekStartMonday(targetDate),
        order: daySessions.length,
        type: raw.type ?? "training",
        title: raw.title || tpl.name,
        estimatedMinutes: raw.estimatedMinutes ?? null,
        focusTags: raw.focusTags ?? [],
        coachNotes: raw.coachNotes ?? "",
        runningPlan: (raw as Partial<ScheduledSessionDoc>).runningPlan ?? null,
        sourceTemplateId: tpl.id,
        phases,
        status: "scheduled",
        activeLock: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(ref, JSON.parse(JSON.stringify(payload)));
      setAssignModalDate(null);
      setAssignSearch("");
      toast.success(`Rutina "${tpl.name}" asignada al ${targetDate}.`);
      triggerReload();
    } catch (err) {
      console.error("[Planner] Assign routine template failed:", err);
      toast.error("No se pudo asignar la rutina.", "Verifica los permisos o intenta nuevamente.");
    } finally {
      setAssigningRoutineId(null);
    }
  }

  async function handleAssignRestDay(targetDate: string) {
    if (!profile || isReadOnly) return;
    setAssigningRoutineId("__rest");
    try {
      const db = getFirebaseDb();
      const nowIso = new Date().toISOString();
      const daySessions = allClientSessions.filter((s) => s.date === targetDate);
      const ref = doc(collection(db, "scheduledSessions"));
      const payload: ScheduledSessionDoc = {
        id: ref.id,
        coachId: profile.uid,
        clientId,
        date: targetDate,
        weekStartDate: getWeekStartMonday(targetDate),
        order: daySessions.length,
        type: "rest",
        title: "Día de descanso",
        estimatedMinutes: null,
        focusTags: [],
        coachNotes: "",
        sourceTemplateId: null,
        phases: [],
        status: "scheduled",
        activeLock: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(ref, JSON.parse(JSON.stringify(payload)));
      setAssignModalDate(null);
      setAssignSearch("");
      toast.success(`Día de descanso asignado al ${targetDate}.`);
      triggerReload();
    } catch {
      toast.error("No se pudo asignar el día de descanso.");
    } finally {
      setAssigningRoutineId(null);
    }
  }

  async function handleDeleteSession(sessionId: string) {
    if (isReadOnly) return;
    try {
      await deleteDoc(doc(getFirebaseDb(), "scheduledSessions", sessionId));
      if (previewSession?.id === sessionId) setPreviewSession(null);
      toast.info("Sesión eliminada del planificador.");
      triggerReload();
    } catch {
      toast.error("No se pudo eliminar la sesión.");
    }
  }

  async function handleDuplicateWeekToNext() {
    if (!profile || isReadOnly || sessions.length === 0) return;
    try {
      const db = getFirebaseDb();
      const batch = writeBatch(db);
      const nowIso = new Date().toISOString();
      const nextWeekStart = shiftWeek(weekStart, 1);

      for (const s of sessions) {
        const targetDate = addDaysIso(s.date, 7);
        const ref = doc(collection(db, "scheduledSessions"));
        const cloned: ScheduledSessionDoc = {
          ...JSON.parse(JSON.stringify(s)),
          id: ref.id,
          date: targetDate,
          weekStartDate: nextWeekStart,
          status: "scheduled",
          activeLock: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        batch.set(ref, cloned);
      }

      await batch.commit();
      setWeekStart(nextWeekStart);
      toast.success(
        `Semana duplicada hacia ${formatWeekRangeLabel(nextWeekStart)}.`
      );
      triggerReload();
    } catch {
      toast.error("No se pudo duplicar la semana.");
    }
  }

  function openSaveWeekModal() {
    if (sessions.length === 0) return;
    setSaveWeekName(`Semana base (${formatWeekRangeLabel(weekStart)})`);
    setShowSaveWeekModal(true);
  }

  async function handleSaveWeekTemplate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = saveWeekName.trim();
    if (!trimmed || sessions.length === 0) return;
    setSavingWeek(true);
    try {
      const weekSessions = sessions.map((s) => {
        const dayOffset = weekDays.findIndex((d) => d.dateIso === s.date);
        return {
          dayOffset: Math.max(0, dayOffset),
          type: s.type,
          title: s.title,
          estimatedMinutes: s.estimatedMinutes ?? null,
          focusTags: s.focusTags,
          coachNotes: s.coachNotes ?? "",
          runningPlan: s.runningPlan ?? null,
          phases: s.phases,
        };
      });
      await saveTemplate("week", trimmed, { sessions: weekSessions });
      setShowSaveWeekModal(false);
      setSaveWeekName("");
      toast.success(`Semana guardada como plantilla "${trimmed}".`);
    } catch {
      toast.error("No se pudo guardar la plantilla semanal.");
    } finally {
      setSavingWeek(false);
    }
  }

  async function handleApplyWeekTemplate(tplId: string) {
    const tpl = templates.find((w) => w.kind === "week" && w.id === tplId);
    if (!tpl || !profile || isReadOnly) return;
    const rawPayload = tpl.payload as
      | { sessions?: Array<Record<string, unknown>> }
      | Array<Record<string, unknown>>;
    const items = Array.isArray(rawPayload)
      ? rawPayload
      : rawPayload?.sessions ?? [];
    if (items.length === 0) return;

    try {
      const db = getFirebaseDb();
      const batch = writeBatch(db);
      const nowIso = new Date().toISOString();

      items.forEach((item, idx) => {
        const dayOffset = Number(item.dayOffset ?? 0);
        const targetDate = addDaysIso(weekStart, dayOffset);
        const ref = doc(collection(db, "scheduledSessions"));
        batch.set(
          ref,
          JSON.parse(
            JSON.stringify({
              id: ref.id,
              coachId: profile.uid,
              clientId,
              date: targetDate,
              weekStartDate: weekStart,
              order: idx,
              type: item.type ?? "training",
              title: item.title ?? "Sesión",
              estimatedMinutes: item.estimatedMinutes ?? null,
              focusTags: item.focusTags ?? [],
              coachNotes: item.coachNotes ?? "",
              runningPlan: item.runningPlan ?? null,
              sourceTemplateId: tpl.id,
              phases: item.phases ?? [],
              status: "scheduled",
              activeLock: null,
              createdAt: nowIso,
              updatedAt: nowIso,
            })
          )
        );
      });

      await batch.commit();
      toast.success(`Plantilla semanal "${tpl.name}" aplicada a esta semana.`);
      triggerReload();
    } catch {
      toast.error("No se pudo aplicar la plantilla semanal.");
    }
  }

  async function handleAddPrivateNote(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || isReadOnly || !newPrivateNote.trim()) return;
    const nowIso = new Date().toISOString();
    await addDoc(
      collection(getFirebaseDb(), "users", clientId, "privateCoachNotes"),
      {
        authorId: profile.uid,
        content: newPrivateNote.trim(),
        createdAt: nowIso,
        updatedAt: nowIso,
      }
    );
    setNewPrivateNote("");
    triggerReload();
  }

  function shiftMonth(delta: number) {
    setMonthCursor((prev) => {
      const dt = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    });
  }

  async function handleAddBodyMetric(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !clientId || !newWeight || isReadOnly) return;
    setSavingMetric(true);
    try {
      const nowIso = new Date().toISOString();
      await addDoc(
        collection(getFirebaseDb(), "users", clientId, "bodyMetrics"),
        {
          date: getSantiagoTodayIso(),
          weightKg: Number(newWeight),
          notes: newWeightNote.trim() || null,
          recordedBy: profile.uid,
          createdAt: nowIso,
        }
      );
      setNewWeight("");
      setNewWeightNote("");
      triggerReload();
    } finally {
      setSavingMetric(false);
    }
  }

  const progressStats = useMemo(() => {
    const sortedAsc = [...workoutLogs].sort((a, b) =>
      a.completedAt.localeCompare(b.completedAt)
    );
    const totalWorkouts = sortedAsc.length;
    const totalMinutes = Math.round(
      sortedAsc.reduce((acc, l) => acc + (l.durationSec || 0), 0) / 60
    );
    const totalVolumeKg = sortedAsc.reduce(
      (acc, l) => acc + (l.totalVolumeKg || 0),
      0
    );
    const weeks = Array.from(
      new Set(
        sortedAsc.map((l) => getWeekStartMonday(l.completedAt.slice(0, 10)))
      )
    ).sort();

    const prByExercise = new Map<
      string,
      {
        maxWeight: number;
        date: string;
        series: Array<{ label: string; value: number }>;
      }
    >();

    for (const log of sortedAsc) {
      const shortDate = log.scheduledDate.slice(5, 10);
      for (const entry of log.entries ?? []) {
        const maxSetWeight = entry.sets
          .filter((s) => s.completed && s.actualWeight && s.actualWeight > 0)
          .reduce((m, s) => Math.max(m, s.actualWeight || 0), 0);

        if (maxSetWeight <= 0) continue;
        const curr = prByExercise.get(entry.exerciseNameSnapshot) ?? {
          maxWeight: 0,
          date: shortDate,
          series: [],
        };
        curr.series.push({ label: shortDate, value: maxSetWeight });
        if (maxSetWeight >= curr.maxWeight) {
          curr.maxWeight = maxSetWeight;
          curr.date = shortDate;
        }
        prByExercise.set(entry.exerciseNameSnapshot, curr);
      }
    }

    const trainingSessionsUpToToday = allClientSessions.filter(
      (s) => s.type !== "rest" && s.date <= todayIso
    );
    const completedCount = trainingSessionsUpToToday.filter(
      (s) => s.status === "completed"
    ).length;
    const adherencePct =
      trainingSessionsUpToToday.length > 0
        ? Math.round((completedCount / trainingSessionsUpToToday.length) * 100)
        : 0;

    return {
      totalWorkouts,
      totalMinutes,
      totalVolumeKg,
      activeWeeksCount: weeks.length,
      adherencePct,
      prList: Array.from(prByExercise.entries())
        .map(([name, data]) => ({ name, ...data }))
        .sort((a, b) => b.maxWeight - a.maxWeight),
    };
  }, [workoutLogs, allClientSessions, todayIso]);

  const activeExercisePr =
    progressStats.prList.find((p) => p.name === selectedExerciseName) ??
    progressStats.prList[0] ??
    null;

  const selectedDayLogs = useMemo(
    () => workoutLogs.filter((l) => l.scheduledDate === selectedHistoryDate),
    [workoutLogs, selectedHistoryDate]
  );

  const selectedDaySessions = useMemo(
    () => allClientSessions.filter((s) => s.date === selectedHistoryDate),
    [allClientSessions, selectedHistoryDate]
  );

  const blockTemplates = templates.filter((t) => t.kind === "block");
  const routineTemplates = templates.filter((t) => t.kind === "routine");

  const weekTemplateOptions = useMemo<SearchableTemplateOption[]>(() => {
    return templates
      .filter((t) => t.kind === "week")
      .map((w) => {
        const rawPayload = w.payload as
          | { sessions?: Array<Record<string, unknown>> }
          | Array<Record<string, unknown>>;
        const items = Array.isArray(rawPayload)
          ? rawPayload
          : rawPayload?.sessions ?? [];
        return {
          id: w.id,
          name: w.name,
          meta: `${items.length} sesión(es) en la semana`,
        };
      });
  }, [templates]);

  const filteredAssignRoutines = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    const routines = templates.filter((t) => t.kind === "routine");
    if (!q) return routines;
    return routines.filter((tpl) => {
      const raw = (tpl.payload ?? {}) as Partial<ScheduledSessionDoc>;
      const hay = `${tpl.name} ${raw.title ?? ""} ${(raw.focusTags ?? []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [templates, assignSearch]);

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="space-y-4 sm:space-y-6">
        {/* Top Breadcrumb & Client Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 border-b border-border pb-3 sm:pb-4">
          <div className="space-y-2">
            <BackButton label="Volver a alumnos" href="/coach/alumnos" />
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-primary/15 border border-primary/30 text-primary flex items-center justify-center font-display font-bold text-sm sm:text-base uppercase shrink-0 overflow-hidden">
                {client?.photoUrl ? (
                  <img
                    src={client.photoUrl}
                    alt={`${client.firstName} ${client.lastName}`}
                    className="w-full h-full object-cover"
                  />
                ) : client ? (
                  `${client.firstName?.[0] ?? ""}${client.lastName?.[0] ?? ""}`
                ) : (
                  "AL"
                )}
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight truncate leading-none">
                  {client ? `${client.firstName} ${client.lastName}` : "ALUMNO"}
                </h1>
                <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 truncate">
                  {client?.email}
                  {client?.clientProfile?.goal
                    ? ` · Objetivo: ${client.clientProfile.goal}`
                    : ""}
                  {isReadOnly
                    ? ` · Alumno de ${ownerCoachName || "otro entrenador"} (Solo lectura)`
                    : ""}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 w-full sm:w-auto shrink-0">
            <Button
              size="sm"
              variant={activeTab === "planner" ? "default" : "outline"}
              onClick={() => setActiveTab("planner")}
              className="h-8 sm:h-9 w-full rounded-lg text-[11px] sm:text-xs justify-center px-2 sm:px-3 whitespace-nowrap"
            >
              Rutinas
            </Button>
            <Button
              size="sm"
              variant={activeTab === "history" ? "default" : "outline"}
              onClick={() => setActiveTab("history")}
              className="h-8 sm:h-9 w-full rounded-lg text-[11px] sm:text-xs justify-center px-2 sm:px-3 whitespace-nowrap"
            >
              Historial
            </Button>
            <Button
              size="sm"
              variant={activeTab === "progress" ? "default" : "outline"}
              onClick={() => setActiveTab("progress")}
              className="h-8 sm:h-9 w-full rounded-lg text-[11px] sm:text-xs justify-center px-2 sm:px-3 whitespace-nowrap"
            >
              Progreso
            </Button>
            <Button
              size="sm"
              variant={activeTab === "assessment" ? "default" : "outline"}
              onClick={() => setActiveTab("assessment")}
              className="h-8 sm:h-9 w-full rounded-lg text-[11px] sm:text-xs justify-center px-2 sm:px-3 whitespace-nowrap"
            >
              Evaluación
            </Button>
            <Button
              size="sm"
              variant={activeTab === "tactical" ? "default" : "outline"}
              onClick={() => setActiveTab("tactical")}
              className="h-8 sm:h-9 w-full rounded-lg text-[11px] sm:text-xs justify-center px-2 sm:px-3 whitespace-nowrap"
            >
              Pizarras
            </Button>
            <Button
              size="sm"
              variant={activeTab === "notes" ? "default" : "outline"}
              onClick={() => setActiveTab("notes")}
              className="h-8 sm:h-9 w-full rounded-lg text-[11px] sm:text-xs justify-center px-2 sm:px-3 whitespace-nowrap"
            >
              Notas
            </Button>
          </div>
        </div>

        {activeTab === "planner" && (
          <>
            {editingDate ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <BackButton
                    label="Volver al planificador"
                    onClick={() => {
                      setEditingDate(null);
                      setEditingSession(null);
                    }}
                  />
                  <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    {editingSession ? "Editar rutina asignada" : "Nueva rutina"} · Fecha:{" "}
                    <span className="text-foreground tabular-metrics">
                      {editingDate}
                    </span>
                  </div>
                </div>
                <SessionEditor
                  initialSession={editingSession ?? undefined}
                  exercises={exercises}
                  tacticalBoards={tacticalBoards}
                  blockTemplates={blockTemplates}
                  routineTemplates={routineTemplates}
                  submitLabel={
                    editingSession
                      ? "Guardar cambios"
                      : "Guardar y asignar al día"
                  }
                  onSave={handleSaveSession}
                  onSaveBlockTemplate={async (name: string, blk: SessionBlock) =>
                    saveTemplate(
                      "block",
                      name,
                      blk as unknown as Record<string, unknown>
                    )
                  }
                  onSaveRoutineTemplate={async (name, routine) =>
                    saveTemplate(
                      "routine",
                      name,
                      routine as unknown as Record<string, unknown>
                    )
                  }
                  onCancel={() => {
                    setEditingDate(null);
                    setEditingSession(null);
                  }}
                />
              </div>
            ) : (
              <div className="space-y-5">
                {/* Calendar Controls & View Switcher (Semanal vs Mensual/Historial) */}
                <div className="rounded-2xl border border-border bg-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex rounded-lg border border-border p-0.5 bg-secondary/40">
                      <button
                        type="button"
                        onClick={() => setCalendarView("week")}
                        className="px-3 py-1 rounded-md text-xs font-semibold transition-colors"
                        style={{
                          backgroundColor:
                            calendarView === "week"
                              ? "var(--brand-accent)"
                              : "transparent",
                          color:
                            calendarView === "week"
                              ? "var(--brand-accent-fg)"
                              : "var(--muted-foreground)",
                        }}
                      >
                        Semanal
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalendarView("month")}
                        className="px-3 py-1 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1"
                        style={{
                          backgroundColor:
                            calendarView === "month"
                              ? "var(--brand-accent)"
                              : "transparent",
                          color:
                            calendarView === "month"
                              ? "var(--brand-accent-fg)"
                              : "var(--muted-foreground)",
                        }}
                      >
                        <CalendarDays className="h-3.5 w-3.5" />
                        Mensual / Historial
                      </button>
                    </div>

                    {calendarView === "week" ? (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => setWeekStart((w) => shiftWeek(w, -1))}
                          aria-label="Semana anterior"
                          className="h-8 w-8"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <div className="px-1">
                          <div className="text-sm font-bold tabular-metrics">
                            {formatWeekRangeLabel(weekStart)}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{
                                backgroundColor: weekUnlocked
                                  ? "var(--brand-accent)"
                                  : "var(--muted-foreground)",
                              }}
                            />
                            {weekUnlocked
                              ? "Visible para el alumno"
                              : "Bloqueada hasta lunes 00:00 (CL)"}
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => setWeekStart((w) => shiftWeek(w, 1))}
                          aria-label="Semana siguiente"
                          className="h-8 w-8"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => shiftMonth(-1)}
                          aria-label="Mes anterior"
                          className="h-8 w-8"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <div className="text-sm font-bold uppercase tracking-wide px-2">
                          {monthLabel}
                        </div>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => shiftMonth(1)}
                          aria-label="Mes siguiente"
                          className="h-8 w-8"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {!isReadOnly && calendarView === "week" && (
                    <div className="flex flex-wrap items-center gap-2">
                      {weekTemplateOptions.length > 0 && (
                        <TemplateSearchPicker
                          options={weekTemplateOptions}
                          onSelect={(id) => void handleApplyWeekTemplate(id)}
                          buttonLabel="Aplicar semana plantilla"
                          searchPlaceholder="Buscar semana por nombre..."
                          emptyLabel="No se encontraron semanas."
                          variant="outline"
                          align="right"
                        />
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={sessions.length === 0}
                        onClick={openSaveWeekModal}
                        className="text-xs h-9 rounded-full px-3.5"
                      >
                        Guardar semana
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={sessions.length === 0}
                        onClick={handleDuplicateWeekToNext}
                        className="text-xs h-9 rounded-full px-3.5 gap-1.5"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Duplicar a próx. semana
                      </Button>
                    </div>
                  )}
                </div>

                {loading ? (
                  <WeekPlannerSkeleton />
                ) : calendarView === "week" ? (
                  /* 7-DAY WEEKLY VIEW (spacious responsive cards) */
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {weekDays.map((day) => {
                      const daySessions = sessions.filter(
                        (s) => s.date === day.dateIso
                      );
                      return (
                        <div
                          key={day.dateIso}
                          className="rounded-2xl border bg-card p-3.5 flex flex-col justify-between gap-3 min-h-[230px]"
                          style={{
                            borderColor: day.isToday
                              ? "var(--brand-accent-border)"
                              : "var(--border)",
                          }}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-baseline justify-between border-b border-border pb-2">
                              <span
                                className="text-xs font-bold uppercase tracking-wider"
                                style={{
                                  color: day.isToday
                                    ? "var(--brand-accent)"
                                    : "var(--foreground)",
                                }}
                              >
                                {day.label} {day.dayNumber}
                              </span>
                              <span className="text-xs text-muted-foreground tabular-metrics">
                                {daySessions.length}
                              </span>
                            </div>

                            {daySessions.length === 0 ? (
                              <div className="text-xs text-muted-foreground/70 py-3">
                                Sin asignar
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {daySessions.map((sess) => {
                                  const totalExercises = sess.phases.reduce(
                                    (acc, ph) =>
                                      acc +
                                      ph.blocks.reduce(
                                        (bAcc, b) => bAcc + b.items.length,
                                        0
                                      ),
                                    0
                                  );
                                  return (
                                    <div
                                      key={sess.id}
                                      className="rounded-xl border border-border bg-secondary/40 p-2.5 space-y-1.5"
                                    >
                                      <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted-foreground">
                                        <span
                                          className="h-1.5 w-1.5 rounded-full shrink-0"
                                          style={{
                                            backgroundColor:
                                              sess.type === "tactical"
                                                ? "var(--brand-complementary)"
                                                : sess.type === "rest"
                                                ? "var(--muted-foreground)"
                                                : "var(--brand-accent)",
                                          }}
                                        />
                                        <span className="truncate">
                                          {sess.type === "rest"
                                            ? "Descanso"
                                            : `${sess.estimatedMinutes ?? 45} min · ${totalExercises} ítem(s)`}
                                        </span>
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => setPreviewSession(sess)}
                                        className="text-left text-xs font-bold leading-snug hover:text-brand-accent transition-colors block w-full"
                                      >
                                        {sess.title}
                                      </button>

                                      <div className="flex items-center justify-between pt-1 border-t border-border/60 text-xs">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setPreviewSession(sess)
                                          }
                                          className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                                          title="Vista previa completa"
                                        >
                                          <Eye className="h-3.5 w-3.5" />
                                          Ver
                                        </button>

                                        {!isReadOnly && (
                                          <div className="flex items-center gap-2.5">
                                            {sess.type !== "rest" && (
                                              <Link
                                                href={`/coach/sesion-en-vivo/${sess.id}`}
                                                className="text-brand-accent hover:underline font-semibold"
                                                title="Dirigir y registrar en vivo"
                                              >
                                                En vivo
                                              </Link>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingSession(sess);
                                                setEditingDate(day.dateIso);
                                              }}
                                              className="text-foreground hover:text-brand-accent font-medium"
                                            >
                                              Editar
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleDeleteSession(sess.id)
                                              }
                                              className="text-muted-foreground hover:text-destructive"
                                              title="Eliminar"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {!isReadOnly && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setAssignSearch("");
                                setAssignModalDate(day.dateIso);
                              }}
                              className="w-full text-xs h-8 gap-1"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Asignar
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* FULL MONTHLY CALENDAR & HISTORY VIEW */
                  <div className="rounded-2xl border border-border bg-card overflow-hidden">
                    <div className="grid grid-cols-7 border-b border-border bg-secondary/30 text-center text-xs font-bold uppercase tracking-wider text-muted-foreground py-2">
                      {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map(
                        (d) => (
                          <div key={d}>{d}</div>
                        )
                      )}
                    </div>
                    <div className="grid grid-cols-7 divide-x divide-y divide-border">
                      {monthCells.map((cell, idx) => {
                        if (!cell.dateIso) {
                          return (
                            <div
                              key={`empty_${idx}`}
                              className="min-h-[96px] bg-secondary/10"
                            />
                          );
                        }
                        const daySess = allClientSessions.filter(
                          (s) => s.date === cell.dateIso
                        );
                        const isToday = cell.dateIso === todayIso;
                        return (
                          <div
                            key={cell.dateIso}
                            className="min-h-[96px] p-2 flex flex-col justify-between gap-1.5"
                            style={{
                              backgroundColor: isToday
                                ? "var(--brand-accent-soft)"
                                : "transparent",
                            }}
                          >
                            <div className="flex items-center justify-between">
                              <span
                                className="text-xs font-bold tabular-metrics"
                                style={{
                                  color: isToday
                                    ? "var(--brand-accent)"
                                    : "var(--foreground)",
                                }}
                              >
                                {cell.dayNum}
                              </span>
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAssignSearch("");
                                    setAssignModalDate(cell.dateIso);
                                  }}
                                  title="Asignar rutina este día"
                                  className="text-xs text-muted-foreground hover:text-brand-accent"
                                >
                                  +
                                </button>
                              )}
                            </div>

                            <div className="space-y-1">
                              {daySess.map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => setPreviewSession(s)}
                                  className="w-full text-left truncate rounded px-1.5 py-0.5 text-xs font-medium bg-secondary/70 hover:bg-secondary transition-colors flex items-center gap-1"
                                >
                                  <span
                                    className="h-1.5 w-1.5 rounded-full shrink-0"
                                    style={{
                                      backgroundColor:
                                        s.status === "completed"
                                          ? "var(--brand-accent)"
                                          : s.type === "tactical"
                                          ? "var(--brand-complementary)"
                                          : "var(--muted-foreground)",
                                    }}
                                  />
                                  <span className="truncate">{s.title}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* History Calendar & Day Inspector Tab */}
        {activeTab === "history" && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={historyViewMode === "calendar" ? "default" : "outline"}
                  onClick={() => setHistoryViewMode("calendar")}
                  className="text-xs gap-1.5"
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Calendario
                </Button>
                <Button
                  size="sm"
                  variant={historyViewMode === "list" ? "default" : "outline"}
                  onClick={() => setHistoryViewMode("list")}
                  className="text-xs"
                >
                  Lista reciente ({workoutLogs.length})
                </Button>
              </div>

              {historyViewMode === "calendar" && (
                <div className="flex items-center gap-2">
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => shiftMonth(-1)}
                    aria-label="Mes anterior"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <div className="px-2 text-sm font-bold uppercase tracking-wider min-w-[140px] text-center">
                    {monthLabel}
                  </div>
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => shiftMonth(1)}
                    aria-label="Mes siguiente"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>

            {historyViewMode === "calendar" ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Interactive Monthly Calendar */}
                <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3 h-fit">
                  <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase tracking-wider text-muted-foreground pb-2 border-b border-border">
                    {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map(
                      (lbl) => (
                        <div key={lbl}>{lbl}</div>
                      )
                    )}
                  </div>

                  <div className="grid grid-cols-7 gap-1.5">
                    {monthCells.map((cell, idx) => {
                      if (!cell.dateIso) {
                        return (
                          <div
                            key={`hist_empty_${idx}`}
                            className="aspect-square rounded-xl bg-secondary/15"
                          />
                        );
                      }
                      const dIso = cell.dateIso;
                      const daySess = allClientSessions.filter(
                        (s) => s.date === dIso
                      );
                      const dayLogs = workoutLogs.filter(
                        (l) => l.scheduledDate === dIso
                      );
                      const hasCompleted =
                        dayLogs.length > 0 ||
                        daySess.some(
                          (s) => s.type !== "rest" && s.status === "completed"
                        );
                      const hasMissed = daySess.some(
                        (s) => s.type !== "rest" && s.status === "missed"
                      );
                      const hasScheduled = daySess.some(
                        (s) =>
                          s.type !== "rest" &&
                          (s.status === "scheduled" ||
                            s.status === "in_progress")
                      );
                      const hasRestOnly =
                        daySess.length > 0 &&
                        daySess.every((s) => s.type === "rest");
                      const isSelected = selectedHistoryDate === dIso;
                      const isToday = dIso === todayIso;

                      return (
                        <button
                          key={dIso}
                          type="button"
                          onClick={() => setSelectedHistoryDate(dIso)}
                          className={`aspect-square rounded-xl border p-1.5 flex flex-col items-center justify-between transition-colors ${
                            isSelected
                              ? "border-brand-accent bg-brand-accent/15"
                              : isToday
                              ? "border-foreground/40 bg-secondary/40"
                              : "border-border/70 bg-background/40 hover:bg-secondary/40"
                          }`}
                        >
                          <span
                            className={`text-xs font-bold tabular-metrics ${
                              isSelected || isToday
                                ? "text-foreground"
                                : "text-muted-foreground"
                            }`}
                          >
                            {cell.dayNum}
                          </span>

                          <div className="flex items-center gap-1 min-h-[8px]">
                            {hasCompleted && (
                              <span
                                className="h-2 w-2 rounded-full bg-brand-accent"
                                title="Completado"
                              />
                            )}
                            {hasMissed && (
                              <span
                                className="h-2 w-2 rounded-full bg-destructive"
                                title="No completado"
                              />
                            )}
                            {hasScheduled && (
                              <span
                                className="h-2 w-2 rounded-full bg-foreground/70"
                                title="Programado"
                              />
                            )}
                            {hasRestOnly && !hasCompleted && (
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60"
                                title="Descanso"
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Legend */}
                  <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-border text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-brand-accent" />
                      Completado
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-foreground/70" />
                      Programado
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-destructive" />
                      No completado
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />
                      Descanso
                    </span>
                  </div>
                </div>

                {/* Selected Day Inspector */}
                <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 flex flex-col gap-4 lg:h-full lg:max-h-[540px]">
                  <div className="border-b border-border pb-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                        Detalle del día
                      </div>
                      <h3 className="font-display text-2xl font-extrabold uppercase mt-0.5 tabular-metrics">
                        {selectedHistoryDate}
                      </h3>
                    </div>
                    {!isReadOnly && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingDate(selectedHistoryDate);
                          setEditingSession(null);
                          setActiveTab("planner");
                        }}
                        className="text-xs gap-1"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Agregar
                      </Button>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto pr-1">
                  {selectedDayLogs.length === 0 &&
                  selectedDaySessions.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">
                      Sin sesiones ni entrenamientos registrados en esta fecha.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Completed logs for this date */}
                      {selectedDayLogs.map((log) => {
                        const matchedSess = selectedDaySessions.find(
                          (s) => s.id === log.sessionId
                        );
                        return (
                          <div key={log.id} className="space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-accent">
                                  <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
                                  Completado ·{" "}
                                  {Math.round(log.durationSec / 60)} min
                                </div>
                                <div className="text-sm font-bold mt-0.5 flex items-center gap-2">
                                  <span>
                                    {matchedSess?.title ||
                                      `Sesión del ${log.scheduledDate}`}
                                  </span>
                                  {matchedSess && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPreviewSession(matchedSess)
                                      }
                                      className="text-[11px] font-semibold text-brand-accent hover:underline shrink-0"
                                    >
                                      Ver detalle
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="text-right tabular-metrics">
                                <div className="text-sm font-black text-brand-accent">
                                  {log.entries.reduce(
                                    (acc, e) =>
                                      acc +
                                      e.sets.filter((s) => s.completed).length,
                                    0
                                  )}
                                  /
                                  {log.entries.reduce(
                                    (acc, e) => acc + e.sets.length,
                                    0
                                  )}{" "}
                                  series
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  {log.completedByRole === "client"
                                    ? "Por alumno"
                                    : "Presencial coach"}
                                </div>
                              </div>
                            </div>

                            <div className="divide-y divide-border/60 text-xs border-t border-border/60">
                              {log.entries.map((ent) => (
                                <div
                                  key={ent.itemId}
                                  className="py-2 space-y-1"
                                >
                                  <div className="font-semibold">
                                    {ent.exerciseNameSnapshot}
                                    {ent.substitutedFromName && (
                                      <span className="text-muted-foreground font-normal">
                                        {" "}
                                        (en lugar de {ent.substitutedFromName})
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground tabular-metrics">
                                    {ent.sets.map((s) => (
                                      <span key={s.setNumber}>
                                        S{s.setNumber}:{" "}
                                        <strong className="text-foreground">
                                          {formatLoggedSetValue(s)}
                                        </strong>
                                        {s.prescribedWeight &&
                                        s.actualWeight &&
                                        s.prescribedWeight !== s.actualWeight
                                          ? ` (obj. ${s.prescribedWeight}kg)`
                                          : ""}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>

                            {log.clientFeedback && (
                              <div className="text-xs border-l-2 border-brand-accent pl-3 py-1 text-muted-foreground">
                                <strong>Feedback:</strong> {log.clientFeedback}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/* Scheduled / Rest / Missed sessions without a log */}
                      {selectedDaySessions
                        .filter(
                          (s) =>
                            !selectedDayLogs.some((l) => l.sessionId === s.id)
                        )
                        .map((sess) => (
                          <div
                            key={sess.id}
                            className="rounded-xl border border-border bg-secondary/25 p-3.5 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                {sess.type === "rest"
                                  ? "Descanso activo"
                                  : sess.status === "missed"
                                  ? "No completada"
                                  : "Programada"}
                              </span>
                              {sess.estimatedMinutes ? (
                                <span className="text-[11px] text-muted-foreground tabular-metrics">
                                  {sess.estimatedMinutes} min
                                </span>
                              ) : null}
                            </div>
                            <div className="text-sm font-bold">
                              {sess.title}
                            </div>
                            {sess.coachNotes && (
                              <p className="text-xs text-muted-foreground">
                                {sess.coachNotes}
                              </p>
                            )}
                            <div className="flex items-center gap-2 pt-1">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setPreviewSession(sess)}
                                className="text-xs gap-1 h-7"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Ver rutina
                              </Button>
                              {!isReadOnly && sess.type !== "rest" && (
                                <Link
                                  href={`/coach/sesion-en-vivo/${sess.id}`}
                                  className="inline-flex h-7 items-center rounded-md bg-brand-accent px-2.5 text-[11px] font-bold uppercase text-black"
                                >
                                  Iniciar presencial
                                </Link>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                  </div>
                </div>
              </div>
            ) : (
              /* Compact Recent List View */
              <div className="rounded-2xl border border-border bg-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-border text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Entrenamientos completados ({workoutLogs.length})
                </div>
                {workoutLogs.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    Este alumno todavía no registra entrenamientos completados.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {workoutLogs.map((log) => (
                      <details key={log.id} className="group">
                        <summary className="px-4 sm:px-5 py-3.5 cursor-pointer list-none flex items-center justify-between gap-3 hover:bg-secondary/30 transition-colors">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span className="h-2 w-2 rounded-full bg-brand-accent shrink-0" />
                            <div className="min-w-0">
                              <div className="text-sm font-bold truncate">
                                {allClientSessions.find(
                                  (s) => s.id === log.sessionId
                                )?.title || `Sesión del ${log.scheduledDate}`}
                              </div>
                              <div className="text-xs text-muted-foreground tabular-metrics">
                                {log.scheduledDate} ·{" "}
                                {Math.round(log.durationSec / 60)} min ·{" "}
                                {log.entries.length} ejercicios
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <div className="text-right tabular-metrics">
                              <div className="text-sm font-black text-brand-accent">
                                {log.entries.reduce(
                                  (acc, e) =>
                                    acc +
                                    e.sets.filter((s) => s.completed).length,
                                  0
                                )}
                                /
                                {log.entries.reduce(
                                  (acc, e) => acc + e.sets.length,
                                  0
                                )}{" "}
                                series
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {log.completedByRole === "client"
                                  ? "Alumno"
                                  : "Coach"}
                              </div>
                            </div>
                            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180 shrink-0" />
                          </div>
                        </summary>
                        <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-border/50 bg-secondary/15 space-y-2 text-xs">
                          {log.entries.map((ent) => (
                            <div key={ent.itemId} className="py-1.5 space-y-1">
                              <div className="font-semibold flex flex-wrap items-center gap-1.5">
                                <span>{ent.exerciseNameSnapshot}</span>
                                {ent.substitutedFromName && (
                                  <span className="text-[11px] font-normal text-muted-foreground">
                                    (en lugar de {ent.substitutedFromName})
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1.5 text-muted-foreground tabular-metrics">
                                {ent.sets.map((s) => (
                                  <span
                                    key={s.setNumber}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] ${
                                      s.completed
                                        ? "border-border bg-card text-foreground"
                                        : "border-border/50 bg-secondary/40 text-muted-foreground line-through"
                                    }`}
                                  >
                                    <span className="text-muted-foreground font-semibold">
                                      S{s.setNumber}
                                    </span>
                                    <strong className="text-foreground">
                                      {formatLoggedSetValue(s)}
                                    </strong>
                                    {s.prescribedWeight != null &&
                                      s.actualWeight != null &&
                                      s.prescribedWeight !== s.actualWeight && (
                                        <span className="text-[10px] text-muted-foreground">
                                          (obj. {s.prescribedWeight}kg)
                                        </span>
                                      )}
                                    {s.actualRpe != null && (
                                      <span className="text-[10px] text-brand-accent font-semibold">
                                        RPE {s.actualRpe}
                                      </span>
                                    )}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                          {log.clientFeedback && (
                            <div className="border-l-2 border-brand-accent pl-3 py-1 text-muted-foreground">
                              <strong>Feedback:</strong> {log.clientFeedback}
                            </div>
                          )}
                        </div>
                      </details>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Progress, PR Charts, Body Weight & Reports Tab */}
        {activeTab === "progress" && (
          <div className="space-y-6">
            {/* Monochrome Editorial Telemetry Strip */}
            <div className="rounded-2xl border border-border bg-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border">
              <div className="p-4">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
                  Entrenamientos
                </div>
                <div className="text-2xl font-black tabular-metrics mt-1.5">
                  {progressStats.totalWorkouts}
                </div>
              </div>
              <div className="p-4">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="h-1.5 w-1.5 rounded-full bg-foreground" />
                  Adherencia
                </div>
                <div className="text-2xl font-black tabular-metrics mt-1.5">
                  {progressStats.adherencePct}%
                </div>
              </div>
              <div className="p-4">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-complementary" />
                  Semanas activas
                </div>
                <div className="text-2xl font-black tabular-metrics mt-1.5">
                  {progressStats.activeWeeksCount}
                </div>
              </div>
              <div className="p-4">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                  Volumen promedio
                </div>
                <div className="text-2xl font-black tabular-metrics mt-1.5">
                  {(progressStats.totalWorkouts > 0
                    ? Math.round(
                        progressStats.totalVolumeKg / progressStats.totalWorkouts
                      )
                    : 0
                  ).toLocaleString("es-CL")}{" "}
                  kg
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5 tabular-metrics">
                  por rutina ({progressStats.totalWorkouts} sesiones)
                </div>
              </div>
            </div>

            {/* PR Evolution + Body Weight Charts (matching student /progreso) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                      Evolución de carga máxima
                    </div>
                    <h2 className="font-display text-2xl font-extrabold uppercase mt-0.5">
                      RÉCORDS PERSONALES (PR)
                    </h2>
                  </div>

                  {progressStats.prList.length > 0 && (
                    <select
                      value={activeExercisePr?.name ?? ""}
                      onChange={(e) => setSelectedExerciseName(e.target.value)}
                      className="w-full sm:w-auto sm:max-w-[260px] min-w-0 max-w-full truncate rounded-xl border border-input bg-secondary px-3 py-2 text-xs"
                    >
                      {progressStats.prList.map((pr) => (
                        <option key={pr.name} value={pr.name}>
                          {pr.name} (PR: {pr.maxWeight} kg)
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <SimpleLineChart
                  data={activeExercisePr?.series ?? []}
                  unit="kg"
                  emptyLabel="Cuando el alumno complete entrenamientos con carga, aquí aparecerá su curva de progresión y PRs."
                />

                {progressStats.prList.length > 0 && (
                  <div className="divide-y divide-border pt-2 border-t border-border">
                    {progressStats.prList.slice(0, 8).map((pr) => (
                      <button
                        key={pr.name}
                        type="button"
                        onClick={() => setSelectedExerciseName(pr.name)}
                        className={`w-full py-2 px-1.5 flex items-center justify-between text-xs text-left rounded transition-colors ${
                          activeExercisePr?.name === pr.name
                            ? "bg-secondary/50"
                            : "hover:bg-secondary/30"
                        }`}
                      >
                        <span className="font-semibold">{pr.name}</span>
                        <span className="tabular-metrics font-bold text-brand-accent">
                          {pr.maxWeight} kg · {pr.date}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-4 h-fit">
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Seguimiento corporal
                  </div>
                  <h2 className="font-display text-2xl font-extrabold uppercase mt-0.5">
                    PESO CORPORAL
                  </h2>
                </div>

                <SimpleLineChart
                  data={bodyMetrics.map((m) => ({
                    label: m.date.slice(5, 10),
                    value: m.weightKg,
                  }))}
                  unit="kg"
                  emptyLabel="Sin registros de peso corporal todavía."
                />

                {!isReadOnly && (
                  <form
                    onSubmit={handleAddBodyMetric}
                    className="space-y-2.5 pt-3 border-t border-border"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        required
                        type="number"
                        step="0.1"
                        min={20}
                        max={300}
                        value={newWeight}
                        onChange={(e) => setNewWeight(e.target.value)}
                        placeholder="Peso (kg)"
                        className="rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm tabular-metrics"
                      />
                      <input
                        value={newWeightNote}
                        onChange={(e) => setNewWeightNote(e.target.value)}
                        placeholder="Nota opcional"
                        className="rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={savingMetric}
                      className="w-full rounded-full font-bold uppercase tracking-wider h-9 text-xs"
                    >
                      {savingMetric ? "Guardando..." : "Registrar peso de hoy"}
                    </Button>
                  </form>
                )}
              </div>
            </div>

            {/* Downloadable Reports Bar */}
            <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    1. Informe histórico (cargas reales y evolución)
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Elige un rango de fechas o todo el historial para exportar.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={reportRange}
                    onChange={(e) =>
                      setReportRange(
                        e.target.value as "30d" | "90d" | "all" | "custom"
                      )
                    }
                    className="rounded-xl border border-input bg-secondary px-3 py-1.5 text-xs font-medium"
                  >
                    <option value="30d">Últimos 30 días</option>
                    <option value="90d">Últimos 90 días</option>
                    <option value="all">Todo el tiempo</option>
                    <option value="custom">Rango personalizado</option>
                  </select>

                  {reportRange === "custom" && (
                    <>
                      <input
                        type="date"
                        value={reportFrom}
                        onChange={(e) => setReportFrom(e.target.value)}
                        className="rounded-xl border border-input bg-secondary px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="date"
                        value={reportTo}
                        onChange={(e) => setReportTo(e.target.value)}
                        className="rounded-xl border border-input bg-secondary px-2.5 py-1.5 text-xs"
                      />
                    </>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!client}
                    onClick={() => {
                      if (!client) return;
                      const range =
                        reportRange === "all"
                          ? undefined
                          : reportRange === "custom"
                          ? { from: reportFrom || undefined, to: reportTo || undefined }
                          : {
                              from: addDaysIso(
                                todayIso,
                                reportRange === "30d" ? -30 : -90
                              ),
                              to: todayIso,
                            };
                      downloadWorkoutHistoryCsv(client, workoutLogs, range);
                    }}
                    className="text-xs gap-1.5"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Excel (.csv)
                  </Button>
                  <Button
                    size="sm"
                    disabled={!client}
                    onClick={() => {
                      if (!client) return;
                      const range =
                        reportRange === "all"
                          ? undefined
                          : reportRange === "custom"
                          ? { from: reportFrom || undefined, to: reportTo || undefined }
                          : {
                              from: addDaysIso(
                                todayIso,
                                reportRange === "30d" ? -30 : -90
                              ),
                              to: todayIso,
                            };
                      openPrintableClientReport(
                        client,
                        brand.brandName,
                        sessions,
                        workoutLogs,
                        range
                      );
                    }}
                    className="rounded-full text-xs font-bold uppercase gap-1.5 px-4"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    PDF histórico
                  </Button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-brand-accent">
                    2. Informe semanal ({formatWeekRangeLabel(weekStart)})
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Planificación completa de la semana con ejercicios y series,
                    lista para enviar el lunes.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!client}
                    onClick={async () => {
                      if (!client) return;
                      const txt = buildWeeklyWhatsAppSummary(
                        client,
                        brand.brandName,
                        formatWeekRangeLabel(weekStart),
                        sessions
                      );
                      await navigator.clipboard.writeText(txt);
                      setCopiedWeekly(true);
                      setTimeout(() => setCopiedWeekly(false), 2500);
                    }}
                    className="text-xs gap-1.5"
                  >
                    {copiedWeekly ? "¡Copiado para WhatsApp!" : "Copiar para WhatsApp"}
                  </Button>
                  <Button
                    size="sm"
                    disabled={!client}
                    onClick={() =>
                      client &&
                      openPrintableWeeklyPlanReport(
                        client,
                        brand.brandName,
                        formatWeekRangeLabel(weekStart),
                        sessions
                      )
                    }
                    className="rounded-full text-xs font-bold uppercase gap-1.5 px-4"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    PDF semanal
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Assessment Tab (Anthropometry, Mobility/ROM & Baseline Benchmarks) */}
        {activeTab === "assessment" && (
          <ClientAssessmentPanel
            clientId={clientId}
            clientName={
              client ? `${client.firstName} ${client.lastName}` : "el alumno"
            }
            exercises={exercises}
            isReadOnly={isReadOnly}
            autoOpenNew={autoOpenAssessment}
            onAssessmentSaved={triggerReload}
          />
        )}

        {activeTab === "progress" && (
          <RunningTrackerPanel
            clientId={clientId}
            initialIntervalsAthleteId={client?.intervalsAthleteId ?? null}
            canEditIntervalsId={!isReadOnly}
          />
        )}

        {/* Tactical Folders & Loose Plays Tab */}
        {activeTab === "tactical" && client && profile && (
          <ClientTacticalAssignmentsPanel
            clientId={clientId}
            coachId={client.coachId || profile.uid}
            isMaster={profile.role === "master"}
          />
        )}

        {/* Notes Tab */}
        {activeTab === "notes" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Solo entrenador (invisible para el alumno)
                </div>
                <h2 className="font-display text-2xl font-extrabold uppercase mt-0.5">
                  NOTAS PRIVADAS
                </h2>
              </div>

              {!isReadOnly && (
                <form onSubmit={handleAddPrivateNote} className="space-y-2">
                  <textarea
                    rows={2}
                    value={newPrivateNote}
                    onChange={(e) => setNewPrivateNote(e.target.value)}
                    placeholder="Observaciones internas, seguimiento clínico o comercial..."
                    className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    className="rounded-full text-xs font-bold uppercase"
                  >
                    Guardar nota privada
                  </Button>
                </form>
              )}

              <div className="divide-y divide-border">
                {privateNotes.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-3">
                    Sin notas privadas registradas.
                  </p>
                ) : (
                  privateNotes.map((n) => (
                    <div key={n.id} className="py-3 space-y-1">
                      <p className="text-sm leading-relaxed">{n.content}</p>
                      <div className="text-xs text-muted-foreground tabular-metrics">
                        {new Date(n.createdAt).toLocaleString("es-CL")}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <SharedNotesConversation
              clientId={clientId}
              readOnly={isReadOnly}
              clientInfo={{
                name: client
                  ? `${client.firstName} ${client.lastName}`.trim()
                  : "Alumno",
                photoUrl: client?.photoUrl ?? null,
              }}
              coachInfo={{
                name: isReadOnly
                  ? ownerCoachName || "Entrenador"
                  : profile
                  ? `${profile.firstName} ${profile.lastName}`.trim()
                  : "Entrenador",
                photoUrl: isReadOnly ? null : profile?.photoUrl ?? null,
              }}
              title="CONVERSACIÓN CON EL ALUMNO"
              subtitle="Visible para ambos · Puedes enviar enlaces"
              emptyText="Sin mensajes todavía. Escribe aquí para responder consultas o dejar indicaciones al alumno."
              placeholder="Escribe una indicación o respuesta..."
            />
          </div>
        )}

        {/* Session Preview Modal (View full day with thumbnails & tactical boards without editing) */}
        {previewSession && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 px-4 sm:px-6 backdrop-blur-sm"
            style={{
              paddingTop: "calc(env(safe-area-inset-top) + 1rem)",
              paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)",
            }}
            onClick={() => setPreviewSession(null)}
          >
            <div
              className="w-full max-w-2xl rounded-2xl border border-border bg-card max-h-full flex flex-col overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-border p-4 sm:p-6 shrink-0">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs uppercase tracking-widest text-muted-foreground">
                    <span>{previewSession.date}</span>
                    {previewSession.estimatedMinutes && (
                      <span>· {previewSession.estimatedMinutes} min</span>
                    )}
                    {previewSession.focusTags.length > 0 && (
                      <span>· {previewSession.focusTags.join(", ")}</span>
                    )}
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight mt-1 break-words">
                    {previewSession.title}
                  </h2>
                  {previewSession.coachNotes && (
                    <p className="text-xs sm:text-sm text-muted-foreground mt-1.5">
                      {previewSession.coachNotes}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isReadOnly && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const s = previewSession;
                        setPreviewSession(null);
                        setEditingSession(s);
                        setEditingDate(s.date);
                      }}
                    >
                      Editar
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => setPreviewSession(null)}
                    aria-label="Cerrar vista previa"
                    className="h-8 w-8"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-8 space-y-5">
              {previewSession.type === "rest" ? (
                <p className="text-sm text-muted-foreground">
                  Día de descanso programado.
                </p>
              ) : (
                <div className="space-y-4">
                  {flattenSessionBlocks(previewSession.phases)
                    .filter((b) => b.items.length > 0)
                    .map((blk) => (
                      <div
                        key={blk.id}
                        className="rounded-xl border border-border bg-secondary/20 p-3.5 sm:p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-brand-accent">
                            {blk.name}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {BLOCK_FORMAT_LABELS[blk.format]}
                            {blk.rounds ? ` · ${blk.rounds} rondas` : ""}
                            {blk.timeCapSec ? ` · ${blk.timeCapSec}s` : ""}
                          </span>
                        </div>

                        <div className="divide-y divide-border">
                          {blk.items.map((item, idx) => {
                            const ex = item.exerciseId
                              ? exercisesById.get(item.exerciseId)
                              : undefined;
                            const board = item.tacticalBoardId
                              ? boardsById.get(item.tacticalBoardId)
                              : undefined;
                            const thumb = ex?.youtubeVideoId
                              ? getYouTubeThumbnailUrl(ex.youtubeVideoId)
                              : ex?.fallbackMediaUrl;
                            const s0 = item.sets[0];

                            return (
                              <div key={item.id} className="py-3 space-y-2.5">
                                <div className="flex items-start gap-3">
                                  {item.itemType === "exercise" && (
                                    <div className="w-20 aspect-video rounded-lg overflow-hidden border border-border bg-secondary shrink-0">
                                      {thumb ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                          src={thumb}
                                          alt={item.exerciseNameSnapshot}
                                          className="h-full w-full object-cover"
                                        />
                                      ) : (
                                        <BrandMediaPlaceholder compact />
                                      )}
                                    </div>
                                  )}

                                  <div className="flex-1 min-w-0">
                                    <div className="text-sm font-bold">
                                      {idx + 1}. {item.exerciseNameSnapshot}
                                    </div>

                                    {item.itemType === "tactical_board" ? (
                                      <div className="text-xs text-muted-foreground mt-0.5">
                                        {s0?.targetTimeSec
                                          ? `Duración: ${s0.targetTimeSec} seg`
                                          : "Jugada táctica"}
                                        {item.notes ? ` · ${item.notes}` : ""}
                                      </div>
                                    ) : (
                                      <div className="text-xs text-muted-foreground tabular-metrics mt-0.5">
                                        {item.sets.length} series
                                        {s0?.targetReps
                                          ? ` × ${s0.targetReps} reps`
                                          : ""}
                                        {s0?.targetWeight
                                          ? ` · ${s0.targetWeight} kg`
                                          : ""}
                                        {s0?.targetTimeSec
                                          ? ` · ${s0.targetTimeSec}s`
                                          : ""}
                                        {s0?.restSec
                                          ? ` · Descanso ${s0.restSec}s`
                                          : ""}
                                        {s0?.tempo
                                          ? ` · Tempo ${s0.tempo}`
                                          : ""}
                                      </div>
                                    )}

                                    {item.notes &&
                                      item.itemType === "exercise" && (
                                        <div className="text-xs text-muted-foreground mt-1 border-l-2 border-brand-accent pl-2">
                                          {item.notes}
                                        </div>
                                      )}
                                  </div>
                                </div>

                                {board && (
                                  <TacticalBoardCanvas
                                    title={board.title}
                                    sport={board.sport}
                                    pitchType={board.pitchType}
                                    steps={board.steps}
                                    durationPerStepMs={board.durationPerStepMs}
                                    editable={false}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                </div>
              )}
              </div>
            </div>
          </div>
        )}

        {/* Day Assignment Chooser Modal: Assign Existing Coach Routine vs Create New */}
        {assignModalDate && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
            style={{
              paddingTop: "calc(env(safe-area-inset-top) + 1rem)",
              paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)",
            }}
            onClick={() => setAssignModalDate(null)}
          >
            <div
              className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight">
                    ASIGNAR ENTRENAMIENTO
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Elige una de tus rutinas para asignarla a este día, o crea una rutina nueva.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAssignModalDate(null)}
                  aria-label="Cerrar"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-5 space-y-5 overflow-y-auto">
                {/* Option 1: Assign Existing Routine Template */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-foreground">
                      <Layers className="h-3.5 w-3.5 text-brand-accent" />
                      Asignar rutina existente ({routineTemplates.length})
                    </div>
                  </div>

                  {routineTemplates.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-secondary/25 p-4 text-xs text-muted-foreground text-center">
                      Todavía no tienes rutinas guardadas en tus plantillas. Crea una nueva abajo o desde la sección <strong>Plantillas</strong>.
                    </div>
                  ) : (
                    <>
                      <div className="relative flex items-center">
                        <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 pointer-events-none" />
                        <input
                          type="text"
                          value={assignSearch}
                          onChange={(e) => setAssignSearch(e.target.value)}
                          placeholder="Buscar rutina por nombre o foco..."
                          className="w-full rounded-xl border border-input bg-secondary/40 pl-9 pr-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                        />
                      </div>

                      <div className="max-h-60 overflow-y-auto rounded-xl border border-border divide-y divide-border bg-secondary/15">
                        {filteredAssignRoutines.length === 0 ? (
                          <div className="p-4 text-center text-xs text-muted-foreground">
                            No se encontraron rutinas con ese nombre.
                          </div>
                        ) : (
                          filteredAssignRoutines.slice(0, 12).map((tpl) => {
                            const raw = (tpl.payload ?? {}) as Partial<ScheduledSessionDoc>;
                            const flat = flattenSessionBlocks(raw.phases).filter(
                              (b) => b.items.length > 0
                            );
                            const exCount = flat.reduce(
                              (acc, b) => acc + b.items.length,
                              0
                            );
                            const isBusy = assigningRoutineId === tpl.id;
                            return (
                              <button
                                key={tpl.id}
                                type="button"
                                disabled={Boolean(assigningRoutineId)}
                                onClick={() =>
                                  void handleAssignRoutineTemplateToDay(
                                    tpl,
                                    assignModalDate
                                  )
                                }
                                className="w-full px-3.5 py-3 text-left flex items-center justify-between gap-3 hover:bg-brand-accent-soft transition-colors group disabled:opacity-60"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold text-foreground truncate group-hover:text-brand-accent transition-colors">
                                    {tpl.name}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground tabular-metrics truncate mt-0.5">
                                    {raw.type === "running"
                                      ? "Corrida"
                                      : raw.type === "tactical"
                                      ? "Táctica"
                                      : "Entrenamiento"}
                                    {raw.estimatedMinutes
                                      ? ` · ${raw.estimatedMinutes} min`
                                      : ""}
                                    {` · ${flat.length} bloque(s) · ${exCount} ejercicio(s)`}
                                  </div>
                                </div>
                                <span className="inline-flex h-7 shrink-0 items-center rounded-full bg-brand-accent text-brand-accent-fg px-3 text-[11px] font-bold uppercase tracking-wider">
                                  {isBusy ? "Asignando..." : "Asignar"}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                      {filteredAssignRoutines.length > 12 && (
                        <p className="text-[11px] text-muted-foreground text-center">
                          Mostrando 12 de {filteredAssignRoutines.length} rutinas — escribe para filtrar.
                        </p>
                      )}
                    </>
                  )}
                </div>

                {/* Option 2: Create New Routine or Rest Day */}
                <div className="pt-4 border-t border-border space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    O crear desde cero
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <Button
                      type="button"
                      onClick={() => {
                        const target = assignModalDate;
                        setAssignModalDate(null);
                        setEditingSession(null);
                        setEditingDate(target);
                      }}
                      className="rounded-xl h-11 text-xs font-bold uppercase tracking-wider gap-1.5"
                    >
                      <Plus className="h-4 w-4" />
                      Crear rutina nueva
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={Boolean(assigningRoutineId)}
                      onClick={() => void handleAssignRestDay(assignModalDate)}
                      className="rounded-xl h-11 text-xs font-semibold gap-1.5"
                    >
                      <Moon className="h-4 w-4" />
                      {assigningRoutineId === "__rest"
                        ? "Asignando..."
                        : "Día de descanso"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Styled Save Week Modal (replaces browser window.prompt) */}
        {showSaveWeekModal && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
            style={{
              paddingTop: "calc(env(safe-area-inset-top) + 1rem)",
              paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)",
            }}
            onClick={() => !savingWeek && setShowSaveWeekModal(false)}
          >
            <form
              onSubmit={handleSaveWeekTemplate}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
                <div>
                  <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight">
                    GUARDAR SEMANA
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={savingWeek}
                  onClick={() => setShowSaveWeekModal(false)}
                  aria-label="Cerrar"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="save-week-name"
                  className={FIELD_LABEL_CLASS}
                >
                  Nombre para esta plantilla de semana *
                </label>
                <input
                  id="save-week-name"
                  required
                  autoFocus
                  value={saveWeekName}
                  onChange={(e) => setSaveWeekName(e.target.value)}
                  placeholder="Ej. Semana Upper/Lower A/B"
                  className={FIELD_INPUT_CLASS}
                />
                <p className="text-xs text-muted-foreground">
                  Se guardarán las{" "}
                  <strong className="text-foreground">
                    {sessions.length} sesión(es)
                  </strong>{" "}
                  de la semana {formatWeekRangeLabel(weekStart)} en tus plantillas reutilizables.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingWeek}
                  onClick={() => setShowSaveWeekModal(false)}
                  className="rounded-full h-10 px-5 text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={savingWeek || !saveWeekName.trim()}
                  className="rounded-full h-10 px-6 text-xs font-bold uppercase tracking-wider"
                >
                  {savingWeek ? "Guardando..." : "Guardar semana"}
                </Button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
