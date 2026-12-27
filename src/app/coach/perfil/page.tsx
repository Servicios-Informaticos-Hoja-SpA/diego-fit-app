"use client";

import { useRef, useState } from "react";
import { Check, Copy, ExternalLink, Link2, RotateCcw, Upload } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { ProfilePhotoCard } from "@/components/profile/ProfilePhotoCard";
import { CoachParametersCard } from "@/components/profile/CoachParametersCard";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useTheme } from "@/components/theme/ThemeProvider";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/ToastProvider";
import {
  buildBaseSlugCandidate,
  sanitizeLoginSlugInput,
} from "@/lib/branding/slug";
import { DEFAULT_ACCENT_HEX } from "@/lib/theme/color-engine";
import type { CoachLogoSource } from "@/types/user";

function resizeLogoToDataUrl(file: File, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Formato de imagen inválido."));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Canvas no disponible."));
        const scale = Math.min(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        const keepTransparency =
          file.type === "image/png" || file.type === "image/webp";
        resolve(
          keepTransparency
            ? canvas.toDataURL("image/png")
            : canvas.toDataURL("image/jpeg", 0.85)
        );
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function CoachProfilePage() {
  const { profile, refreshProfile, getIdToken } = useAuth();
  const { palette, setAccentHex, setBrandIdentity, resetBrandTheme } = useTheme();
  const toast = useToast();
  const logoFileRef = useRef<HTMLInputElement>(null);

  const isCoach = profile?.role === "coach";
  const coachInitials =
    `${profile?.firstName?.[0] ?? ""}${profile?.lastName?.[0] ?? ""}`.toUpperCase() ||
    "C";

  const initialUploaded =
    profile?.branding?.logoUploadedUrl ??
    (profile?.branding?.logoUrl?.startsWith("data:image/")
      ? profile.branding.logoUrl
      : null);
  const initialLink =
    profile?.branding?.logoLinkUrl ??
    (profile?.branding?.logoUrl &&
    !profile.branding.logoUrl.startsWith("data:image/")
      ? profile.branding.logoUrl
      : "");
  const initialSource: CoachLogoSource =
    profile?.branding?.logoSource ??
    (initialUploaded ? "upload" : initialLink ? "link" : "default");

  const [profileTab, setProfileTab] = useState<"brand" | "params">("brand");
  const [brandName, setBrandName] = useState(
    profile?.branding?.brandName || "Diego Fit"
  );
  const [loginSlug, setLoginSlug] = useState(
    profile?.branding?.loginSlug || ""
  );
  const [logoSource, setLogoSource] = useState<CoachLogoSource>(initialSource);
  const [logoUploadedUrl, setLogoUploadedUrl] = useState<string | null>(
    initialUploaded
  );
  const [logoLinkUrl, setLogoLinkUrl] = useState<string>(initialLink);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [accent, setAccent] = useState(
    profile?.branding?.accentHex || DEFAULT_ACCENT_HEX
  );

  const activeLogoUrl =
    logoSource === "upload"
      ? logoUploadedUrl
      : logoSource === "link"
      ? logoLinkUrl.trim() || null
      : null;
  const [bio, setBio] = useState(profile?.branding?.bio || "");
  const [whatsapp, setWhatsapp] = useState(
    profile?.branding?.whatsappNumber || ""
  );
  const [instagram, setInstagram] = useState(
    profile?.branding?.instagramHandle || ""
  );
  const [saving, setSaving] = useState(false);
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
      toast.success("Enlace del portal copiado.", fullUrl);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      toast.error("No se pudo copiar el enlace.");
    }
  }

  async function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const dataUrl = await resizeLogoToDataUrl(file, 256);
      setLogoUploadedUrl(dataUrl);
      setLogoSource("upload");
      toast.success("Imagen cargada. Guarda cambios para aplicarla.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo procesar la imagen."
      );
    } finally {
      setUploadingLogo(false);
      if (logoFileRef.current) logoFileRef.current.value = "";
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) {
        toast.error("Sesión expirada. Vuelve a iniciar sesión.");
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
          logoUrl: activeLogoUrl,
          logoSource,
          logoUploadedUrl,
          logoLinkUrl: logoLinkUrl.trim() || null,
          accentHex: accent,
          bio: bio.trim(),
          whatsappNumber: whatsapp.trim(),
          instagramHandle: instagram.trim(),
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        toast.error(payload.error || "No se pudieron guardar los cambios.");
        return;
      }

      if (payload.branding?.loginSlug !== undefined) {
        setLoginSlug(payload.branding.loginSlug || "");
      }
      if (payload.branding?.logoSource) {
        setLogoSource(payload.branding.logoSource);
      }
      setBrandIdentity(payload.branding);
      await refreshProfile();
      toast.success("Cambios de perfil y submarca guardados.");
    } catch {
      toast.error("Error de conexión al guardar el perfil.");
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
      <div className={profileTab === "params" ? "max-w-4xl mx-auto space-y-6" : "max-w-2xl mx-auto space-y-6"}>
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
              PERFIL Y SUBMARCA
            </h1>
            <div className="inline-flex items-center rounded-full border border-border bg-card p-1 self-start">
              <button
                type="button"
                onClick={() => setProfileTab("brand")}
                className="rounded-full px-4 py-1.5 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor:
                    profileTab === "brand"
                      ? "var(--brand-accent)"
                      : "transparent",
                  color:
                    profileTab === "brand"
                      ? "var(--brand-accent-fg)"
                      : "var(--muted-foreground)",
                }}
              >
                Perfil y marca
              </button>
              <button
                type="button"
                onClick={() => setProfileTab("params")}
                className="rounded-full px-4 py-1.5 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor:
                    profileTab === "params"
                      ? "var(--brand-accent)"
                      : "transparent",
                  color:
                    profileTab === "params"
                      ? "var(--brand-accent-fg)"
                      : "var(--muted-foreground)",
                }}
              >
                Parámetros
              </button>
            </div>
          </div>

          {profileTab === "brand" && (
            <>
              <ProfilePhotoCard />
              <p className="text-xs text-muted-foreground">
                Tus alumnos heredarán automáticamente este nombre, logo y paleta
                de color al iniciar sesión.
              </p>
            </>
          )}
        </div>

        {profileTab === "params" ? (
          <CoachParametersCard />
        ) : (
          <>

        {/* Shareable Coach-Branded Login Link (only for subleased coaches, not Master) */}
        {profile?.role === "coach" && (
          <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-brand-accent">
                  Enlace de login personalizado
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Comparte este enlace con tus alumnos para que inicien sesión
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
                <a
                  href={customLoginPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Ver
                </a>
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
              logoUrl={activeLogoUrl}
              fallbackInitials={isCoach ? coachInitials : null}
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

          <div
            className={`grid grid-cols-1 gap-4 ${
              profile?.role === "coach" ? "sm:grid-cols-2" : ""
            }`}
          >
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

            {profile?.role === "coach" && (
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
                    onChange={(e) =>
                      setLoginSlug(sanitizeLoginSlugInput(e.target.value))
                    }
                    placeholder={buildBaseSlugCandidate(
                      brandName,
                      profile?.firstName,
                      profile?.lastName
                    )}
                    maxLength={32}
                    className="w-full bg-transparent px-2.5 py-2 text-sm font-mono focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Enlace corto único (mín. 3 caracteres). Si lo dejas vacío se genera uno automáticamente sin choques.
                </p>
              </div>
            )}
          </div>

          {/* Logo Source: Upload, Link or Default (Diego logo / Coach initials) */}
          <div className="space-y-3 rounded-xl border border-border bg-secondary/25 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Logo de marca
              </label>
              <button
                type="button"
                onClick={() => {
                  setLogoSource("default");
                  toast.info(
                    isCoach
                      ? `Se usarán tus iniciales (${coachInitials}) al guardar.`
                      : "Se restaurará el logo de Diego Fit al guardar."
                  );
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                {isCoach
                  ? `Restaurar iniciales (${coachInitials})`
                  : "Restaurar logo Diego Fit"}
              </button>
            </div>

            {/* Active source selector when options exist */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-card p-1">
              <button
                type="button"
                disabled={!logoUploadedUrl}
                onClick={() => setLogoSource("upload")}
                className={`h-8 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  logoSource === "upload" && logoUploadedUrl
                    ? "bg-brand-accent text-brand-accent-fg"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Imagen subida
              </button>
              <button
                type="button"
                disabled={!logoLinkUrl.trim()}
                onClick={() => setLogoSource("link")}
                className={`h-8 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  logoSource === "link" && logoLinkUrl.trim()
                    ? "bg-brand-accent text-brand-accent-fg"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Usar enlace
              </button>
              <button
                type="button"
                onClick={() => setLogoSource("default")}
                className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                  logoSource === "default"
                    ? "bg-brand-accent text-brand-accent-fg"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {isCoach ? "Iniciales" : "Diego Fit"}
              </button>
            </div>

            {/* Option 1: Upload Image */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 rounded-lg border border-border bg-card overflow-hidden flex items-center justify-center shrink-0">
                  {logoUploadedUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={logoUploadedUrl}
                      alt="Logo subido"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <Upload className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold">
                    {logoUploadedUrl
                      ? "Imagen subida guardada"
                      : "Subir imagen desde tu dispositivo"}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    PNG, JPG o WebP (se ajusta automáticamente).
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  ref={logoFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoFileChange}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploadingLogo}
                  onClick={() => logoFileRef.current?.click()}
                  className="rounded-full text-xs gap-1.5"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingLogo
                    ? "Procesando..."
                    : logoUploadedUrl
                    ? "Cambiar imagen"
                    : "Subir imagen"}
                </Button>
              </div>
            </div>

            {/* Option 2: External Link */}
            <div className="space-y-1.5 pt-2 border-t border-border/70">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <Link2 className="h-3 w-3" />
                O usar enlace externo (opcional)
              </label>
              <input
                type="url"
                value={logoLinkUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setLogoLinkUrl(val);
                  if (val.trim() && logoSource === "default") {
                    setLogoSource("link");
                  }
                }}
                placeholder="https://..."
                className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm"
              />
            </div>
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

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="submit"
              disabled={saving}
              className="rounded-full font-bold uppercase tracking-wider px-6 shrink-0"
            >
              {saving ? "Guardando..." : "Guardar cambios"}
            </Button>
          </div>
        </form>
          </>
        )}
      </div>
    </AppShell>
  );
}
