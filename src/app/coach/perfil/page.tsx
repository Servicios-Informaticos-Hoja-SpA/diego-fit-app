"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { ProfilePhotoCard } from "@/components/profile/ProfilePhotoCard";
import { TutorialCenterCard } from "@/components/tour/TutorialCenterCard";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useTheme } from "@/components/theme/ThemeProvider";
import { Button } from "@/components/ui/button";
import { DEFAULT_ACCENT_HEX } from "@/lib/theme/color-engine";

function sanitizeSlugInput(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-/, "");
}

export default function CoachProfilePage() {
  const { profile, refreshProfile, getIdToken } = useAuth();
  const { palette, setAccentHex, setBrandIdentity, resetBrandTheme } = useTheme();

  const [brandName, setBrandName] = useState(
    profile?.branding?.brandName || "Diego Fit"
  );
  const [loginSlug, setLoginSlug] = useState(
    profile?.branding?.loginSlug || ""
  );
  const [logoUrl, setLogoUrl] = useState(profile?.branding?.logoUrl || "");
  const [accent, setAccent] = useState(
    profile?.branding?.accentHex || DEFAULT_ACCENT_HEX
  );
  const [bio, setBio] = useState(profile?.branding?.bio || "");
  const [whatsapp, setWhatsapp] = useState(
    profile?.branding?.whatsappNumber || ""
  );
  const [instagram, setInstagram] = useState(
    profile?.branding?.instagramHandle || ""
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const activeIdentifier =
    profile?.branding?.loginSlug || profile?.uid || "";
  const customLoginPath = activeIdentifier
    ? `/login/${activeIdentifier}`
    : "/login";

  async function handleCopyLoginLink() {
    if (typeof window === "undefined") return;
    const fullUrl = `${window.location.origin}${customLoginPath}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Fallback
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setSavedNotice(false);
    setSaveError(null);
    try {
      const token = await getIdToken();
      if (!token) {
        setSaveError("Sesión expirada. Volvé a iniciar sesión.");
        return;
      }

      const res = await fetch("/api/coach/branding", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          brandName: brandName.trim() || "Diego Fit",
          loginSlug: loginSlug.trim().replace(/-+$/, "") || null,
          logoUrl: logoUrl.trim() || null,
          accentHex: accent,
          bio: bio.trim(),
          whatsappNumber: whatsapp.trim(),
          instagramHandle: instagram.trim(),
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setSaveError(payload.error || "No se pudieron guardar los cambios.");
        return;
      }

      if (payload.branding?.loginSlug !== undefined) {
        setLoginSlug(payload.branding.loginSlug || "");
      }
      setBrandIdentity(payload.branding);
      await refreshProfile();
      setSavedNotice(true);
    } catch {
      setSaveError("Error de conexión al guardar el perfil.");
    } finally {
      setSaving(false);
    }
  }

  function handleRestoreDefault() {
    setAccent(DEFAULT_ACCENT_HEX);
    resetBrandTheme();
  }

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="max-w-2xl mx-auto space-y-6">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Identidad white-label
          </div>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight mt-1">
            PERFIL Y SUBMARCA
          </h1>
          <ProfilePhotoCard />
          <TutorialCenterCard />
          <p className="text-xs text-muted-foreground mt-1">
            Tus alumnos heredarán automáticamente este nombre, logo y paleta de
            color al iniciar sesión.
          </p>
        </div>

        {/* Shareable Coach-Branded Login Link */}
        {profile && (
          <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-brand-accent">
                  Enlace de login personalizado
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Compartí este enlace con tus alumnos para que inicien sesión
                  viendo tu imagen, nombre de marca y color.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="flex-1 rounded-xl border border-input bg-secondary/50 px-3 py-2 text-xs font-mono truncate select-all">
                {customLoginPath}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleCopyLoginLink}
                  className="rounded-full text-xs font-bold uppercase gap-1.5 px-4"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copiar enlace
                    </>
                  )}
                </Button>
                <Link
                  href={customLoginPath}
                  target="_blank"
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Ver
                </Link>
              </div>
            </div>
          </div>
        )}

        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-border bg-card p-6 space-y-5"
        >
          <div className="flex items-center justify-between pb-4 border-b border-border">
            <BrandLogo
              brandName={brandName}
              logoUrl={logoUrl || null}
              size={32}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRestoreDefault}
            >
              Restaurar Volt Lime
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Nombre de marca
              </label>
              <input
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Usuario para enlace corto
              </label>
              <div className="flex items-center rounded-xl border border-input bg-secondary/50 overflow-hidden focus-within:ring-2 focus-within:ring-ring">
                <span className="px-2.5 text-xs font-mono text-muted-foreground border-r border-border select-none">
                  /login/
                </span>
                <input
                  value={loginSlug}
                  onChange={(e) => setLoginSlug(sanitizeSlugInput(e.target.value))}
                  placeholder="ej. diego"
                  maxLength={32}
                  className="w-full bg-transparent px-2.5 py-2 text-sm font-mono focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                Solo minúsculas, números y guiones (mín. 3 caracteres).
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              URL de logo o imagen (opcional)
            </label>
            <input
              type="url"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
            />
          </div>

          {/* Dynamic Color Theory Bar */}
          <div className="grid grid-cols-3 divide-x divide-border border-y border-border py-4">
            <div className="pr-3">
              <div className="text-xs text-muted-foreground uppercase">
                Color principal
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="color"
                  value={accent}
                  onChange={(e) => {
                    setAccent(e.target.value);
                    setAccentHex(e.target.value);
                  }}
                  className="h-6 w-6 cursor-pointer bg-transparent border-0"
                />
                <span className="text-xs font-mono tabular-metrics">
                  {palette.accent}
                </span>
              </div>
            </div>
            <div className="px-3">
              <div className="text-xs text-muted-foreground uppercase">
                Complementario
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <span
                  className="h-4 w-4 rounded-full border border-border"
                  style={{ backgroundColor: palette.complementary }}
                />
                <span className="text-xs font-mono tabular-metrics">
                  {palette.complementary}
                </span>
              </div>
            </div>
            <div className="pl-3">
              <div className="text-xs text-muted-foreground uppercase">
                Contraste
              </div>
              <div className="mt-1.5 text-sm font-bold tabular-metrics">
                {palette.contrastRatio}:1
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                WhatsApp de contacto
              </label>
              <input
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+56 9 1234 5678"
                className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Instagram
              </label>
              <input
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="@usuario"
                className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Biografía breve
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full rounded-xl border border-input bg-secondary/50 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <span
              className={
                saveError
                  ? "text-xs text-destructive"
                  : "text-xs text-brand-accent"
              }
            >
              {saveError
                ? saveError
                : savedNotice
                ? "Cambios guardados correctamente."
                : ""}
            </span>
            <Button
              type="submit"
              disabled={saving}
              className="rounded-full font-bold uppercase tracking-wider px-6 shrink-0"
            >
              {saving ? "Guardando..." : "Guardar cambios"}
            </Button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
