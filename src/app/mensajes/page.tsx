"use client";

import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { SharedNotesConversation } from "@/components/notes/SharedNotesConversation";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { UserDoc } from "@/types/user";

export default function ClientMessagesPage() {
  const { profile, coachBranding } = useAuth();
  const [coachInfo, setCoachInfo] = useState<{
    name: string;
    photoUrl: string | null;
  }>({
    name: coachBranding?.brandName || "Entrenador",
    photoUrl: null,
  });

  useEffect(() => {
    if (!profile?.coachId) return;
    let cancelled = false;
    async function loadCoach() {
      try {
        const snap = await getDoc(
          doc(getFirebaseDb(), "users", profile!.coachId!)
        );
        if (snap.exists() && !cancelled) {
          const data = snap.data() as UserDoc;
          const full = `${data.firstName ?? ""} ${data.lastName ?? ""}`.trim();
          setCoachInfo({
            name: full || data.branding?.brandName || "Entrenador",
            photoUrl: data.photoUrl ?? null,
          });
        }
      } catch {
        // Non-blocking fallback
      }
    }
    void loadCoach();
    return () => {
      cancelled = true;
    };
  }, [profile]);

  return (
    <AppShell allowedRoles={["client"]}>
      <div className="w-full max-w-3xl mx-auto space-y-4">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
          CHAT CON {coachInfo.name}
        </h1>

        {profile && (
          <SharedNotesConversation
            clientId={profile.uid}
            hideHeader
            clientInfo={{
              name:
                `${profile.firstName ?? ""} ${profile.lastName ?? ""}`.trim() ||
                "Alumno",
              photoUrl: profile.photoUrl ?? null,
            }}
            coachInfo={coachInfo}
            emptyText="¿Tienes alguna duda sobre tu rutina? Escríbele aquí a tu coach."
            placeholder={`Escríbele a ${coachInfo.name}...`}
          />
        )}
      </div>
    </AppShell>
  );
}
