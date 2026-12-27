"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import {
  ClipboardList,
  FolderOpen,
  LayoutGrid,
  List,
  Play,
  Search,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { TacticalBoardThumbnail } from "@/components/tactical/TacticalBoardThumbnail";
import { TacticalBoardViewerModal } from "@/components/tactical/TacticalBoardViewerModal";
import { ExerciseGridSkeleton } from "@/components/ui/Skeletons";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  SPORT_CONFIG,
  type TacticalBoardDoc,
  type TacticalFolderDoc,
  type TacticalSport,
} from "@/types/tactical";

export default function ClientTacticalBoardsPage() {
  const { profile } = useAuth();
  const [folders, setFolders] = useState<TacticalFolderDoc[]>([]);
  const [boardsMap, setBoardsMap] = useState<Map<string, TacticalBoardDoc>>(
    new Map()
  );
  const [loading, setLoading] = useState(true);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [sportFilter, setSportFilter] = useState<TacticalSport | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [viewingBoard, setViewingBoard] = useState<TacticalBoardDoc | null>(
    null
  );

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;

    async function load() {
      if (!profile!.coachId) {
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        const db = getFirebaseDb();
        const [foldersRes, boardsRes] = await Promise.allSettled([
          getDocs(
            query(
              collection(db, "tacticalFolders"),
              where("coachId", "==", profile!.coachId),
              where("assignedClientIds", "array-contains", profile!.uid)
            )
          ),
          getDocs(
            query(
              collection(db, "tacticalBoards"),
              where("coachId", "==", profile!.coachId)
            )
          ),
        ]);

        if (cancelled) return;

        if (foldersRes.status === "fulfilled") {
          const folderList = foldersRes.value.docs.map(
            (d) => ({ ...(d.data() as TacticalFolderDoc), id: d.id })
          );
          folderList.sort((a, b) => a.name.localeCompare(b.name));
          setFolders(folderList);
        } else {
          setFolders([]);
        }

        if (boardsRes.status === "fulfilled") {
          const nextBoardsMap = new Map<string, TacticalBoardDoc>();
          for (const docSnap of boardsRes.value.docs) {
            const data = {
              ...(docSnap.data() as TacticalBoardDoc),
              id: docSnap.id,
            };
            nextBoardsMap.set(docSnap.id, data);
          }
          setBoardsMap(nextBoardsMap);
        }
      } catch (err) {
        console.error("[ClientTacticalBoardsPage] Load failed:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [profile]);

  // All boards accessible to this student (either inside an assigned folder OR directly assigned loose)
  const accessibleBoards = useMemo(() => {
    if (!profile) return [];
    const ids = new Set<string>();
    for (const f of folders) {
      for (const bid of f.boardIds ?? []) {
        if (boardsMap.has(bid)) ids.add(bid);
      }
    }
    for (const board of boardsMap.values()) {
      if ((board.assignedClientIds ?? []).includes(profile.uid)) {
        ids.add(board.id);
      }
    }
    const list = Array.from(ids)
      .map((id) => boardsMap.get(id)!)
      .filter(Boolean);
    list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return list;
  }, [boardsMap, folders, profile]);

  const availableSports = useMemo(() => {
    const sports = new Set<TacticalSport>();
    for (const b of accessibleBoards) {
      sports.add(b.sport ?? "football");
    }
    return Array.from(sports);
  }, [accessibleBoards]);

  const activeFolder = useMemo(
    () =>
      selectedFolderId
        ? folders.find((f) => f.id === selectedFolderId) ?? null
        : null,
    [folders, selectedFolderId]
  );

  const filteredBoards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const baseList = activeFolder
      ? (activeFolder.boardIds ?? [])
          .map((bid) => boardsMap.get(bid))
          .filter((b): b is TacticalBoardDoc => Boolean(b))
      : accessibleBoards;

    return baseList.filter((b) => {
      if (sportFilter !== "all" && (b.sport ?? "football") !== sportFilter) {
        return false;
      }
      if (q) {
        const hay = `${b.title} ${b.description ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeFolder, accessibleBoards, boardsMap, searchQuery, sportFilter]);

  const hasAnyContent = folders.length > 0 || accessibleBoards.length > 0;

  return (
    <AppShell allowedRoles={["client"]}>
      <div className="space-y-4">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight">
          PIZARRAS Y JUGADAS
        </h1>

        {loading ? (
          <ExerciseGridSkeleton count={3} />
        ) : !hasAnyContent ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-2">
            <ClipboardList className="h-8 w-8 text-muted-foreground mx-auto opacity-60" />
            <p className="text-sm text-muted-foreground">
              Tu coach todavía no te asignó carpetas ni jugadas tácticas para
              revisar fuera de las rutinas.
            </p>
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
                    placeholder="Buscar jugada..."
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

                {folders.length > 0 && (
                  <div className="relative sm:w-56 shrink-0">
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
                        Todas las carpetas ({accessibleBoards.length})
                      </option>
                      {folders.map((folder) => {
                        const count = (folder.boardIds ?? []).filter((bid) =>
                          boardsMap.has(bid)
                        ).length;
                        return (
                          <option key={folder.id} value={folder.id}>
                            {folder.name} ({count})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2">
                {availableSports.length > 1 && (
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    {(["all", ...availableSports] as const).map((sp) => {
                      const active = sportFilter === sp;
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
                          {sp === "all" ? "Todos" : SPORT_CONFIG[sp].shortName}
                        </button>
                      );
                    })}
                  </div>
                )}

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

            {filteredBoards.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-2.5">
                <p className="text-sm text-muted-foreground">
                  No se encontraron jugadas con estos filtros.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSportFilter("all");
                    setSelectedFolderId(null);
                  }}
                  className="text-xs font-semibold text-brand-accent hover:underline"
                >
                  Mostrar todas
                </button>
              </div>
            ) : viewMode === "grid" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredBoards.map((board) => {
                  const bSport = SPORT_CONFIG[board.sport ?? "football"];
                  return (
                    <article
                      key={board.id}
                      className="rounded-2xl border border-border bg-card p-3 space-y-2.5 flex flex-col hover:border-brand-accent/50 transition-colors"
                    >
                      <TacticalBoardThumbnail
                        board={board}
                        onClick={() => setViewingBoard(board)}
                      />
                      <div className="flex-1 min-w-0 px-0.5 space-y-0.5">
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
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-card divide-y divide-border overflow-hidden">
                {filteredBoards.map((board) => {
                  const bSport = SPORT_CONFIG[board.sport ?? "football"];
                  return (
                    <button
                      key={board.id}
                      type="button"
                      onClick={() => setViewingBoard(board)}
                      className="w-full text-left flex items-center gap-3 px-4 py-3 hover:bg-secondary/40 transition-colors"
                    >
                      <div className="w-20 sm:w-24 shrink-0 pointer-events-none">
                        <TacticalBoardThumbnail board={board} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {bSport.name} · {board.steps.length} paso(s)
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
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-accent/15 text-brand-accent">
                        <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {viewingBoard && (
        <TacticalBoardViewerModal
          board={viewingBoard}
          onClose={() => setViewingBoard(null)}
        />
      )}
    </AppShell>
  );
}
