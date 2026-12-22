"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { doc, updateDoc } from "firebase/firestore";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { ProfilePhotoCard } from "@/components/profile/ProfilePhotoCard";
import { TutorialCenterCard } from "@/components/tour/TutorialCenterCard";
import { Button } from "@/components/ui/button";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { PreferredUnit } from "@/types/user";

export default function ClientProfilePage() {
  const { profile, coachBranding, refreshProfile } = useAuth();
  const router = useRouter();

  const [phone, setPhone] = useState(profile?.phone || "");
  const [intervalsId, setIntervalsId] = useState(profile?.intervalsAthleteId || "");
  const [intervalsApiKey, setIntervalsApiKey] = useState(profile?.intervalsApiKey || "");
  const [unit, setUnit] = useState<PreferredUnit>(profile?.preferredUnit || "kg");
  const [autoPlay, setAutoPlay] = useState(profile?.autoPlayVideos ?? true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setSaved(false);
    try {
      await updateDoc(doc(getFirebaseDb(), "users", profile.uid), {
        phone: phone.trim() || null,
        intervalsAthleteId: intervalsId.trim() || null,
        intervalsApiKey: intervalsApiKey.trim() || null,
        preferredUnit: unit,
        autoPlayVideos: autoPlay,
        updatedAt: new Date().toISOString(),
      });
      await refreshProfile();
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  async function handleRepeatTour() {
    if (!profile) return;
    await updateDoc(doc(getFirebaseDb(), "users", profile.uid), {
      onboardingCompleted: false,
      tourCompleted: false,
      updatedAt: new Date().toISOString(),
    });
    await refreshProfile();
    router.push("/onboarding");
  }

  const whatsappClean = coachBranding?.whatsappNumber?.replace(/[^\d]/g, "");

  return (
    <AppShell allowedRoles={["client"]}>
      <div className="max-w-2xl mx-auto space-y-6">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Cuenta personal
          </div>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight mt-1">
            MI PERFIL
          </h1>
        </div>

        <ProfilePhotoCard />
        <TutorialCenterCard />

        {/* Read-only coach-assigned info */}
        <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Definido por tu entrenador (solo lectura)
          </div>
          <div className="text-sm font-semibold">
            Objetivo: {profile?.clientProfile?.goal || "Sin objetivo registrado"}
          </div>
          {profile?.paymentReminder?.enabled && (
            <div className="text-xs text-muted-foreground pt-2 border-t border-border">
              Recordatorio de cuota ({profile.paymentReminder.planType}) · Próximo
              vencimiento:{" "}
              <strong className="text-foreground tabular-metrics">
                {profile.paymentReminder.nextDueDate || "Sin fecha"}
              </strong>
            </div>
          )}
        </div>

        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-border bg-card p-5 space-y-4"
        >
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Teléfono / WhatsApp
            </label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
            />
          </div>

          <div data-tour="intervals-id-input" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                ID de Intervals.icu (opcional)
              </label>
              <input
                value={intervalsId}
                onChange={(e) => setIntervalsId(e.target.value)}
                placeholder="Ej. i12345"
                className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                API Key personal de Intervals.icu
              </label>
              <input
                type="password"
                value={intervalsApiKey}
                onChange={(e) => setIntervalsApiKey(e.target.value)}
                placeholder="Tu clave de intervals.icu → Settings"
                className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
            </div>
            <p className="sm:col-span-2 text-[11px] text-muted-foreground">
              En intervals.icu → Settings → Developer Settings copia tu API Key
              (y opcionalmente tu ID) para importar tus corridas sin depender de
              tu coach.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Unidad de carga
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as PreferredUnit)}
                className="w-full rounded-xl border border-input bg-secondary px-3 py-2 text-sm"
              >
                <option value="kg">Kilogramos (kg)</option>
                <option value="lb">Libras (lb)</option>
              </select>
            </div>

            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPlay}
                  onChange={(e) => setAutoPlay(e.target.checked)}
                />
                Autoreproducir video guía (silenciado)
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-brand-accent">
              {saved ? "Preferencias guardadas." : ""}
            </span>
            <Button
              type="submit"
              disabled={saving}
              className="rounded-full font-bold uppercase tracking-wider px-6"
            >
              {saving ? "Guardando..." : "Guardar"}
            </Button>
          </div>
        </form>

        <div className="flex flex-wrap gap-3">
          <Button variant="outline" size="sm" onClick={handleRepeatTour}>
            Repetir recorrido guiado
          </Button>
          {whatsappClean && (
            <a
              href={`https://wa.me/${whatsappClean}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center justify-center rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary"
            >
              WhatsApp del entrenador
            </a>
          )}
        </div>
      </div>
    </AppShell>
  );
}
