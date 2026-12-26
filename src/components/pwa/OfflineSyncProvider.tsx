"use client";

import { useCallback, useEffect, useRef } from "react";
import { doc, setDoc, updateDoc } from "firebase/firestore";
import { useAuth } from "@/components/auth/AuthProvider";
import { useToast } from "@/components/ui/ToastProvider";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  getOfflineOutbox,
  setOfflineOutbox,
  type OfflineOutboxItem,
} from "@/lib/offline/outbox";

export function OfflineSyncProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile, getIdToken } = useAuth();
  const toast = useToast();
  const syncingRef = useRef(false);

  // Register lightweight service worker for offline app shell
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Non-fatal in dev or restricted contexts
    });
  }, []);

  const flushOutbox = useCallback(async () => {
    if (!profile || profile.role !== "client") return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    if (syncingRef.current) return;

    const queue = getOfflineOutbox(profile.uid);
    if (queue.length === 0) return;

    syncingRef.current = true;
    const remaining: OfflineOutboxItem[] = [];
    let syncedCount = 0;

    try {
      const db = getFirebaseDb();
      const token = await getIdToken();

      for (const item of queue) {
        try {
          if (item.kind === "workout_complete") {
            const cleanLog = JSON.parse(JSON.stringify(item.logDoc));
            await setDoc(doc(db, "workoutLogs", item.logDoc.id), cleanLog);
            await updateDoc(doc(db, "scheduledSessions", item.sessionId), {
              status: "completed",
              activeLock: null,
              updatedAt: new Date().toISOString(),
            });
            if (item.runningPayload && token) {
              await fetch("/api/running/logs", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(item.runningPayload),
              });
            }
            syncedCount++;
          } else if (item.kind === "running_log") {
            if (!token) {
              remaining.push(item);
              continue;
            }
            const res = await fetch("/api/running/logs", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify(item.payload),
            });
            if (res.ok) {
              syncedCount++;
            } else {
              remaining.push(item);
            }
          }
        } catch {
          remaining.push(item);
        }
      }

      setOfflineOutbox(profile.uid, remaining);
      if (syncedCount > 0) {
        toast.success(
          `Conexión recuperada · ${syncedCount} registro(s) sincronizado(s).`
        );
      }
    } finally {
      syncingRef.current = false;
    }
  }, [profile, getIdToken, toast]);

  useEffect(() => {
    void flushOutbox();
    const onOnline = () => {
      void flushOutbox();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [flushOutbox]);

  return <>{children}</>;
}
