"use client";

import { useEffect, useState } from "react";
import {
  collection,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { Check, ClipboardList, FolderOpen } from "lucide-react";
import Link from "next/link";
import { ExerciseGridSkeleton } from "@/components/ui/Skeletons";
import { useToast } from "@/components/ui/ToastProvider";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  SPORT_CONFIG,
  type TacticalBoardDoc,
  type TacticalFolderDoc,
} from "@/types/tactical";

interface ClientTacticalAssignmentsPanelProps {
  clientId: string;
  coachId: string;
  isMaster?: boolean;
}

export function ClientTacticalAssignmentsPanel({
  clientId,
  coachId,
  isMaster = false,
}: ClientTacticalAssignmentsPanelProps) {
  const toast = useToast();
  const [folders, setFolders] = useState<TacticalFolderDoc[]>([]);
  const [boards, setBoards] = useState<TacticalBoardDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const db = getFirebaseDb();
        const foldersQ = isMaster
          ? query(collection(db, "tacticalFolders"))
          : query(
              collection(db, "tacticalFolders"),
              where("coachId", "==", coachId)
            );
        const boardsQ = isMaster
          ? query(collection(db, "tacticalBoards"))
          : query(
              collection(db, "tacticalBoards"),
              where("coachId", "==", coachId)
            );
        const [fRes, bRes] = await Promise.allSettled([
          getDocs(foldersQ),
          getDocs(boardsQ),
        ]);
        if (cancelled) return;
        if (fRes.status === "fulfilled") {
          const fList = fRes.value.docs.map(
            (d) => ({ ...(d.data() as TacticalFolderDoc), id: d.id })
          );
          fList.sort((a, b) => a.name.localeCompare(b.name));
          setFolders(fList);
        }
        if (bRes.status === "fulfilled") {
          const bList = bRes.value.docs.map(
            (d) => ({ ...(d.data() as TacticalBoardDoc), id: d.id })
          );
          bList.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          setBoards(bList);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [coachId, isMaster]);

  async function toggleFolderAssignment(folder: TacticalFolderDoc) {
    setUpdatingId(`f_${folder.id}`);
    try {
      const exists = (folder.assignedClientIds ?? []).includes(clientId);
      const next = exists
        ? folder.assignedClientIds.filter((id) => id !== clientId)
        : [...(folder.assignedClientIds ?? []), clientId];
      await updateDoc(doc(getFirebaseDb(), "tacticalFolders", folder.id), {
        assignedClientIds: next,
        updatedAt: new Date().toISOString(),
      });
      setFolders((prev) =>
        prev.map((f) =>
          f.id === folder.id ? { ...f, assignedClientIds: next } : f
        )
      );
      toast.success(
        exists
          ? `Carpeta "${folder.name}" quitada del alumno.`
          : `Carpeta "${folder.name}" asignada al alumno.`
      );
    } catch {
      toast.error("No se pudo actualizar la carpeta.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function toggleBoardAssignment(board: TacticalBoardDoc) {
    setUpdatingId(`b_${board.id}`);
    try {
      const current = board.assignedClientIds ?? [];
      const exists = current.includes(clientId);
      const next = exists
        ? current.filter((id) => id !== clientId)
        : [...current, clientId];
      await updateDoc(doc(getFirebaseDb(), "tacticalBoards", board.id), {
        assignedClientIds: next,
        updatedAt: new Date().toISOString(),
      });
      setBoards((prev) =>
        prev.map((b) =>
          b.id === board.id ? { ...b, assignedClientIds: next } : b
        )
      );
      toast.success(
        exists
          ? `Jugada "${board.title}" quitada del alumno.`
          : `Jugada "${board.title}" asignada al alumno.`
      );
    } catch {
      toast.error("No se pudo actualizar la jugada.");
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading) return <ExerciseGridSkeleton count={2} />;

  if (folders.length === 0 && boards.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-3">
        <ClipboardList className="h-7 w-7 text-muted-foreground mx-auto opacity-60" />
        <p className="text-sm text-muted-foreground">
          Todavía no creaste pizarras ni carpetas tácticas.
        </p>
        <Link
          href="/coach/pizarras"
          className="inline-flex h-8 items-center justify-center rounded-full bg-brand-accent px-4 text-xs font-bold uppercase text-brand-accent-fg hover:opacity-90 transition-opacity"
        >
          Ir a Pizarras
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          El alumno verá las carpetas y jugadas marcadas en su sección{" "}
          <strong>Pizarras</strong> (fuera de sus rutinas diarias).
        </p>
        <Link
          href="/coach/pizarras"
          className="inline-flex h-8 items-center justify-center rounded-full border border-border bg-background px-3.5 text-xs font-semibold hover:bg-secondary transition-colors"
        >
          Gestionar carpetas
        </Link>
      </div>

      {folders.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Carpetas ({folders.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {folders.map((folder) => {
              const assigned = (folder.assignedClientIds ?? []).includes(clientId);
              const busy = updatingId === `f_${folder.id}`;
              return (
                <button
                  key={folder.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void toggleFolderAssignment(folder)}
                  className={`text-left rounded-2xl border p-4 flex items-start gap-3 transition-colors ${
                    assigned
                      ? "border-brand-accent bg-brand-accent/10"
                      : "border-border bg-card hover:bg-secondary/40"
                  }`}
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-brand-accent">
                    <FolderOpen className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm truncate">
                      {folder.name}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {folder.boardIds?.length ?? 0} jugada(s)
                      {folder.sport
                        ? ` · ${SPORT_CONFIG[folder.sport].shortName}`
                        : ""}
                    </div>
                  </div>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border mt-0.5 ${
                      assigned
                        ? "border-brand-accent bg-brand-accent text-brand-accent-fg"
                        : "border-border bg-background"
                    }`}
                  >
                    {assigned && <Check className="h-3.5 w-3.5" />}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {boards.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Jugadas sueltas ({boards.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {boards.map((board) => {
              const assigned = (board.assignedClientIds ?? []).includes(clientId);
              const busy = updatingId === `b_${board.id}`;
              const bSport = SPORT_CONFIG[board.sport ?? "football"];
              return (
                <button
                  key={board.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void toggleBoardAssignment(board)}
                  className={`text-left rounded-2xl border p-4 flex items-start gap-3 transition-colors ${
                    assigned
                      ? "border-brand-accent bg-brand-accent/10"
                      : "border-border bg-card hover:bg-secondary/40"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm truncate">
                      {board.title}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {bSport.shortName} · {board.steps.length} paso(s)
                    </div>
                  </div>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border mt-0.5 ${
                      assigned
                        ? "border-brand-accent bg-brand-accent text-brand-accent-fg"
                        : "border-border bg-background"
                    }`}
                  >
                    {assigned && <Check className="h-3.5 w-3.5" />}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
