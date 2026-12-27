"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { collection, getDocs } from "firebase/firestore";
import { MessageSquare, Send } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/ToastProvider";
import { getFirebaseDb } from "@/lib/firebase/client";

export const MESSAGES_UPDATED_EVENT = "df-messages-updated";

export interface SharedNoteMessage {
  id: string;
  authorId: string;
  authorRole: "master" | "coach" | "client";
  authorName?: string | null;
  content: string;
  createdAt: string;
}

export interface ConversationParticipant {
  name: string;
  photoUrl?: string | null;
}

interface SharedNotesConversationProps {
  clientId: string;
  clientInfo: ConversationParticipant;
  coachInfo: ConversationParticipant;
  readOnly?: boolean;
  hideHeader?: boolean;
  title?: string;
  subtitle?: string;
  emptyText?: string;
  placeholder?: string;
}

const URL_REGEX = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;

function renderTextWithLinks(text: string): ReactNode[] {
  const parts = text.split(URL_REGEX);
  return parts.map((part, idx) => {
    if (!part) return null;
    const isUrl = /^https?:\/\//i.test(part) || /^www\./i.test(part);
    if (!isUrl) return <span key={idx}>{part}</span>;

    const href = /^www\./i.test(part) ? `https://${part}` : part;
    // Strip trailing punctuation like "." or "," so links stay clean
    const trailingMatch = href.match(/([.,;:!?)]+)$/);
    const cleanHref = trailingMatch
      ? href.slice(0, -trailingMatch[1].length)
      : href;
    const cleanLabel = trailingMatch
      ? part.slice(0, -trailingMatch[1].length)
      : part;
    const trailing = trailingMatch ? trailingMatch[1] : "";

    return (
      <span key={idx}>
        <a
          href={cleanHref}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-current/60 underline-offset-2 font-medium hover:opacity-80 break-all"
        >
          {cleanLabel}
        </a>
        {trailing}
      </span>
    );
  });
}

function getInitials(name: string): string {
  const tokens = name.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return "?";
  if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase();
  return `${tokens[0][0]}${tokens[tokens.length - 1][0]}`.toUpperCase();
}

function Avatar({
  name,
  photoUrl,
  accent,
}: {
  name: string;
  photoUrl?: string | null;
  accent?: boolean;
}) {
  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={name}
        className="h-8 w-8 rounded-full object-cover border border-border shrink-0"
      />
    );
  }

  return (
    <span
      className={`inline-flex h-8 w-8 rounded-full border border-border items-center justify-center text-[11px] font-extrabold shrink-0 ${
        accent
          ? "bg-brand-accent text-brand-accent-fg"
          : "bg-secondary text-foreground"
      }`}
    >
      {getInitials(name)}
    </span>
  );
}

export function SharedNotesConversation({
  clientId,
  clientInfo,
  coachInfo,
  readOnly = false,
  hideHeader = false,
  title = "NOTAS COMPARTIDAS",
  subtitle = "Visible para alumno y entrenador · Puedes pegar enlaces",
  emptyText = "Todavía no hay mensajes. Escribe el primero para iniciar la conversación.",
  placeholder = "Escribe un mensaje o pega un enlace...",
}: SharedNotesConversationProps) {
  const { profile, getIdToken } = useAuth();
  const toast = useToast();
  const [messages, setMessages] = useState<SharedNoteMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!clientId || !profile) return;
    let cancelled = false;
    async function fetchMessages() {
      try {
        const snap = await getDocs(
          collection(getFirebaseDb(), "users", clientId, "sharedNotes")
        );
        if (cancelled) return;
        const list = snap.docs
          .map((d) => ({
            ...(d.data() as Omit<SharedNoteMessage, "id">),
            id: d.id,
          }))
          .sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
        setMessages(list);
      } catch {
        // Keep UI quiet on transient permission issues
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void fetchMessages();
    return () => {
      cancelled = true;
    };
  }, [clientId, profile, reloadTick]);

  const loadMessages = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (messages.length === 0) return;
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  // Mark unread message notifications for this thread as read when opened
  useEffect(() => {
    if (!clientId || !profile || readOnly) return;
    let cancelled = false;
    async function markRead() {
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;
        const res = await fetch("/api/messages", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ clientId }),
        });
        if (res.ok && !cancelled) {
          window.dispatchEvent(new Event(MESSAGES_UPDATED_EVENT));
        }
      } catch {
        // Non-blocking
      }
    }
    void markRead();
    return () => {
      cancelled = true;
    };
  }, [clientId, profile, readOnly, getIdToken]);

  async function handleSend() {
    const text = draft.trim();
    if (!text || !profile || readOnly || sending) return;
    setSending(true);
    try {
      const token = await getIdToken();
      if (!token) {
        toast.error("Sesión expirada. Vuelve a iniciar sesión.");
        return;
      }

      const res = await fetch("/api/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ clientId, content: text }),
      });

      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(
          payload.error || "No se pudo enviar el mensaje.",
          "Revisa tu conexión o intenta nuevamente."
        );
        return;
      }

      const data = (await res.json()) as { message?: SharedNoteMessage };
      setDraft("");
      if (data.message) {
        setMessages((prev) => [...prev, data.message!]);
      } else {
        loadMessages();
      }
      window.dispatchEvent(new Event(MESSAGES_UPDATED_EVENT));
    } catch (err) {
      console.error("[SharedNotesConversation] Send failed:", err);
      toast.error(
        "No se pudo enviar el mensaje.",
        "Revisa tu conexión o intenta nuevamente."
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-card flex flex-col overflow-hidden">
      {/* Header */}
      {!hideHeader && (
        <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-brand-accent">
              <MessageSquare className="h-3.5 w-3.5" />
              {subtitle}
            </div>
            <h2 className="font-display text-2xl font-extrabold uppercase mt-0.5 leading-none">
              {title}
            </h2>
          </div>
        </div>
      )}

      {/* Messages Feed */}
      <div className="p-4 sm:p-5 space-y-3.5 max-h-[420px] min-h-[200px] overflow-y-auto bg-secondary/15">
        {loading ? (
          <div className="py-10 text-center text-xs uppercase tracking-widest text-muted-foreground">
            Cargando conversación...
          </div>
        ) : messages.length === 0 ? (
          <div className="py-10 text-center text-xs text-muted-foreground">
            {emptyText}
          </div>
        ) : (
          messages.map((msg) => {
            const isFromClient = msg.authorRole === "client";
            const isOwn = Boolean(profile && msg.authorId === profile.uid);
            const sender = isFromClient ? clientInfo : coachInfo;
            const displayName = msg.authorName || sender.name;

            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2.5 ${
                  isOwn ? "justify-end" : "justify-start"
                }`}
              >
                {!isOwn && (
                  <Avatar
                    name={displayName}
                    photoUrl={sender.photoUrl}
                    accent={!isFromClient}
                  />
                )}

                <div
                  className={`max-w-[82%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 space-y-1 border ${
                    isOwn
                      ? "rounded-br-sm border-brand-accent-border bg-brand-accent-soft text-foreground"
                      : "rounded-bl-sm border-border bg-card text-foreground"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-3 text-[10px]">
                    <span
                      className={`font-bold uppercase tracking-wider truncate ${
                        isOwn ? "text-brand-accent" : "text-muted-foreground"
                      }`}
                    >
                      {isOwn ? "Tú" : displayName}
                    </span>
                    <span className="text-muted-foreground tabular-metrics shrink-0">
                      {new Date(msg.createdAt).toLocaleString("es-CL", {
                        day: "2-digit",
                        month: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>

                  <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {renderTextWithLinks(msg.content)}
                  </p>
                </div>

                {isOwn && (
                  <Avatar
                    name={displayName}
                    photoUrl={profile?.photoUrl ?? sender.photoUrl}
                    accent={!isFromClient}
                  />
                )}
              </div>
            );
          })
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Composer */}
      {!readOnly && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-3 sm:p-4 border-t border-border bg-card flex items-end gap-2"
        >
          <textarea
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={placeholder}
            maxLength={3000}
            className="flex-1 min-w-0 max-h-28 resize-none rounded-xl border border-input bg-secondary/40 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <Button
            type="submit"
            disabled={sending || !draft.trim()}
            className="rounded-full h-10 px-4 text-xs font-bold uppercase tracking-wider gap-1.5 shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            {sending ? "Enviando..." : "Enviar"}
          </Button>
        </form>
      )}
    </div>
  );
}
