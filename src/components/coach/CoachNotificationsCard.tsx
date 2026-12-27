"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, Check, CheckCheck, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import type { CoachNotificationItem } from "@/app/api/coach/notifications/route";

export function CoachNotificationsCard() {
  const { getIdToken } = useAuth();
  const [items, setItems] = useState<CoachNotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;
        const res = await fetch("/api/coach/notifications", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as {
            items?: CoachNotificationItem[];
            unreadCount?: number;
          };
          setItems(data.items ?? []);
          setUnread(data.unreadCount ?? 0);
        }
      } catch {
        // ignore transient
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [getIdToken, reloadTick]);

  async function sendAction(
    action: "mark_read" | "mark_all_read" | "clear_all",
    id?: string
  ) {
    const token = await getIdToken();
    if (!token) return;
    await fetch("/api/coach/notifications", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, id }),
    });
    setReloadTick((n) => n + 1);
  }

  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden h-full flex flex-col">
      <div className="px-4 sm:px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <Bell className="h-3.5 w-3.5 text-brand-accent" />
          <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Notificaciones de alumnos ({unread} sin leer)
          </span>
        </div>
        {items.length > 0 && (
          <div className="flex items-center gap-1.5">
            {unread > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => sendAction("mark_all_read")}
                className="h-7 px-2.5 text-xs gap-1"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Marcar todas
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => sendAction("clear_all")}
              className="h-7 px-2.5 text-xs gap-1 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpiar
            </Button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="p-4 text-xs text-muted-foreground">
          Cargando notificaciones...
        </div>
      ) : items.length === 0 ? (
        <div className="p-4 text-xs text-muted-foreground">
          Sin notificaciones nuevas de tus alumnos.
        </div>
      ) : (
        <div className="divide-y divide-border max-h-64 overflow-y-auto">
          {items.slice(0, 8).map((n) => (
            <div
              key={n.id}
              className={`px-4 sm:px-5 py-3 flex items-center justify-between gap-3 ${
                n.read ? "opacity-60" : "bg-brand-accent/5"
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">
                  {n.clientId ? (
                    <Link
                      href={`/coach/alumnos/${n.clientId}`}
                      className="hover:underline"
                    >
                      {n.title}
                    </Link>
                  ) : (
                    n.title
                  )}
                </div>
                <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {n.detail} · {n.date.slice(0, 10)}
                </div>
              </div>
              {!n.read && (
                <button
                  type="button"
                  onClick={() => sendAction("mark_read", n.id)}
                  title="Marcar como leída"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border text-brand-accent hover:bg-brand-accent hover:text-black transition-colors"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
