export type RomUnit = "cm" | "grados" | "fms_0_3" | "si_no";
export type BenchmarkCategory =
  | "fuerza"
  | "potencia"
  | "velocidad"
  | "resistencia"
  | "otro";
export type BenchmarkUnit =
  | "kg"
  | "reps"
  | "cm"
  | "seg"
  | "m"
  | "nivel"
  | "libre";

export interface AnthropometryData {
  weightKg?: number | null;
  heightCm?: number | null;
  bodyFatPct?: number | null;
  muscleMassPct?: number | null;
  waistCm?: number | null;
  hipCm?: number | null;
  thighCm?: number | null;
  calfCm?: number | null;
  chestCm?: number | null;
  armCm?: number | null;
}

export interface RomTestEntry {
  id: string;
  name: string;
  unit: RomUnit;
  bilateral: boolean;
  leftValue?: string;
  rightValue?: string;
  singleValue?: string;
  painFlag?: boolean;
  notes?: string;
}

export interface BenchmarkEntry {
  id: string;
  exerciseId?: string | null;
  name: string;
  category: BenchmarkCategory;
  value: string;
  unit: BenchmarkUnit;
  notes?: string;
}

export interface ClientAssessmentDoc {
  id: string;
  clientId: string;
  coachId: string;
  date: string; // YYYY-MM-DD
  label: string; // e.g., "Evaluación Inicial", "Control Mes 2"
  anthropometry: AnthropometryData;
  mobilityRom: RomTestEntry[];
  benchmarks: BenchmarkEntry[];
  redFlags?: string;
  priorities?: string;
  generalNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export const ROM_UNIT_LABELS: Record<RomUnit, string> = {
  cm: "cm",
  grados: "grados (°)",
  fms_0_3: "FMS (0–3)",
  si_no: "Óptimo / Limitado",
};

export const BENCHMARK_CATEGORY_LABELS: Record<BenchmarkCategory, string> = {
  fuerza: "Fuerza",
  potencia: "Potencia",
  velocidad: "Velocidad / Agilidad",
  resistencia: "Resistencia",
  otro: "Otro",
};

export const BENCHMARK_UNIT_LABELS: Record<BenchmarkUnit, string> = {
  kg: "kg",
  reps: "reps",
  cm: "cm",
  seg: "seg",
  m: "m",
  nivel: "nivel",
  libre: "",
};

export const ATHLETIC_ROM_PRESETS: Array<{
  name: string;
  unit: RomUnit;
  bilateral: boolean;
  hint: string;
}> = [
  {
    name: "Dorsiflexión de tobillo (rodilla a pared)",
    unit: "cm",
    bilateral: true,
    hint: "Ref. fútbol: ≥ 10–12 cm",
  },
  {
    name: "Rotación interna de cadera",
    unit: "grados",
    bilateral: true,
    hint: "Ref.: ≥ 30–35° simétrico",
  },
  {
    name: "Rotación externa de cadera",
    unit: "grados",
    bilateral: true,
    hint: "Ref.: ≥ 40–45°",
  },
  {
    name: "Elevación activa pierna recta (ASLR / Isquios)",
    unit: "fms_0_3",
    bilateral: true,
    hint: "FMS 0 (dolor) a 3 (óptimo)",
  },
  {
    name: "Sentadilla profunda (FMS Deep Squat)",
    unit: "fms_0_3",
    bilateral: false,
    hint: "FMS 0 (dolor) a 3 (óptimo)",
  },
  {
    name: "Movilidad torácica (rotación sentado)",
    unit: "grados",
    bilateral: true,
    hint: "Ref.: ≥ 45° por lado",
  },
  {
    name: "Movilidad de hombro (FMS)",
    unit: "fms_0_3",
    bilateral: true,
    hint: "FMS 0–3 por lado",
  },
  {
    name: "Test de Thomas (flexores de cadera)",
    unit: "si_no",
    bilateral: true,
    hint: "Óptimo vs. Acortado",
  },
];

export const ATHLETIC_BENCHMARK_PRESETS: Array<{
  name: string;
  category: BenchmarkCategory;
  unit: BenchmarkUnit;
}> = [
  { name: "Salto vertical (CMJ)", category: "potencia", unit: "cm" },
  { name: "Salto horizontal a pies juntos", category: "potencia", unit: "cm" },
  { name: "Sprint 10 metros", category: "velocidad", unit: "seg" },
  { name: "Test 5-10-5 (Pro Agility)", category: "velocidad", unit: "seg" },
  { name: "Sentadilla trasera 5RM", category: "fuerza", unit: "kg" },
  { name: "Peso muerto rumano 5RM", category: "fuerza", unit: "kg" },
  { name: "Plancha frontal máx.", category: "fuerza", unit: "seg" },
  { name: "Yo-Yo Intermittent Recovery", category: "resistencia", unit: "nivel" },
];
