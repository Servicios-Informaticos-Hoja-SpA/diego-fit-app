import {
  ATHLETIC_BENCHMARK_PRESETS,
  ATHLETIC_ROM_PRESETS,
  BENCHMARK_CATEGORY_LABELS,
  type BenchmarkCategory,
  type BenchmarkUnit,
  type RomUnit,
} from "@/types/assessment";
import {
  CATEGORY_LABELS,
  EQUIPMENT_LABELS,
  METRIC_LABELS,
  MUSCLE_LABELS,
  type ExerciseCategory,
  type ExerciseMetricType,
  type EquipmentType,
  type MuscleGroup,
} from "@/types/exercise";
import {
  BLOCK_FORMAT_LABELS,
  type BlockFormat,
} from "@/types/routine";

export interface CatalogParamItem {
  key: string;
  label: string;
  hidden?: boolean;
  isDefault?: boolean;
}

export interface MappedParamItem<TBase extends string = string>
  extends CatalogParamItem {
  baseType: TBase;
}

export interface RomPresetItem {
  id: string;
  name: string;
  unit: RomUnit;
  bilateral: boolean;
  hint?: string;
  hidden?: boolean;
}

export interface BenchmarkPresetItem {
  id: string;
  name: string;
  category: string;
  unit: BenchmarkUnit;
  hidden?: boolean;
}

export interface CoachParametersDoc {
  coachId: string;
  muscles: CatalogParamItem[];
  equipment: CatalogParamItem[];
  categories: CatalogParamItem[];
  runningKindsContinuous: CatalogParamItem[];
  runningKindsBlocks: CatalogParamItem[];
  benchmarkCategories: CatalogParamItem[];
  blockFormats: MappedParamItem<BlockFormat>[];
  metricTypes: MappedParamItem<ExerciseMetricType>[];
  romPresets: RomPresetItem[];
  benchmarkPresets: BenchmarkPresetItem[];
  updatedAt: string;
}

export const DEFAULT_RUNNING_KINDS_CONTINUOUS: CatalogParamItem[] = [
  { key: "Fondo / Rodaje", label: "Fondo / Rodaje", isDefault: true },
  { key: "Tempo / Umbral", label: "Tempo / Umbral", isDefault: true },
  { key: "Regenerativo", label: "Regenerativo", isDefault: true },
  { key: "Trail / Desnivel", label: "Trail / Desnivel", isDefault: true },
];

export const DEFAULT_RUNNING_KINDS_BLOCKS: CatalogParamItem[] = [
  { key: "Intervalos / Pasadas", label: "Intervalos / Pasadas", isDefault: true },
  { key: "Tempo / Progresivo", label: "Tempo / Progresivo", isDefault: true },
  { key: "Fondo / Rodaje", label: "Fondo / Rodaje", isDefault: true },
  { key: "Trail / Desnivel", label: "Trail / Desnivel", isDefault: true },
];

export function buildDefaultCoachParameters(
  coachId = ""
): CoachParametersDoc {
  return {
    coachId,
    muscles: (Object.keys(MUSCLE_LABELS) as MuscleGroup[]).map((key) => ({
      key,
      label: MUSCLE_LABELS[key],
      isDefault: true,
    })),
    equipment: (Object.keys(EQUIPMENT_LABELS) as EquipmentType[]).map(
      (key) => ({
        key,
        label: EQUIPMENT_LABELS[key],
        isDefault: true,
      })
    ),
    categories: (Object.keys(CATEGORY_LABELS) as ExerciseCategory[]).map(
      (key) => ({
        key,
        label: CATEGORY_LABELS[key],
        isDefault: true,
      })
    ),
    runningKindsContinuous: DEFAULT_RUNNING_KINDS_CONTINUOUS.map((x) => ({
      ...x,
    })),
    runningKindsBlocks: DEFAULT_RUNNING_KINDS_BLOCKS.map((x) => ({ ...x })),
    benchmarkCategories: (
      Object.keys(BENCHMARK_CATEGORY_LABELS) as BenchmarkCategory[]
    ).map((key) => ({
      key,
      label: BENCHMARK_CATEGORY_LABELS[key],
      isDefault: true,
    })),
    blockFormats: (Object.keys(BLOCK_FORMAT_LABELS) as BlockFormat[]).map(
      (key) => ({
        key,
        label: BLOCK_FORMAT_LABELS[key],
        baseType: key,
        isDefault: true,
      })
    ),
    metricTypes: (Object.keys(METRIC_LABELS) as ExerciseMetricType[]).map(
      (key) => ({
        key,
        label: METRIC_LABELS[key],
        baseType: key,
        isDefault: true,
      })
    ),
    romPresets: ATHLETIC_ROM_PRESETS.map((p, idx) => ({
      id: `rom_def_${idx + 1}`,
      name: p.name,
      unit: p.unit,
      bilateral: p.bilateral,
      hint: p.hint,
    })),
    benchmarkPresets: ATHLETIC_BENCHMARK_PRESETS.map((p, idx) => ({
      id: `bm_def_${idx + 1}`,
      name: p.name,
      category: p.category,
      unit: p.unit,
    })),
    updatedAt: "",
  };
}

export function mergeWithDefaultCoachParameters(
  raw: Partial<CoachParametersDoc> | null | undefined,
  coachId: string
): CoachParametersDoc {
  const defaults = buildDefaultCoachParameters(coachId);
  if (!raw) return defaults;
  return {
    coachId,
    muscles:
      Array.isArray(raw.muscles) && raw.muscles.length > 0
        ? raw.muscles
        : defaults.muscles,
    equipment:
      Array.isArray(raw.equipment) && raw.equipment.length > 0
        ? raw.equipment
        : defaults.equipment,
    categories:
      Array.isArray(raw.categories) && raw.categories.length > 0
        ? raw.categories
        : defaults.categories,
    runningKindsContinuous:
      Array.isArray(raw.runningKindsContinuous) &&
      raw.runningKindsContinuous.length > 0
        ? raw.runningKindsContinuous
        : defaults.runningKindsContinuous,
    runningKindsBlocks:
      Array.isArray(raw.runningKindsBlocks) && raw.runningKindsBlocks.length > 0
        ? raw.runningKindsBlocks
        : defaults.runningKindsBlocks,
    benchmarkCategories:
      Array.isArray(raw.benchmarkCategories) &&
      raw.benchmarkCategories.length > 0
        ? raw.benchmarkCategories
        : defaults.benchmarkCategories,
    blockFormats:
      Array.isArray(raw.blockFormats) && raw.blockFormats.length > 0
        ? raw.blockFormats
        : defaults.blockFormats,
    metricTypes:
      Array.isArray(raw.metricTypes) && raw.metricTypes.length > 0
        ? raw.metricTypes
        : defaults.metricTypes,
    romPresets: Array.isArray(raw.romPresets)
      ? raw.romPresets
      : defaults.romPresets,
    benchmarkPresets: Array.isArray(raw.benchmarkPresets)
      ? raw.benchmarkPresets
      : defaults.benchmarkPresets,
    updatedAt: raw.updatedAt ?? "",
  };
}

export function slugifyParamKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

export function getParamLabel(
  items: CatalogParamItem[],
  key: string | null | undefined,
  fallbackMap?: Record<string, string>
): string {
  if (!key) return "";
  const match = items.find((i) => i.key === key);
  if (match) return match.label;
  if (fallbackMap && fallbackMap[key]) return fallbackMap[key];
  return key.replace(/_/g, " ");
}

export function getVisibleParams<T extends CatalogParamItem>(items: T[]): T[] {
  return items.filter((i) => !i.hidden);
}

export function resolveBaseBlockFormat(
  items: MappedParamItem<BlockFormat>[],
  key: string
): BlockFormat {
  const match = items.find((i) => i.key === key);
  if (match) return match.baseType;
  if (key in BLOCK_FORMAT_LABELS) return key as BlockFormat;
  return "standard";
}

export function resolveBaseMetricType(
  items: MappedParamItem<ExerciseMetricType>[],
  key: string
): ExerciseMetricType {
  const match = items.find((i) => i.key === key);
  if (match) return match.baseType;
  if (key in METRIC_LABELS) return key as ExerciseMetricType;
  return "weight_reps";
}
