"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Pencil,
  Play,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import { getDownloadURL, ref as storageRef, uploadBytesResumable } from "firebase/storage";
import { useAuth } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import {
  BrandMediaPlaceholder,
  extractInstagramEmbedUrl,
  isDirectVideoUrl,
  YouTubeFacade,
} from "@/components/media/YouTubeFacade";
import { getFirebaseStorage } from "@/lib/firebase/client";
import type { ExerciseFolderDoc } from "@/app/api/exercises/folders/route";
import { Button } from "@/components/ui/button";
import { useCoachParameters } from "@/hooks/useCoachParameters";
import {
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  FormDrawer,
  FormSection,
  SegmentedControl,
} from "@/components/ui/FormDrawer";
import {
  ExerciseGridSkeleton,
  ListCardSkeleton,
} from "@/components/ui/Skeletons";
import { useToast } from "@/components/ui/ToastProvider";
import {
  invalidateCache,
  loadCoachExercisesCached,
} from "@/lib/cache/client-cache";
import {
  extractYouTubeVideoId,
  getYouTubeThumbnailUrl,
} from "@/lib/media/youtube";
import {
  type EquipmentType,
  type ExerciseCategory,
  type ExerciseDoc,
  type ExerciseMetricType,
  type ExerciseScope,
  type MuscleGroup,
} from "@/types/exercise";

interface SearchResponse {
  items: ExerciseDoc[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  newlyImportedCount: number;
  externalApiConfigured: boolean;
}

export default function CoachExerciseLibraryPage() {
  const { profile, getIdToken } = useAuth();
  const toast = useToast();
  const {
    visibleMuscles,
    visibleEquipment,
    visibleCategories,
    visibleMetricTypes,
    muscleLabel,
    equipmentLabel,
    categoryLabel,
    metricLabel,
  } = useCoachParameters();
  const isMaster = profile?.role === "master";

  const [items, setItems] = useState<ExerciseDoc[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [pageLimit, setPageLimit] = useState(6);

  useEffect(() => {
    function computeLimit() {
      const h = window.innerHeight;
      const w = window.innerWidth;
      if (viewMode === "list") {
        setPageLimit(Math.max(4, Math.min(8, Math.floor((h - 270) / 74))));
      } else {
        const cols = w >= 1280 ? 3 : w >= 768 ? 2 : 1;
        const rows = cols === 1 ? 4 : 2;
        setPageLimit(cols * rows);
      }
    }
    computeLimit();
    window.addEventListener("resize", computeLimit);
    return () => window.removeEventListener("resize", computeLimit);
  }, [viewMode]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [externalConfigured, setExternalConfigured] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  // Filters
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | "">("");
  const [equipment, setEquipment] = useState<EquipmentType | "">("");
  const [metricType, setMetricType] = useState<ExerciseMetricType | "">("");
  const [scopeFilter, setScopeFilter] = useState<"all" | "global" | "personal">(
    "all"
  );
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const activeFilterCount =
    (muscle ? 1 : 0) +
    (equipment ? 1 : 0) +
    (metricType ? 1 : 0) +
    (scopeFilter !== "all" ? 1 : 0);

  // Create/Edit panel
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ExerciseDoc | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState("");
  const [scope, setScope] = useState<ExerciseScope>("personal");
  const [primaryMuscle, setPrimaryMuscle] = useState<MuscleGroup>("cuadriceps");
  const [selectedEquipment, setSelectedEquipment] = useState<EquipmentType[]>([
    "peso_corporal",
  ]);
  const [category, setCategory] = useState<ExerciseCategory>("fuerza");
  const [defaultMetricType, setDefaultMetricType] =
    useState<ExerciseMetricType>("weight_reps");
  const [unilateral, setUnilateral] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [technicalCues, setTechnicalCues] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [youtubeStartSec, setYoutubeStartSec] = useState("");
  const [youtubeEndSec, setYoutubeEndSec] = useState("");
  const [fallbackMediaUrl, setFallbackMediaUrl] = useState("");
  const [alternativeIds, setAlternativeIds] = useState<string[]>([]);
  const [alternativeSearch, setAlternativeSearch] = useState("");
  const [allExercisesCatalog, setAllExercisesCatalog] = useState<ExerciseDoc[]>([]);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Exercise folders (like Pizarras)
  const [folders, setFolders] = useState<ExerciseFolderDoc[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<ExerciseFolderDoc | null>(null);
  const [folderName, setFolderName] = useState("");
  const [folderExerciseIds, setFolderExerciseIds] = useState<string[]>([]);
  const [folderSearch, setFolderSearch] = useState("");
  const [savingFolder, setSavingFolder] = useState(false);

  const loadFolders = useCallback(async () => {
    if (!profile) return;
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch("/api/exercises/folders", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: ExerciseFolderDoc[] };
        setFolders(data.items ?? []);
      }
    } catch {
      // Non-blocking
    }
  }, [profile, getIdToken]);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    async function init() {
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;
        const res = await fetch("/api/exercises/folders", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as { items?: ExerciseFolderDoc[] };
          setFolders(data.items ?? []);
        }
      } catch {
        // Non-blocking
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [profile, getIdToken]);

  const selectedFolder = useMemo(
    () =>
      selectedFolderId
        ? folders.find((f) => f.id === selectedFolderId) ?? null
        : null,
    [folders, selectedFolderId]
  );

  // Detail preview modal
  const [previewExercise, setPreviewExercise] = useState<ExerciseDoc | null>(
    null
  );

  const triggerReload = useCallback(() => {
    if (profile) invalidateCache(`exercises:${profile.uid}`);
    setReloadTick((n) => n + 1);
  }, [profile]);

  const executeSearch = useCallback(
    async (includeExternal = false): Promise<SearchResponse | null> => {
      if (!profile) return null;

      // External API Ninjas lookup goes through the server route
      if (includeExternal) {
        try {
          const token = await getIdToken();
          if (token) {
            const params = new URLSearchParams({
              scope: scopeFilter,
              page: String(page),
              limit: String(pageLimit),
              includeExternal: "true",
            });
            if (q.trim()) params.set("q", q.trim());
            if (muscle) params.set("muscle", muscle);
            if (equipment) params.set("equipment", equipment);
            if (metricType) params.set("metricType", metricType);

            const res = await fetch(
              `/api/exercises/search?${params.toString()}`,
              {
                headers: { Authorization: `Bearer ${token}` },
              }
            );
            if (res.ok) {
              const data = (await res.json()) as SearchResponse;
              if (data.newlyImportedCount > 0) {
                invalidateCache(`exercises:${profile.uid}`);
              }
              return data;
            }
          }
        } catch {
          // Fall through to local cached catalog
        }
      }

      // Fast cached local catalog (shared with /coach/plantillas and /coach/alumnos/[clientId])
      try {
        const allExercises = await loadCoachExercisesCached(profile.uid);
        const scoped = allExercises.filter((ex) => {
          if (scopeFilter === "global") return ex.scope === "global";
          if (scopeFilter === "personal") {
            return ex.scope === "personal" && ex.ownerCoachId === profile.uid;
          }
          return true;
        });

        const qLower = q.trim().toLowerCase();
        const folderSet = selectedFolder
          ? new Set(selectedFolder.exerciseIds)
          : null;
        const filtered = scoped.filter((ex) => {
          if (folderSet && !folderSet.has(ex.id)) return false;
          if (muscle && ex.primaryMuscle !== muscle) return false;
          if (equipment && !ex.equipment.includes(equipment)) return false;
          if (metricType && ex.defaultMetricType !== metricType) return false;
          if (qLower) {
            const hay = [ex.name, ...(ex.aliases ?? []), ex.instructions]
              .join(" ")
              .toLowerCase();
            if (!hay.includes(qLower)) return false;
          }
          return true;
        });

        const limit = pageLimit;
        const totalItems = filtered.length;
        const pages = Math.max(1, Math.ceil(totalItems / limit));
        const safePage = Math.min(page, pages);
        const start = (safePage - 1) * limit;

        return {
          items: filtered.slice(start, start + limit),
          total: totalItems,
          page: safePage,
          limit,
          totalPages: pages,
          newlyImportedCount: 0,
          externalApiConfigured: true,
        };
      } catch {
        return null;
      }
    },
    [profile, getIdToken, scopeFilter, page, pageLimit, q, muscle, equipment, metricType, selectedFolder]
  );

  function goToPage(nextPage: number) {
    if (nextPage === page) return;
    setPage(nextPage);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  function applyFilterChange(updater: () => void) {
    setPage(1);
    updater();
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    async function load() {
      try {
        const data = await executeSearch(false);
        if (data && !cancelled) {
          setItems(data.items);
          setTotal(data.total);
          setTotalPages(data.totalPages);
          setExternalConfigured(data.externalApiConfigured);
          if (data.newlyImportedCount > 0) {
            toast.success(
              `Se incorporaron ${data.newlyImportedCount} ejercicios nuevos al catálogo global.`
            );
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [profile, executeSearch, reloadTick, toast]);

  async function handleExpandFromApi() {
    const data = await executeSearch(true);
    if (data) {
      setItems(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      if (data.newlyImportedCount > 0) {
        toast.success(
          `Se importaron ${data.newlyImportedCount} ejercicios nuevos (sin máquinas ni poleas).`
        );
      } else {
        toast.info(
          "No se encontraron ejercicios nuevos en la API externa para este filtro."
        );
      }
    }
  }

  function openCreateForm() {
    setEditing(null);
    setName("");
    setScope(isMaster ? "global" : "personal");
    setPrimaryMuscle("cuadriceps");
    setSelectedEquipment(["peso_corporal"]);
    setCategory("fuerza");
    setDefaultMetricType("weight_reps");
    setUnilateral(false);
    setInstructions("");
    setTechnicalCues("");
    setYoutubeUrl("");
    setYoutubeStartSec("");
    setYoutubeEndSec("");
    setFallbackMediaUrl("");
    setAlternativeIds([]);
    setAlternativeSearch("");
    setFormError(null);
    setShowForm(true);
    if (profile && allExercisesCatalog.length === 0) {
      void loadCoachExercisesCached(profile.uid).then(setAllExercisesCatalog).catch(() => {});
    }
  }

  function openEditForm(ex: ExerciseDoc) {
    setEditing(ex);
    setName(ex.name);
    setScope(ex.scope);
    setPrimaryMuscle(ex.primaryMuscle);
    setSelectedEquipment(ex.equipment);
    setCategory(ex.category);
    setDefaultMetricType(ex.defaultMetricType);
    setUnilateral(ex.unilateral);
    setInstructions(ex.instructions);
    setTechnicalCues(ex.technicalCues || "");
    setYoutubeUrl(ex.youtubeUrl || "");
    setYoutubeStartSec(
      ex.youtubeStartSec !== null && ex.youtubeStartSec !== undefined
        ? String(ex.youtubeStartSec)
        : ""
    );
    setYoutubeEndSec(
      ex.youtubeEndSec !== null && ex.youtubeEndSec !== undefined
        ? String(ex.youtubeEndSec)
        : ""
    );
    setFallbackMediaUrl(ex.fallbackMediaUrl || "");
    setAlternativeIds(ex.alternativeExerciseIds || []);
    setAlternativeSearch("");
    setFormError(null);
    setShowForm(true);
    if (profile && allExercisesCatalog.length === 0) {
      void loadCoachExercisesCached(profile.uid).then(setAllExercisesCatalog).catch(() => {});
    }
  }

  async function handleVideoFileUpload(file: File) {
    if (!profile) return;
    if (!file.type.startsWith("video/")) {
      toast.error("Selecciona un archivo de video válido (MP4, MOV o WebM).");
      return;
    }
    const maxBytes = 40 * 1024 * 1024;
    if (file.size > maxBytes) {
      toast.error("El video supera el máximo permitido de 40 MB.");
      return;
    }

    setUploadingVideo(true);
    setUploadProgress(5);
    setFormError(null);

    try {
      // Path A: <= 4 MB via server API (works without client Storage rules/CORS)
      if (file.size <= 4 * 1024 * 1024) {
        const token = await getIdToken();
        if (!token) throw new Error("Sesión expirada.");
        const formData = new FormData();
        formData.append("file", file);
        setUploadProgress(45);
        const res = await fetch("/api/exercises/upload-video", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
        const data = (await res.json()) as { url?: string; error?: string };
        if (!res.ok || !data.url) {
          throw new Error(data.error || "No se pudo subir el video.");
        }
        setUploadProgress(100);
        setFallbackMediaUrl(data.url);
        setYoutubeUrl("");
        toast.success("Video subido y listo para previsualizar.");
        return;
      }

      // Path B: > 4 MB up to 40 MB via Firebase Storage resumable client upload
      const ext = file.name.split(".").pop()?.toLowerCase() || "mp4";
      const path = `exercise-videos/${profile.uid}/${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext}`;
      const storage = getFirebaseStorage();
      const sRef = storageRef(storage, path);

      const url = await new Promise<string>((resolve, reject) => {
        const task = uploadBytesResumable(sRef, file, {
          contentType: file.type || "video/mp4",
          cacheControl: "public, max-age=31536000",
        });
        task.on(
          "state_changed",
          (snap) => {
            const pct = Math.round(
              (snap.bytesTransferred / Math.max(1, snap.totalBytes)) * 100
            );
            setUploadProgress(Math.max(5, pct));
          },
          (err) => reject(err),
          async () => {
            try {
              resolve(await getDownloadURL(task.snapshot.ref));
            } catch (e) {
              reject(e);
            }
          }
        );
      });

      setFallbackMediaUrl(url);
      setYoutubeUrl("");
      toast.success("Video subido y listo para previsualizar.");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo subir el video. Verifica que Firebase Storage esté habilitado.";
      toast.error("Error al subir video", msg);
    } finally {
      setUploadingVideo(false);
      setUploadProgress(0);
    }
  }

  async function handlePhotoFileUpload(file: File) {
    if (!profile) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Selecciona una imagen válida (JPG, PNG o WebP).");
      return;
    }

    setUploadingPhoto(true);
    setFormError(null);
    try {
      // Compress on canvas (max 1200px wide, JPEG 82%) for fast upload & crisp display
      const compressedBlob = await new Promise<Blob>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error("Formato de imagen inválido."));
          img.onload = () => {
            const maxDim = 1200;
            let w = img.width;
            let h = img.height;
            if (w > maxDim || h > maxDim) {
              const ratio = Math.min(maxDim / w, maxDim / h);
              w = Math.round(w * ratio);
              h = Math.round(h * ratio);
            }
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              reject(new Error("Canvas no disponible."));
              return;
            }
            ctx.drawImage(img, 0, 0, w, h);
            canvas.toBlob(
              (blob) => {
                if (blob) resolve(blob);
                else reject(new Error("No se pudo procesar la imagen."));
              },
              "image/jpeg",
              0.82
            );
          };
          img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      });

      const token = await getIdToken();
      if (!token) throw new Error("Sesión expirada.");
      const formData = new FormData();
      formData.append(
        "file",
        new File([compressedBlob], "ejercicio.jpg", { type: "image/jpeg" })
      );

      const res = await fetch("/api/exercises/upload-video", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || "No se pudo subir la foto.");
      }

      setFallbackMediaUrl(data.url);
      setYoutubeUrl("");
      toast.success("Foto subida y lista para previsualizar.");
    } catch (err) {
      toast.error(
        "Error al subir foto",
        err instanceof Error ? err.message : "Intenta nuevamente."
      );
    } finally {
      setUploadingPhoto(false);
    }
  }

  function openFolderModal(folder: ExerciseFolderDoc | null) {
    setEditingFolder(folder);
    setFolderName(folder?.name ?? "");
    setFolderExerciseIds(folder?.exerciseIds ?? []);
    setFolderSearch("");
    setFolderModalOpen(true);
    if (profile && allExercisesCatalog.length === 0) {
      void loadCoachExercisesCached(profile.uid).then(setAllExercisesCatalog).catch(() => {});
    }
  }

  async function handleSaveFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!folderName.trim()) return;
    setSavingFolder(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const isEdit = Boolean(editingFolder);
      const res = await fetch("/api/exercises/folders", {
        method: isEdit ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          isEdit
            ? {
                id: editingFolder!.id,
                name: folderName.trim(),
                exerciseIds: folderExerciseIds,
              }
            : {
                name: folderName.trim(),
                exerciseIds: folderExerciseIds,
              }
        ),
      });
      const data = (await res.json()) as { item?: ExerciseFolderDoc; error?: string };
      if (!res.ok) {
        toast.error(data.error || "No se pudo guardar la carpeta.");
        return;
      }
      setFolderModalOpen(false);
      setEditingFolder(null);
      await loadFolders();
      if (data.item) setSelectedFolderId(data.item.id);
      toast.success(isEdit ? "Carpeta actualizada." : "Carpeta creada.");
    } finally {
      setSavingFolder(false);
    }
  }

  async function handleDeleteFolder(folderId: string) {
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch(
        `/api/exercises/folders?id=${encodeURIComponent(folderId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.ok) {
        if (selectedFolderId === folderId) setSelectedFolderId(null);
        await loadFolders();
        toast.info("Carpeta eliminada.");
      } else {
        toast.error("No se pudo eliminar la carpeta.");
      }
    } catch {
      toast.error("Error de conexión al eliminar la carpeta.");
    }
  }

  const alternativePool = useMemo(() => {
    const map = new Map<string, ExerciseDoc>();
    for (const ex of allExercisesCatalog) map.set(ex.id, ex);
    for (const ex of items) map.set(ex.id, ex);
    return Array.from(map.values()).filter((ex) => ex.id !== editing?.id);
  }, [allExercisesCatalog, items, editing?.id]);

  const filteredAlternativeCandidates = useMemo(() => {
    const term = alternativeSearch.trim().toLowerCase();
    if (!term) return [];
    return alternativePool
      .filter((cand) => {
        const haystack = `${cand.name} ${(cand.aliases ?? []).join(" ")} ${muscleLabel(
          cand.primaryMuscle
        )}`.toLowerCase();
        return haystack.includes(term);
      })
      .slice(0, 12);
  }, [alternativePool, alternativeSearch, muscleLabel]);

  function toggleEquipment(eq: EquipmentType) {
    setSelectedEquipment((prev) =>
      prev.includes(eq)
        ? prev.length > 1
          ? prev.filter((x) => x !== eq)
          : prev
        : [...prev, eq]
    );
  }

  function toggleAlternative(id: string) {
    setAlternativeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) return;

      // If user pasted an Instagram URL into the YouTube field, route it seamlessly to fallbackMediaUrl
      const rawYt = youtubeUrl.trim();
      const isIgInYt = Boolean(extractInstagramEmbedUrl(rawYt));
      const finalYoutubeUrl = isIgInYt ? null : rawYt || null;
      const finalFallbackMediaUrl = isIgInYt
        ? rawYt
        : fallbackMediaUrl.trim() || null;

      const payload = {
        ...(editing ? {} : { scope }),
        name,
        primaryMuscle,
        equipment: selectedEquipment,
        category,
        defaultMetricType,
        unilateral,
        instructions,
        technicalCues: technicalCues.trim() || null,
        youtubeUrl: finalYoutubeUrl,
        youtubeStartSec:
          finalYoutubeUrl && youtubeStartSec ? Number(youtubeStartSec) : null,
        youtubeEndSec:
          finalYoutubeUrl && youtubeEndSec ? Number(youtubeEndSec) : null,
        fallbackMediaUrl: finalFallbackMediaUrl,
        alternativeExerciseIds: alternativeIds,
      };

      const url = editing
        ? `/api/exercises/${editing.id}`
        : "/api/exercises";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const body = await res.json();
      if (!res.ok) {
        setFormError(body.error || "No se pudo guardar el ejercicio.");
        return;
      }

      setShowForm(false);
      setEditing(null);
      triggerReload();
    } finally {
      setSaving(false);
    }
  }

  async function handleClone(ex: ExerciseDoc) {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/exercises/${ex.id}/clone`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      toast.success(
        `Clonaste "${ex.name}" a tu biblioteca personal para personalizarlo.`
      );
      triggerReload();
    }
  }

  async function handleArchive(ex: ExerciseDoc) {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/exercises/${ex.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ archived: true }),
    });
    if (res.ok) {
      triggerReload();
    }
  }

  const liveVideoId = extractYouTubeVideoId(youtubeUrl);

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      <div className="flex flex-col gap-4 lg:h-[calc(100dvh-4rem)]">
        {/* Header */}
        <div className="shrink-0 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
              BIBLIOTECA
              <span className="hidden sm:inline"> DE EJERCICIOS</span>
            </h1>
            <Button
              size="sm"
              onClick={showForm ? () => setShowForm(false) : openCreateForm}
              className="sm:hidden rounded-full font-bold uppercase tracking-wider px-3.5 h-8 text-[11px] shrink-0"
            >
              {showForm ? "Cerrar" : "+ Nuevo"}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-border bg-card p-0.5 sm:p-1">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`px-2.5 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold transition-colors ${
                  viewMode === "grid"
                    ? "bg-brand-accent text-black"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Tarjetas
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`px-2.5 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold transition-colors ${
                  viewMode === "list"
                    ? "bg-brand-accent text-black"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Lista
              </button>
            </div>
            {externalConfigured && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleExpandFromApi}
                className="rounded-full text-[11px] sm:text-xs font-semibold h-8 sm:h-9 px-3"
              >
                Ampliar catálogo
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => openFolderModal(null)}
              className="rounded-full text-[11px] sm:text-xs font-semibold h-8 sm:h-9 px-3 gap-1.5"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Carpeta
            </Button>
            <Button
              onClick={showForm ? () => setShowForm(false) : openCreateForm}
              className="hidden sm:inline-flex rounded-full font-bold uppercase tracking-wider px-5 h-10"
            >
              {showForm ? "Cerrar formulario" : "+ Nuevo ejercicio"}
            </Button>
          </div>
        </div>

        {/* Create / Edit Exercise Slide-Over Drawer */}
        <FormDrawer
          open={showForm}
          onClose={() => setShowForm(false)}
          size="lg"
          eyebrow={editing ? "Editar ejercicio" : "Biblioteca de ejercicios"}
          title={editing ? editing.name : "NUEVO EJERCICIO"}
          subtitle="Configura la ficha técnica, el equipamiento permitido y el video de YouTube no listado."
          footer={
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowForm(false)}
                className="w-full sm:w-auto rounded-full px-5 h-10 text-xs font-semibold"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                form="exercise-editor-form"
                disabled={saving}
                className="w-full sm:w-auto rounded-full font-bold uppercase tracking-wider px-6 h-10 text-xs"
              >
                {saving
                  ? "Guardando..."
                  : editing
                  ? "Guardar cambios"
                  : "Crear ejercicio"}
              </Button>
            </div>
          }
        >
          <form
            id="exercise-editor-form"
            onSubmit={handleSubmit}
            className="space-y-6"
          >
            <FormSection title="1. Identidad y clasificación">
              {!editing && isMaster && (
                <div>
                  <label className={FIELD_LABEL_CLASS}>Alcance</label>
                  <SegmentedControl
                    value={scope}
                    onChange={setScope}
                    options={[
                      { value: "global", label: "Biblioteca global" },
                      { value: "personal", label: "Solo personal" },
                    ]}
                  />
                </div>
              )}

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Nombre en español *
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Sentadilla búlgara con mancuernas"
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={FIELD_LABEL_CLASS}>Grupo muscular</label>
                  <select
                    value={primaryMuscle}
                    onChange={(e) =>
                      setPrimaryMuscle(e.target.value as MuscleGroup)
                    }
                    className={FIELD_INPUT_CLASS}
                  >
                    {visibleMuscles.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={FIELD_LABEL_CLASS}>Categoría</label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as ExerciseCategory)
                    }
                    className={FIELD_INPUT_CLASS}
                  >
                    {visibleCategories.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={FIELD_LABEL_CLASS}>Tipo de carga</label>
                  <select
                    value={defaultMetricType}
                    onChange={(e) =>
                      setDefaultMetricType(
                        e.target.value as ExerciseMetricType
                      )
                    }
                    className={FIELD_INPUT_CLASS}
                  >
                    {visibleMetricTypes.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </FormSection>

            <FormSection
              title="2. Equipamiento y ejecución"
              description="Pesos libres, movilidad, funcional y bandas (sin máquinas ni poleas)."
            >
              <div className="flex flex-wrap gap-1.5">
                {visibleEquipment.map((opt) => {
                  const k = opt.key as EquipmentType;
                  const label = opt.label;
                  const active = selectedEquipment.includes(k);
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => toggleEquipment(k)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                        active
                          ? "border-brand-accent bg-brand-accent/15 text-foreground"
                          : "border-border bg-secondary/30 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setUnilateral((v) => !v)}
                className="w-full flex items-center justify-between rounded-xl border border-border bg-secondary/35 px-4 py-2.5 text-left hover:bg-secondary/60 transition-colors"
              >
                <span className="text-xs font-semibold">
                  Ejercicio unilateral (izquierda / derecha)
                </span>
                <span
                  className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                    unilateral
                      ? "bg-brand-accent"
                      : "bg-secondary border border-border"
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full transition-transform ${
                      unilateral
                        ? "translate-x-4 bg-brand-accent-fg"
                        : "translate-x-0 bg-muted-foreground"
                    }`}
                  />
                </span>
              </button>

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Instrucciones paso a paso
                </label>
                <textarea
                  rows={3}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Describí la postura inicial, ejecución y respiración..."
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Clave técnica / cue (opcional)
                </label>
                <input
                  value={technicalCues}
                  onChange={(e) => setTechnicalCues(e.target.value)}
                  placeholder="Ej. Rodilla alineada con el pie, torso firme"
                  className={FIELD_INPUT_CLASS}
                />
              </div>
            </FormSection>

            <FormSection
              title="3. Video, Foto o Enlace (YouTube / Instagram)"
              description="Sube un video o foto directo desde tu celular o PC, o pega un enlace de YouTube o Instagram público (Reel / Post). Si lo dejas vacío se mostrará tu logo."
            >
              {/* Direct Video & Photo Upload (Mobile camera/gallery + PC file picker) */}
              <div className="rounded-xl border border-dashed border-border bg-secondary/25 p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-accent/15 text-brand-accent">
                      <Video className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-foreground">
                        Subir video o foto desde tu dispositivo
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Video (MP4/MOV/WebM, máx. 40 MB) o Foto (JPG/PNG/WebP)
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {fallbackMediaUrl && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setFallbackMediaUrl("")}
                        className="rounded-full h-8 px-2.5 text-xs"
                      >
                        Quitar
                      </Button>
                    )}
                    <label
                      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-border bg-card hover:border-brand-accent px-3 text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                        uploadingPhoto || uploadingVideo
                          ? "opacity-60 pointer-events-none"
                          : ""
                      }`}
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-brand-accent" />
                      {uploadingPhoto ? "Subiendo..." : "Foto"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/*"
                        disabled={uploadingPhoto || uploadingVideo}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) void handlePhotoFileUpload(f);
                        }}
                      />
                    </label>
                    <label
                      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-brand-accent text-brand-accent-fg px-3 text-xs font-bold uppercase tracking-wider cursor-pointer ${
                        uploadingVideo || uploadingPhoto
                          ? "opacity-60 pointer-events-none"
                          : ""
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingVideo ? `${uploadProgress}%` : "Video"}
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/*"
                        disabled={uploadingVideo || uploadingPhoto}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) void handleVideoFileUpload(f);
                        }}
                      />
                    </label>
                  </div>
                </div>
                {uploadingVideo && (
                  <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full rounded-full bg-brand-accent transition-all duration-200"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                )}
              </div>

              <div>
                <label className={FIELD_LABEL_CLASS}>O enlace de YouTube (opcional)</label>
                <input
                  type="url"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="https://youtu.be/..."
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Enlace de Instagram (Reel / Post), video o imagen (opcional)
                </label>
                <input
                  type="url"
                  value={fallbackMediaUrl}
                  onChange={(e) => setFallbackMediaUrl(e.target.value)}
                  placeholder="https://www.instagram.com/reel/... o se completa al subir archivo"
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              {youtubeUrl.trim() && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={FIELD_LABEL_CLASS}>Inicio (seg)</label>
                    <input
                      type="number"
                      min={0}
                      value={youtubeStartSec}
                      onChange={(e) => setYoutubeStartSec(e.target.value)}
                      placeholder="Opcional"
                      className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                    />
                  </div>
                  <div>
                    <label className={FIELD_LABEL_CLASS}>Fin (seg)</label>
                    <input
                      type="number"
                      min={0}
                      value={youtubeEndSec}
                      onChange={(e) => setYoutubeEndSec(e.target.value)}
                      placeholder="Opcional"
                      className={`${FIELD_INPUT_CLASS} tabular-metrics`}
                    />
                  </div>
                </div>
              )}

              <YouTubeFacade
                videoId={liveVideoId}
                title={name || "Previsualización"}
                startSec={youtubeStartSec ? Number(youtubeStartSec) : null}
                endSec={youtubeEndSec ? Number(youtubeEndSec) : null}
                fallbackMediaUrl={fallbackMediaUrl.trim() || null}
              />
            </FormSection>

            <FormSection
              title="4. Alternativas aprobadas (opcional)"
              description="Escribe el nombre o músculo para buscar y agregar ejercicios alternativos."
            >
              {/* Selected alternatives chips */}
              {alternativeIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {alternativeIds.map((altId) => {
                    const altEx = alternativePool.find((e) => e.id === altId);
                    return (
                      <span
                        key={altId}
                        className="inline-flex items-center gap-1.5 rounded-full border border-brand-accent/40 bg-brand-accent/15 px-2.5 py-1 text-xs font-semibold text-foreground"
                      >
                        <span className="truncate max-w-[200px]">
                          {altEx?.name ?? altId}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleAlternative(altId)}
                          aria-label="Quitar alternativa"
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              {/* Contextual search input */}
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={alternativeSearch}
                  onChange={(e) => setAlternativeSearch(e.target.value)}
                  placeholder="Escribe para buscar alternativas (ej. sentadilla, glúteos...)"
                  className={`${FIELD_INPUT_CLASS} pl-9 pr-8`}
                />
                {alternativeSearch && (
                  <button
                    type="button"
                    onClick={() => setAlternativeSearch("")}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {alternativeSearch.trim().length > 0 && (
                <div className="max-h-44 overflow-y-auto rounded-xl border border-border bg-secondary/25 p-2 space-y-1">
                  {filteredAlternativeCandidates.length === 0 ? (
                    <div className="px-2 py-3 text-center text-xs text-muted-foreground">
                      No encontramos ejercicios para «{alternativeSearch}».
                    </div>
                  ) : (
                    filteredAlternativeCandidates.map((cand) => {
                      const checked = alternativeIds.includes(cand.id);
                      return (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => toggleAlternative(cand.id)}
                          className={`w-full flex items-center justify-between gap-2 text-left text-xs py-1.5 px-2.5 rounded-lg transition-colors ${
                            checked
                              ? "bg-brand-accent/15 text-foreground font-semibold"
                              : "hover:bg-secondary/60 text-foreground"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate">{cand.name}</div>
                            <div className="text-[10px] text-muted-foreground truncate">
                              {muscleLabel(cand.primaryMuscle)}
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-bold shrink-0 ${
                              checked
                                ? "text-brand-accent"
                                : "text-muted-foreground"
                            }`}
                          >
                            {checked ? "Seleccionado" : "+ Agregar"}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </FormSection>

            {formError && (
              <p className="text-xs text-destructive border-l-2 border-destructive pl-3 py-1">
                {formError}
              </p>
            )}
          </form>
        </FormDrawer>

        {/* Folder Bar (when coach has created exercise folders) */}
        {folders.length > 0 && (
          <div className="shrink-0 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none sm:w-64">
              <FolderOpen className="h-3.5 w-3.5 text-brand-accent absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={selectedFolderId ?? ""}
                onChange={(e) => {
                  const val = e.target.value || null;
                  applyFilterChange(() => setSelectedFolderId(val));
                }}
                aria-label="Filtrar por carpeta de ejercicios"
                className="w-full h-9 rounded-xl border border-input bg-card pl-9 pr-7 text-xs font-semibold text-foreground cursor-pointer"
              >
                <option value="">Todas las carpetas ({folders.length})</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.exerciseIds.length})
                  </option>
                ))}
              </select>
            </div>
            {selectedFolder && (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openFolderModal(selectedFolder)}
                  className="h-9 rounded-xl text-xs gap-1 px-2.5"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar carpeta
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  aria-label="Eliminar carpeta"
                  onClick={() => void handleDeleteFolder(selectedFolder.id)}
                  className="h-9 w-9 rounded-xl text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Filter Bar (Search + collapsible Filtros on mobile so exercises show immediately; full 5-col bar on desktop) */}
        <div className="shrink-0 space-y-2 lg:space-y-0 lg:grid lg:grid-cols-5 lg:gap-2.5">
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={q}
              onChange={(e) => {
                const val = e.target.value;
                applyFilterChange(() => setQ(val));
              }}
              placeholder="Buscar ejercicio..."
              className="flex-1 min-w-0 rounded-xl border border-input bg-card px-3 py-1.5 sm:py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => setShowMobileFilters((v) => !v)}
              className={`lg:hidden inline-flex items-center gap-1.5 rounded-xl border px-3 h-10 text-xs font-semibold shrink-0 transition-colors ${
                showMobileFilters || activeFilterCount > 0
                  ? "border-brand-accent bg-brand-accent/15 text-foreground"
                  : "border-input bg-card text-muted-foreground"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filtros</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg px-1 text-[10px] font-black tabular-metrics">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          <div
            className={`${
              showMobileFilters ? "grid" : "hidden"
            } lg:contents grid-cols-2 gap-2`}
          >
            <select
              value={muscle}
              onChange={(e) => {
                const val = e.target.value as MuscleGroup | "";
                applyFilterChange(() => setMuscle(val));
              }}
              className="rounded-xl border border-input bg-card px-2.5 py-1.5 sm:py-2 text-xs min-w-0"
            >
              <option value="">Músculos</option>
              {visibleMuscles.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={equipment}
              onChange={(e) => {
                const val = e.target.value as EquipmentType | "";
                applyFilterChange(() => setEquipment(val));
              }}
              className="rounded-xl border border-input bg-card px-2.5 py-1.5 sm:py-2 text-xs min-w-0"
            >
              <option value="">Equipamiento</option>
              {visibleEquipment.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={metricType}
              onChange={(e) => {
                const val = e.target.value as ExerciseMetricType | "";
                applyFilterChange(() => setMetricType(val));
              }}
              className="rounded-xl border border-input bg-card px-2.5 py-1.5 sm:py-2 text-xs min-w-0"
            >
              <option value="">Tipo de carga</option>
              {visibleMetricTypes.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={scopeFilter}
              onChange={(e) => {
                const val = e.target.value as "all" | "global" | "personal";
                applyFilterChange(() => setScopeFilter(val));
              }}
              className="rounded-xl border border-input bg-card px-2.5 py-1.5 sm:py-2 text-xs min-w-0"
            >
              <option value="all">Origen: Todos</option>
              <option value="global">Solo Global</option>
              <option value="personal">Solo Personal</option>
            </select>
          </div>
        </div>

        {/* Scrollable Content Region (keeps header, filters & pagination fixed) */}
        <div
          ref={scrollContainerRef}
          className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1"
        >
        {/* Visual Card Grid with inline previews */}
        {loading ? (
          viewMode === "list" ? (
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <ListCardSkeleton rows={pageLimit} />
            </div>
          ) : (
            <ExerciseGridSkeleton count={pageLimit} />
          )
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-2">
            <p className="text-sm text-muted-foreground">
              No se encontraron ejercicios con los filtros seleccionados.
            </p>
          </div>
        ) : viewMode === "list" ? (
          <div className="rounded-2xl border border-border bg-card divide-y divide-border overflow-hidden">
            {items.map((ex) => {
              const canEdit =
                ex.scope === "personal"
                  ? ex.ownerCoachId === profile?.uid
                  : isMaster;
              const thumbUrl = ex.youtubeVideoId
                ? getYouTubeThumbnailUrl(ex.youtubeVideoId)
                : ex.fallbackMediaUrl;

              return (
                <div
                  key={ex.id}
                  className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-secondary/20 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-16 h-11 rounded-lg overflow-hidden bg-secondary shrink-0">
                      {thumbUrl ? (
                        extractInstagramEmbedUrl(thumbUrl) ? (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-fuchsia-600/30 via-rose-500/25 to-amber-400/25 text-foreground">
                            <Play className="h-4 w-4 fill-current" />
                          </div>
                        ) : isDirectVideoUrl(thumbUrl) ? (
                          <video
                            src={thumbUrl}
                            muted
                            playsInline
                            preload="metadata"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={thumbUrl}
                            alt={ex.name}
                            className="w-full h-full object-cover"
                          />
                        )
                      ) : (
                        <BrandMediaPlaceholder compact />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-brand-accent truncate">
                        {muscleLabel(ex.primaryMuscle)} ·{" "}
                        {metricLabel(ex.defaultMetricType)}
                      </div>
                      <div className="text-sm font-bold truncate">{ex.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {ex.equipment.map((e) => equipmentLabel(e)).join(", ")}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 shrink-0 sm:w-80">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPreviewExercise(ex)}
                      className="text-xs h-8 px-2"
                    >
                      Ver
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleClone(ex)}
                      className="text-xs h-8 px-2"
                    >
                      Clonar
                    </Button>
                    {canEdit ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditForm(ex)}
                        className="text-xs h-8 px-2"
                      >
                        Editar
                      </Button>
                    ) : (
                      <span />
                    )}
                    {canEdit ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleArchive(ex)}
                        className="text-xs h-8 px-2 text-muted-foreground hover:text-destructive"
                      >
                        Archivar
                      </Button>
                    ) : (
                      <span />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((ex) => {
              const canEdit =
                ex.scope === "personal"
                  ? ex.ownerCoachId === profile?.uid
                  : isMaster;
              const thumbUrl = ex.youtubeVideoId
                ? getYouTubeThumbnailUrl(ex.youtubeVideoId)
                : ex.fallbackMediaUrl;

              return (
                <article
                  key={ex.id}
                  className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col"
                >
                  {/* Visual Preview Area */}
                  <button
                    type="button"
                    onClick={() => setPreviewExercise(ex)}
                    className="group relative aspect-[16/8.2] w-full bg-secondary/40 overflow-hidden text-left border-b border-border"
                  >
                    {thumbUrl ? (
                      <>
                        {extractInstagramEmbedUrl(thumbUrl) ? (
                          <div className="h-full w-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-fuchsia-600/25 via-rose-500/20 to-amber-400/20">
                            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg shadow-md">
                              <Play className="h-4 w-4 fill-current ml-0.5" />
                            </span>
                            <span className="text-[10px] font-bold uppercase tracking-widest text-foreground/90">
                              Instagram Reel / Video
                            </span>
                          </div>
                        ) : isDirectVideoUrl(thumbUrl) ? (
                          <video
                            src={thumbUrl}
                            muted
                            playsInline
                            preload="metadata"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={thumbUrl}
                            alt={ex.name}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        )}
                        {(ex.youtubeVideoId || isDirectVideoUrl(thumbUrl)) &&
                          !extractInstagramEmbedUrl(thumbUrl) && (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover:bg-black/15 transition-colors">
                              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg shadow-md">
                                <Play className="h-4 w-4 fill-current ml-0.5" />
                              </span>
                            </span>
                          )}
                      </>
                    ) : (
                      <BrandMediaPlaceholder />
                    )}
                  </button>

                  {/* Card Metadata & Actions */}
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted-foreground">
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              ex.scope === "global"
                                ? "var(--brand-accent)"
                                : "var(--brand-complementary)",
                          }}
                        />
                        <span className="truncate">
                          {muscleLabel(ex.primaryMuscle)} ·{" "}
                          {metricLabel(ex.defaultMetricType)}
                        </span>
                      </div>

                      <h2 className="text-sm font-bold leading-snug line-clamp-1">
                        {ex.name}
                      </h2>

                      <p className="text-xs text-muted-foreground line-clamp-1 leading-relaxed">
                        {ex.technicalCues || ex.instructions}
                      </p>

                      <div className="text-xs text-muted-foreground/80 pt-1">
                        {ex.equipment.map((e) => equipmentLabel(e)).join(" · ")}
                      </div>
                    </div>

                    <div
                      className="grid gap-1.5 pt-3 border-t border-border text-xs"
                      style={{
                        gridTemplateColumns: `repeat(${
                          1 + (ex.scope === "global" ? 1 : 0) + (canEdit ? 2 : 0)
                        }, minmax(0, 1fr))`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewExercise(ex)}
                        className="inline-flex h-8 w-full items-center justify-center rounded-lg border border-border bg-secondary/40 px-2 font-semibold text-foreground hover:border-brand-accent hover:text-brand-accent transition-colors whitespace-nowrap"
                      >
                        Ver
                      </button>

                      {ex.scope === "global" && (
                        <button
                          type="button"
                          onClick={() => handleClone(ex)}
                          className="inline-flex h-8 w-full items-center justify-center rounded-lg border border-border px-2 font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors whitespace-nowrap"
                        >
                          Clonar
                        </button>
                      )}
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(ex)}
                            className="inline-flex h-8 w-full items-center justify-center rounded-lg border border-border px-2 font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors whitespace-nowrap"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleArchive(ex)}
                            className="inline-flex h-8 w-full items-center justify-center rounded-lg border border-border px-2 font-medium text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-colors whitespace-nowrap"
                          >
                            Archivar
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="shrink-0 flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-border text-xs text-muted-foreground">
            <span className="tabular-metrics">
              Mostrando página {page} de {totalPages} · {total} ejercicios en
              total
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => goToPage(Math.max(1, page - 1))}
              >
                Anterior
              </Button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .slice(Math.max(0, page - 3), Math.min(totalPages, page + 2))
                .map((pNum) => (
                  <Button
                    key={pNum}
                    variant={pNum === page ? "default" : "outline"}
                    size="sm"
                    disabled={loading}
                    onClick={() => goToPage(pNum)}
                    className="w-8 px-0 tabular-metrics"
                  >
                    {pNum}
                  </Button>
                ))}
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages || loading}
                onClick={() => goToPage(Math.min(totalPages, page + 1))}
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}

        {/* Exercise Folder Create/Edit Modal */}
        {folderModalOpen && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
            onClick={() => setFolderModalOpen(false)}
          >
            <form
              onSubmit={handleSaveFolder}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-border bg-card p-5 space-y-4 shadow-2xl max-h-[85dvh] flex flex-col"
            >
              <div className="flex items-center justify-between gap-2 shrink-0">
                <h2 className="font-display text-xl font-extrabold uppercase tracking-tight">
                  {editingFolder ? "EDITAR CARPETA" : "NUEVA CARPETA"}
                </h2>
                <button
                  type="button"
                  onClick={() => setFolderModalOpen(false)}
                  aria-label="Cerrar"
                  className="p-1 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5 shrink-0">
                <label className={FIELD_LABEL_CLASS}>
                  Nombre de la carpeta *
                </label>
                <input
                  required
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  placeholder="Ej. Tren inferior, Preventivos fútbol, Core..."
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div className="space-y-2 min-h-0 flex-1 flex flex-col">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold uppercase tracking-wider text-muted-foreground">
                    Ejercicios en esta carpeta ({folderExerciseIds.length})
                  </span>
                </div>
                <div className="relative shrink-0">
                  <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={folderSearch}
                    onChange={(e) => setFolderSearch(e.target.value)}
                    placeholder="Buscar ejercicios para agregar..."
                    className={`${FIELD_INPUT_CLASS} pl-9`}
                  />
                </div>
                <div className="flex-1 min-h-[140px] max-h-60 overflow-y-auto rounded-xl border border-border bg-secondary/20 p-2 space-y-1">
                  {(() => {
                    const poolMap = new Map<string, ExerciseDoc>();
                    for (const ex of allExercisesCatalog) poolMap.set(ex.id, ex);
                    for (const ex of items) poolMap.set(ex.id, ex);
                    const term = folderSearch.trim().toLowerCase();
                    const list = Array.from(poolMap.values()).filter((ex) => {
                      if (!term) return true;
                      return `${ex.name} ${muscleLabel(ex.primaryMuscle)}`
                        .toLowerCase()
                        .includes(term);
                    });
                    if (list.length === 0) {
                      return (
                        <div className="py-4 text-center text-xs text-muted-foreground">
                          Sin coincidencias.
                        </div>
                      );
                    }
                    return list.slice(0, 60).map((ex) => {
                      const checked = folderExerciseIds.includes(ex.id);
                      return (
                        <label
                          key={ex.id}
                          className={`flex items-center gap-2.5 text-xs py-1.5 px-2 rounded-lg cursor-pointer transition-colors ${
                            checked
                              ? "bg-brand-accent/15 text-foreground font-semibold"
                              : "hover:bg-secondary/50"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setFolderExerciseIds((prev) =>
                                prev.includes(ex.id)
                                  ? prev.filter((id) => id !== ex.id)
                                  : [...prev, ex.id]
                              )
                            }
                          />
                          <span className="truncate flex-1">{ex.name}</span>
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            {muscleLabel(ex.primaryMuscle)}
                          </span>
                        </label>
                      );
                    });
                  })()}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setFolderModalOpen(false)}
                  className="rounded-full h-9 px-4 text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingFolder || !folderName.trim()}
                  className="rounded-full h-9 px-5 text-xs font-bold uppercase tracking-wider"
                >
                  {savingFolder ? "Guardando..." : "Guardar carpeta"}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* Detail / Video Modal */}
        {previewExercise && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 px-4 sm:px-6 backdrop-blur-sm"
            style={{
              paddingTop: "calc(env(safe-area-inset-top) + 1rem)",
              paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)",
            }}
            onClick={() => setPreviewExercise(null)}
          >
            <div
              className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 sm:p-6 pb-8 space-y-4 max-h-full overflow-y-auto shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs uppercase tracking-widest text-muted-foreground">
                    {muscleLabel(previewExercise.primaryMuscle)} ·{" "}
                    {categoryLabel(previewExercise.category)}
                  </div>
                  <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight mt-0.5">
                    {previewExercise.name}
                  </h2>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewExercise(null)}
                >
                  Cerrar
                </Button>
              </div>

              <YouTubeFacade
                videoId={previewExercise.youtubeVideoId}
                title={previewExercise.name}
                startSec={previewExercise.youtubeStartSec}
                endSec={previewExercise.youtubeEndSec}
                fallbackMediaUrl={previewExercise.fallbackMediaUrl}
              />

              {previewExercise.instructions && (
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Ejecución paso a paso
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {previewExercise.instructions}
                  </p>
                </div>
              )}

              {previewExercise.technicalCues && (
                <div className="border-l-2 border-brand-accent pl-3 py-1 text-xs">
                  <strong>Clave técnica:</strong> {previewExercise.technicalCues}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
