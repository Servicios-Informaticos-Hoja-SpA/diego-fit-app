"use client";

import { useState } from "react";
import { Check, FolderOpen, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  SPORT_CONFIG,
  TACTICAL_SPORT_LIST,
  type TacticalBoardDoc,
  type TacticalFolderDoc,
  type TacticalSport,
} from "@/types/tactical";

export interface SimpleClientOption {
  uid: string;
  firstName: string;
  lastName: string;
  email: string;
}

function clientFullName(c: SimpleClientOption): string {
  const full = `${c.firstName || ""} ${c.lastName || ""}`.trim();
  return full || c.email;
}

interface TacticalFolderModalProps {
  initial?: TacticalFolderDoc | null;
  boards: TacticalBoardDoc[];
  clients: SimpleClientOption[];
  saving?: boolean;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    name: string;
    description: string;
    sport?: TacticalSport;
    boardIds: string[];
    assignedClientIds: string[];
  }) => Promise<void> | void;
}

export function TacticalFolderModal({
  initial,
  boards,
  clients,
  saving = false,
  onClose,
  onSave,
}: TacticalFolderModalProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [sport, setSport] = useState<TacticalSport | "">(initial?.sport ?? "");
  const [boardIds, setBoardIds] = useState<string[]>(initial?.boardIds ?? []);
  const [assignedClientIds, setAssignedClientIds] = useState<string[]>(
    initial?.assignedClientIds ?? []
  );

  function toggleBoard(id: string) {
    setBoardIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleClient(uid: string) {
    setAssignedClientIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await onSave({
      id: initial?.id,
      name: name.trim(),
      description: description.trim(),
      sport: sport || undefined,
      boardIds,
      assignedClientIds,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-brand-accent" />
            <h2 className="font-display text-xl font-extrabold uppercase tracking-tight">
              {initial ? "Editar carpeta" : "Nueva carpeta de jugadas"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8 space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Nombre de la carpeta *
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Salidas de presión · Partido domingo"
                className="w-full h-9 rounded-lg border border-input bg-secondary/50 px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-4 space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Deporte (opcional)
              </label>
              <select
                value={sport}
                onChange={(e) => setSport(e.target.value as TacticalSport | "")}
                className="w-full h-9 rounded-lg border border-input bg-secondary px-2.5 text-xs font-medium"
              >
                <option value="">Mixto / Varios</option>
                {TACTICAL_SPORT_LIST.map((sp) => (
                  <option key={sp} value={sp}>
                    {SPORT_CONFIG[sp].name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-12 space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Descripción breve (opcional)
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Repasar antes del entrenamiento del jueves."
                className="w-full h-9 rounded-lg border border-input bg-secondary/50 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Boards checklist */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Pizarras incluidas ({boardIds.length})
                </span>
              </div>
              <div className="max-h-56 overflow-y-auto rounded-xl border border-border bg-secondary/20 divide-y divide-border/70">
                {boards.length === 0 ? (
                  <p className="p-3 text-xs text-muted-foreground">
                    Todavía no creaste pizarras.
                  </p>
                ) : (
                  boards.map((board) => {
                    const checked = boardIds.includes(board.id);
                    const bSport = SPORT_CONFIG[board.sport ?? "football"];
                    return (
                      <button
                        key={board.id}
                        type="button"
                        onClick={() => toggleBoard(board.id)}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs hover:bg-secondary/60 transition-colors"
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            checked
                              ? "border-brand-accent bg-brand-accent text-brand-accent-fg"
                              : "border-border bg-background"
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold truncate">
                            {board.title}
                          </div>
                          <div className="text-[10.5px] text-muted-foreground">
                            {bSport.shortName} · {board.steps.length} paso(s)
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Clients checklist */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Alumnos asignados ({assignedClientIds.length})
                </span>
                {clients.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAssignedClientIds(
                        assignedClientIds.length === clients.length
                          ? []
                          : clients.map((c) => c.uid)
                      )
                    }
                    className="text-[11px] font-semibold text-brand-accent hover:underline"
                  >
                    {assignedClientIds.length === clients.length
                      ? "Quitar todos"
                      : "Todos"}
                  </button>
                )}
              </div>
              <div className="max-h-56 overflow-y-auto rounded-xl border border-border bg-secondary/20 divide-y divide-border/70">
                {clients.length === 0 ? (
                  <p className="p-3 text-xs text-muted-foreground">
                    Todavía no tienes alumnos asignados.
                  </p>
                ) : (
                  clients.map((client) => {
                    const checked = assignedClientIds.includes(client.uid);
                    return (
                      <button
                        key={client.uid}
                        type="button"
                        onClick={() => toggleClient(client.uid)}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs hover:bg-secondary/60 transition-colors"
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            checked
                              ? "border-brand-accent bg-brand-accent text-brand-accent-fg"
                              : "border-border bg-background"
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold truncate">
                            {clientFullName(client)}
                          </div>
                          <div className="text-[10.5px] text-muted-foreground truncate">
                            {client.email}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="rounded-full text-xs"
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={saving || !name.trim()}
            className="rounded-full font-bold uppercase tracking-wider px-5 text-xs"
          >
            {saving ? "Guardando..." : "Guardar carpeta"}
          </Button>
        </div>
      </form>
    </div>
  );
}

interface TacticalBoardAssignModalProps {
  board: TacticalBoardDoc;
  folders: TacticalFolderDoc[];
  clients: SimpleClientOption[];
  saving?: boolean;
  onClose: () => void;
  onSave: (payload: {
    assignedClientIds: string[];
    folderIds: string[];
  }) => Promise<void> | void;
}

export function TacticalBoardAssignModal({
  board,
  folders,
  clients,
  saving = false,
  onClose,
  onSave,
}: TacticalBoardAssignModalProps) {
  const [assignedClientIds, setAssignedClientIds] = useState<string[]>(
    board.assignedClientIds ?? []
  );
  const [folderIds, setFolderIds] = useState<string[]>(
    folders.filter((f) => (f.boardIds ?? []).includes(board.id)).map((f) => f.id)
  );

  function toggleClient(uid: string) {
    setAssignedClientIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  }

  function toggleFolder(fid: string) {
    setFolderIds((prev) =>
      prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await onSave({ assignedClientIds, folderIds });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-extrabold uppercase tracking-tight truncate">
              Asignar: {board.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {folders.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <FolderOpen className="h-3.5 w-3.5" />
                Incluir en carpetas ({folderIds.length})
              </div>
              <div className="max-h-40 overflow-y-auto rounded-xl border border-border bg-secondary/20 divide-y divide-border/70">
                {folders.map((folder) => {
                  const checked = folderIds.includes(folder.id);
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => toggleFolder(folder.id)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs hover:bg-secondary/60 transition-colors"
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? "border-brand-accent bg-brand-accent text-brand-accent-fg"
                            : "border-border bg-background"
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold truncate">
                          {folder.name}
                        </div>
                        <div className="text-[10.5px] text-muted-foreground">
                          {folder.assignedClientIds.length} alumno(s)
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <Users className="h-3.5 w-3.5" />
                Jugada suelta para alumnos ({assignedClientIds.length})
              </div>
              {clients.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setAssignedClientIds(
                      assignedClientIds.length === clients.length
                        ? []
                        : clients.map((c) => c.uid)
                    )
                  }
                  className="text-[11px] font-semibold text-brand-accent hover:underline"
                >
                  {assignedClientIds.length === clients.length
                    ? "Quitar todos"
                    : "Todos"}
                </button>
              )}
            </div>
            <div className="max-h-52 overflow-y-auto rounded-xl border border-border bg-secondary/20 divide-y divide-border/70">
              {clients.length === 0 ? (
                <p className="p-3 text-xs text-muted-foreground">
                  Todavía no tienes alumnos asignados.
                </p>
              ) : (
                clients.map((client) => {
                  const checked = assignedClientIds.includes(client.uid);
                  return (
                    <button
                      key={client.uid}
                      type="button"
                      onClick={() => toggleClient(client.uid)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs hover:bg-secondary/60 transition-colors"
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? "border-brand-accent bg-brand-accent text-brand-accent-fg"
                            : "border-border bg-background"
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold truncate">
                          {clientFullName(client)}
                        </div>
                        <div className="text-[10.5px] text-muted-foreground truncate">
                          {client.email}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="rounded-full text-xs"
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={saving}
            className="rounded-full font-bold uppercase tracking-wider px-5 text-xs"
          >
            {saving ? "Guardando..." : "Guardar asignación"}
          </Button>
        </div>
      </form>
    </div>
  );
}
