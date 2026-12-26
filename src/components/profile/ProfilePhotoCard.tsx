"use client";

import { useRef, useState } from "react";
import { doc, updateDoc } from "firebase/firestore";
import { Camera, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { getFirebaseDb } from "@/lib/firebase/client";

function resizeImageToDataUrl(file: File, size = 256): Promise<string> {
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
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ProfilePhotoCard() {
  const { profile, refreshProfile } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!profile) return null;

  const initials = `${profile.firstName?.[0] ?? ""}${profile.lastName?.[0] ?? ""}`.toUpperCase() || "U";

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !profile) return;
    setBusy(true);
    setError(null);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 192);
      await updateDoc(doc(getFirebaseDb(), "users", profile.uid), {
        photoUrl: dataUrl,
        updatedAt: new Date().toISOString(),
      });
      await refreshProfile();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(
        msg.includes("permission") || msg.includes("insufficient")
          ? "Falta actualizar las reglas de Firestore para guardar fotos."
          : "No se pudo procesar la foto."
      );
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleRemove() {
    if (!profile) return;
    setBusy(true);
    setError(null);
    try {
      await updateDoc(doc(getFirebaseDb(), "users", profile.uid), {
        photoUrl: null,
        updatedAt: new Date().toISOString(),
      });
      await refreshProfile();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      data-tour="profile-photo"
      className="rounded-2xl border border-border bg-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="flex items-center gap-4">
        <div className="h-16 w-16 rounded-full border border-border bg-secondary overflow-hidden flex items-center justify-center shrink-0">
          {profile.photoUrl ? (
            <img
              src={profile.photoUrl}
              alt={`${profile.firstName} ${profile.lastName}`}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="text-lg font-extrabold text-muted-foreground">
              {initials}
            </span>
          )}
        </div>
        <div>
          <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Foto de perfil
          </div>
          <div className="text-sm font-bold mt-0.5">
            {profile.firstName} {profile.lastName}
          </div>
          <div className="text-xs text-muted-foreground">{profile.email}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="rounded-full text-xs gap-1.5"
        >
          <Camera className="h-3.5 w-3.5" />
          {busy ? "Subiendo..." : profile.photoUrl ? "Cambiar foto" : "Subir foto"}
        </Button>
        {profile.photoUrl && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={handleRemove}
            className="rounded-full text-xs gap-1 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Quitar
          </Button>
        )}
      </div>

      {error && (
        <p className="text-xs text-destructive">{error}</p>
      )}
    </div>
  );
}
