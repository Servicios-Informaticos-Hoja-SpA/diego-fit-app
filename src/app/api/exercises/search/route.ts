import { NextResponse } from "next/server";
import {
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { fetchFromApiNinjas } from "@/lib/exercises/api-ninjas";
import { getAdminDb } from "@/lib/firebase/admin";
import type {
  EquipmentType,
  ExerciseDoc,
  ExerciseMetricType,
  MuscleGroup,
} from "@/types/exercise";

export async function GET(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") ?? "").trim().toLowerCase();
    const muscle = (searchParams.get("muscle") ?? "") as MuscleGroup | "";
    const equipment = (searchParams.get("equipment") ?? "") as EquipmentType | "";
    const metricType = (searchParams.get("metricType") ?? "") as
      | ExerciseMetricType
      | "";
    const scopeFilter = searchParams.get("scope") ?? "all"; // all | global | personal
    const includeExternal = searchParams.get("includeExternal") === "true";
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const limit = Math.min(
      200,
      Math.max(1, parseInt(searchParams.get("limit") ?? "12", 10) || 12)
    );

    const db = getAdminDb();

    // 1) Query Firestore first using single-field indexes (no composite index required):
    //    global exercises + coach's own personal exercises, filtering `archived` in memory.
    const queries: Promise<FirebaseFirestore.QuerySnapshot>[] = [];
    if (scopeFilter === "all" || scopeFilter === "global") {
      queries.push(
        db.collection("exercises").where("scope", "==", "global").get()
      );
    }
    if (scopeFilter === "all" || scopeFilter === "personal") {
      queries.push(
        db.collection("exercises").where("ownerCoachId", "==", auth.uid).get()
      );
    }

    const snapshots = await Promise.all(queries);
    const byId = new Map<string, ExerciseDoc>();
    for (const snap of snapshots) {
      for (const docSnap of snap.docs) {
        const docData = docSnap.data() as Omit<ExerciseDoc, "id">;
        if (docData.archived) continue;
        if (scopeFilter === "personal" && docData.scope !== "personal") continue;
        byId.set(docSnap.id, {
          ...docData,
          id: docSnap.id,
        });
      }
    }

    const applyFilters = (list: ExerciseDoc[]) =>
      list.filter((ex) => {
        if (muscle && ex.primaryMuscle !== muscle) return false;
        if (equipment && !ex.equipment.includes(equipment)) return false;
        if (metricType && ex.defaultMetricType !== metricType) return false;
        if (q) {
          const hay = [ex.name, ...(ex.aliases ?? []), ex.instructions]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    let results = applyFilters(Array.from(byId.values()));
    let newlyImportedCount = 0;

    // 2) Cache-through to API Ninjas when explicitly requested or when no local
    // matches exist for a specific query/muscle search
    const shouldQueryExternal =
      Boolean(process.env.API_NINJAS_KEY) &&
      (includeExternal ||
        (results.length === 0 && (q.length >= 2 || Boolean(muscle))));

    if (shouldQueryExternal) {
      const externalCandidates = await fetchFromApiNinjas({
        name: q || undefined,
        muscle: muscle || undefined,
      });

      if (externalCandidates.length > 0) {
        const existingExternalIds = new Set(
          Array.from(byId.values())
            .map((e) => e.externalSourceId)
            .filter(Boolean)
        );

        const batch = db.batch();

        for (const candidate of externalCandidates) {
          if (
            candidate.externalSourceId &&
            existingExternalIds.has(candidate.externalSourceId)
          ) {
            continue;
          }

          const docId =
            candidate.externalSourceId || db.collection("exercises").doc().id;
          const docRef = db.collection("exercises").doc(docId);
          const existingSnap = await docRef.get();
          if (existingSnap.exists) {
            continue;
          }

          const fullDoc: ExerciseDoc = { ...candidate, id: docId };
          batch.set(docRef, fullDoc);
          byId.set(docId, fullDoc);
          newlyImportedCount += 1;
        }

        if (newlyImportedCount > 0) {
          await batch.commit();
          results = applyFilters(Array.from(byId.values()));
        }
      }
    }

    // Prioritize exercises with visual media (YouTube or fallback image) first, then alphabetical
    results.sort((a, b) => {
      const aHasMedia = Boolean(a.youtubeVideoId || a.fallbackMediaUrl) ? 1 : 0;
      const bHasMedia = Boolean(b.youtubeVideoId || b.fallbackMediaUrl) ? 1 : 0;
      if (aHasMedia !== bHasMedia) return bHasMedia - aHasMedia;
      return a.name.localeCompare(b.name, "es");
    });

    const total = results.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    const paginatedItems = results.slice(start, start + limit);

    return NextResponse.json({
      items: paginatedItems,
      total,
      page: safePage,
      limit,
      totalPages,
      newlyImportedCount,
      externalApiConfigured: Boolean(process.env.API_NINJAS_KEY),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
