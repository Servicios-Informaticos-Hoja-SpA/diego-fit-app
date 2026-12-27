"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ArrowLeft, MessageSquare, Search, UserRound } from "lucide-react";
import type { ConversationThreadSummary } from "@/app/api/messages/route";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import {
  MESSAGES_UPDATED_EVENT,
  SharedNotesConversation,
} from "@/components/notes/SharedNotesConversation";
import { ListCardSkeleton } from "@/components/ui/Skeletons";

function getInitials(name: string): string {
  const tokens = name.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return "?";
  if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase();
  return `${tokens[0][0]}${tokens[tokens.length - 1][0]}`.toUpperCase();
}

function CoachMessagesContent() {
  const { profile, getIdToken } = useAuth();
  const searchParams = useSearchParams();
  const initialClientId = searchParams.get("clientId");

  const [threads, setThreads] = useState<ConversationThreadSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedClientId, setSelectedClientId] = useState<string | null>(
    initialClientId
  );
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    async function fetchThreads() {
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;
        const res = await fetch("/api/messages", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as {
            threads?: ConversationThreadSummary[];
          };
          const nextThreads = data.threads ?? [];
          setThreads(nextThreads);
          setSelectedClientId((prev) => {
            if (prev && nextThreads.some((t) => t.clientId === prev)) return prev;
            if (
              initialClientId &&
              nextThreads.some((t) => t.clientId === initialClientId)
            ) {
              return initialClientId;
            }
            return null;
          });
        }
      } catch {
        // Keep UI quiet on transient network issues
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void fetchThreads();
    function handleUpdate() {
      setReloadTick((n) => n + 1);
    }
    window.addEventListener(MESSAGES_UPDATED_EVENT, handleUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener(MESSAGES_UPDATED_EVENT, handleUpdate);
    };
  }, [profile, getIdToken, initialClientId, reloadTick]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((t) =>
      `${t.name} ${t.email} ${t.lastMessage ?? ""}`.toLowerCase().includes(q)
    );
  }, [threads, search]);

  const selectedThread = useMemo(
    () => threads.find((t) => t.clientId === selectedClientId) ?? null,
    [threads, selectedClientId]
  );

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="w-full space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
            MENSAJES
          </h1>
          {selectedThread && (
            <Link
              href={`/coach/alumnos/${selectedThread.clientId}`}
              className="hidden lg:inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-semibold hover:bg-secondary transition-colors whitespace-nowrap"
            >
              <UserRound className="h-3.5 w-3.5" />
              Ver ficha de {selectedThread.name.split(" ")[0]}
            </Link>
          )}
        </div>

        {/* Desktop: Side-by-side Inbox (340px) + Chat (remaining width) */}
        <div className="w-full grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-4 items-stretch lg:min-h-[600px]">
          {/* Conversations Inbox List */}
          <div
            className={`w-full min-w-0 rounded-2xl border border-border bg-card overflow-hidden flex flex-col ${
              selectedThread ? "hidden lg:flex" : "flex"
            }`}
          >
            <div className="p-3 border-b border-border bg-secondary/25 shrink-0">
              <div className="relative flex items-center">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar alumno..."
                  className="w-full rounded-xl border border-input bg-card pl-8 pr-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </div>

            {loading ? (
              <ListCardSkeleton rows={4} />
            ) : filteredThreads.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground flex-1 flex items-center justify-center">
                {search.trim()
                  ? "No se encontraron alumnos con ese filtro."
                  : "Todavía no tienes alumnos asignados."}
              </div>
            ) : (
              <div className="divide-y divide-border overflow-y-auto flex-1 max-h-[65dvh] lg:max-h-[calc(100dvh-13rem)]">
                {filteredThreads.map((t) => {
                  const isActive = t.clientId === selectedClientId;
                  return (
                    <button
                      key={t.clientId}
                      type="button"
                      onClick={() => setSelectedClientId(t.clientId)}
                      className={`w-full px-4 py-3.5 text-left flex items-center gap-3 transition-colors ${
                        isActive
                          ? "bg-brand-accent-soft border-l-2 border-brand-accent"
                          : "hover:bg-secondary/40"
                      }`}
                    >
                      {t.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={t.photoUrl}
                          alt={t.name}
                          className="h-11 w-11 rounded-full object-cover border border-border shrink-0"
                        />
                      ) : (
                        <span className="inline-flex h-11 w-11 rounded-full border border-border bg-secondary items-center justify-center text-xs font-extrabold shrink-0">
                          {getInitials(t.name)}
                        </span>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold truncate text-foreground">
                            {t.name}
                          </span>
                          {t.lastMessageAt && (
                            <span className="text-[10px] text-muted-foreground tabular-metrics shrink-0">
                              {new Date(t.lastMessageAt).toLocaleDateString(
                                "es-CL",
                                { day: "2-digit", month: "2-digit" }
                              )}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <span className="text-xs text-muted-foreground truncate">
                            {t.lastMessage
                              ? `${
                                  t.lastSenderRole === "client" ? "" : "Tú: "
                                }${t.lastMessage}`
                              : "Sin mensajes aún"}
                          </span>
                          {t.unreadCount > 0 && (
                            <span className="inline-flex min-w-[20px] h-5 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg px-1.5 text-[10px] font-black tabular-metrics shrink-0">
                              {t.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Desktop Right Panel: Selected Student Conversation */}
          <div className="hidden lg:flex lg:flex-col w-full min-w-0">
            {selectedThread && profile ? (
              <SharedNotesConversation
                key={selectedThread.clientId}
                clientId={selectedThread.clientId}
                clientInfo={{
                  name: selectedThread.name,
                  photoUrl: selectedThread.photoUrl,
                }}
                coachInfo={{
                  name:
                    `${profile.firstName ?? ""} ${profile.lastName ?? ""}`.trim() ||
                    "Entrenador",
                  photoUrl: profile.photoUrl ?? null,
                }}
                title={selectedThread.name}
                subtitle="Conversación con tu alumno · Puedes enviar enlaces"
                emptyText={`Todavía no hay mensajes con ${selectedThread.name}. Escribe el primero aquí.`}
                placeholder={`Escríbele a ${selectedThread.name}...`}
              />
            ) : (
              <div className="flex-1 w-full rounded-2xl border border-dashed border-border bg-card p-12 flex flex-col items-center justify-center text-center gap-3 min-h-[460px]">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary border border-border">
                  <MessageSquare className="h-6 w-6 text-muted-foreground" />
                </span>
                <div className="text-base font-bold text-foreground">
                  Selecciona un alumno para conversar
                </div>
                <p className="text-xs text-muted-foreground max-w-sm leading-relaxed">
                  Gestiona todas las consultas, indicaciones y enlaces compartidos con tus alumnos desde un solo lugar.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile / PWA Full-Screen WhatsApp-Style Chat View */}
      {selectedThread && profile && (
        <div className="lg:hidden fixed inset-0 z-[60] bg-background flex flex-col">
          <header
            className="shrink-0 flex items-center justify-between gap-2 px-3 pb-3 border-b border-border bg-card"
            style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedClientId(null)}
                aria-label="Volver a conversaciones"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-secondary/40 text-foreground hover:bg-secondary"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              {selectedThread.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selectedThread.photoUrl}
                  alt={selectedThread.name}
                  className="h-9 w-9 rounded-full object-cover border border-border shrink-0"
                />
              ) : (
                <span className="inline-flex h-9 w-9 rounded-full border border-border bg-secondary items-center justify-center text-xs font-extrabold shrink-0">
                  {getInitials(selectedThread.name)}
                </span>
              )}
              <div className="min-w-0">
                <div className="text-sm font-bold truncate leading-tight">
                  {selectedThread.name}
                </div>
                <div className="text-[11px] text-muted-foreground truncate">
                  {selectedThread.email}
                </div>
              </div>
            </div>

            <Link
              href={`/coach/alumnos/${selectedThread.clientId}`}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-secondary/40 px-3 text-[11px] font-semibold shrink-0 whitespace-nowrap"
            >
              <UserRound className="h-3.5 w-3.5" />
              Ficha
            </Link>
          </header>

          <div
            className="flex-1 min-h-0 overflow-y-auto p-3"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }}
          >
            <SharedNotesConversation
              key={`mobile_${selectedThread.clientId}`}
              clientId={selectedThread.clientId}
              hideHeader
              clientInfo={{
                name: selectedThread.name,
                photoUrl: selectedThread.photoUrl,
              }}
              coachInfo={{
                name:
                  `${profile.firstName ?? ""} ${profile.lastName ?? ""}`.trim() ||
                  "Entrenador",
                photoUrl: profile.photoUrl ?? null,
              }}
              emptyText={`Todavía no hay mensajes con ${selectedThread.name}. Escribe el primero aquí.`}
              placeholder={`Escríbele a ${selectedThread.name}...`}
            />
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function CoachMessagesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background lg:pl-60 p-4 sm:p-6 lg:p-8">
          <div className="w-full max-w-6xl mx-auto">
            <ListCardSkeleton rows={5} />
          </div>
        </div>
      }
    >
      <CoachMessagesContent />
    </Suspense>
  );
}
