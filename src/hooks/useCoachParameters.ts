"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { useAuth } from "@/components/auth/AuthProvider";
import { getFirebaseDb } from "@/lib/firebase/client";
import { BENCHMARK_CATEGORY_LABELS } from "@/types/assessment";
import {
  buildDefaultCoachParameters,
  getParamLabel,
  getVisibleParams,
  mergeWithDefaultCoachParameters,
  type CoachParametersDoc,
} from "@/types/coachParameters";
import {
  CATEGORY_LABELS,
  EQUIPMENT_LABELS,
  METRIC_LABELS,
  MUSCLE_LABELS,
} from "@/types/exercise";
import { BLOCK_FORMAT_LABELS } from "@/types/routine";

export function useCoachParameters(explicitCoachId?: string | null) {
  const { profile } = useAuth();
  const targetCoachId =
    explicitCoachId ??
    (profile?.role === "client" ? profile.coachId : profile?.uid) ??
    "";

  const [params, setParams] = useState<CoachParametersDoc>(() =>
    buildDefaultCoachParameters(targetCoachId)
  );
  const [loading, setLoading] = useState<boolean>(Boolean(targetCoachId));
  const [reloadTick, setReloadTick] = useState(0);

  const reload = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!targetCoachId) {
        if (!cancelled) {
          setParams(buildDefaultCoachParameters(""));
          setLoading(false);
        }
        return;
      }
      try {
        const snap = await getDoc(
          doc(getFirebaseDb(), "coachParameters", targetCoachId)
        );
        if (!cancelled) {
          if (snap.exists()) {
            setParams(
              mergeWithDefaultCoachParameters(
                snap.data() as Partial<CoachParametersDoc>,
                targetCoachId
              )
            );
          } else {
            setParams(buildDefaultCoachParameters(targetCoachId));
          }
        }
      } catch {
        // Fallback to defaults if rules not yet deployed or offline
        if (!cancelled) {
          setParams(buildDefaultCoachParameters(targetCoachId));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [targetCoachId, reloadTick]);

  const visibleMuscles = useMemo(
    () => getVisibleParams(params.muscles),
    [params.muscles]
  );
  const visibleEquipment = useMemo(
    () => getVisibleParams(params.equipment),
    [params.equipment]
  );
  const visibleCategories = useMemo(
    () => getVisibleParams(params.categories),
    [params.categories]
  );
  const visibleRunningContinuous = useMemo(
    () => getVisibleParams(params.runningKindsContinuous),
    [params.runningKindsContinuous]
  );
  const visibleRunningBlocks = useMemo(
    () => getVisibleParams(params.runningKindsBlocks),
    [params.runningKindsBlocks]
  );
  const visibleBenchmarkCategories = useMemo(
    () => getVisibleParams(params.benchmarkCategories),
    [params.benchmarkCategories]
  );
  const visibleBlockFormats = useMemo(
    () => getVisibleParams(params.blockFormats),
    [params.blockFormats]
  );
  const visibleMetricTypes = useMemo(
    () => getVisibleParams(params.metricTypes),
    [params.metricTypes]
  );

  const muscleLabel = useCallback(
    (key: string) => getParamLabel(params.muscles, key, MUSCLE_LABELS),
    [params.muscles]
  );
  const equipmentLabel = useCallback(
    (key: string) => getParamLabel(params.equipment, key, EQUIPMENT_LABELS),
    [params.equipment]
  );
  const categoryLabel = useCallback(
    (key: string) => getParamLabel(params.categories, key, CATEGORY_LABELS),
    [params.categories]
  );
  const blockFormatLabel = useCallback(
    (key: string) =>
      getParamLabel(params.blockFormats, key, BLOCK_FORMAT_LABELS),
    [params.blockFormats]
  );
  const metricLabel = useCallback(
    (key: string) => getParamLabel(params.metricTypes, key, METRIC_LABELS),
    [params.metricTypes]
  );
  const benchmarkCategoryLabel = useCallback(
    (key: string) =>
      getParamLabel(
        params.benchmarkCategories,
        key,
        BENCHMARK_CATEGORY_LABELS
      ),
    [params.benchmarkCategories]
  );

  return {
    params,
    loading,
    reload,
    coachId: targetCoachId,
    visibleMuscles,
    visibleEquipment,
    visibleCategories,
    visibleRunningContinuous,
    visibleRunningBlocks,
    visibleBenchmarkCategories,
    visibleBlockFormats,
    visibleMetricTypes,
    muscleLabel,
    equipmentLabel,
    categoryLabel,
    blockFormatLabel,
    metricLabel,
    benchmarkCategoryLabel,
  };
}
