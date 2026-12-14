import crypto from "node:crypto";
import type {
  EquipmentType,
  ExerciseCategory,
  ExerciseDifficulty,
  ExerciseDoc,
  ExerciseMetricType,
  MuscleGroup,
} from "@/types/exercise";

interface ApiNinjasExerciseRaw {
  name: string;
  type: string;
  muscle: string;
  equipment?: string;
  equipments?: string[];
  difficulty: string;
  instructions: string;
}

const EXCLUDED_EQUIPMENT_KEYWORDS = ["machine", "cable", "smith"];

const MUSCLE_EN_TO_ES: Record<string, MuscleGroup> = {
  quadriceps: "cuadriceps",
  hamstrings: "isquiotibiales",
  glutes: "gluteos",
  calves: "gemelos",
  adductors: "aductores",
  abductors: "gluteos",
  abdominals: "core",
  lower_back: "espalda",
  middle_back: "espalda",
  lats: "espalda",
  traps: "espalda",
  chest: "pecho",
  shoulders: "hombros",
  biceps: "biceps",
  triceps: "triceps",
  forearms: "biceps",
  neck: "movilidad_toracica",
};

const MUSCLE_ES_TO_API_NINJAS: Partial<Record<MuscleGroup, string>> = {
  cuadriceps: "quadriceps",
  isquiotibiales: "hamstrings",
  gluteos: "glutes",
  gemelos: "calves",
  aductores: "adductors",
  core: "abdominals",
  espalda: "middle_back",
  pecho: "chest",
  hombros: "shoulders",
  biceps: "biceps",
  triceps: "triceps",
};

const EQUIPMENT_EN_TO_ES: Record<string, EquipmentType> = {
  body_only: "peso_corporal",
  dumbbell: "mancuernas",
  barbell: "barra",
  kettlebells: "kettlebell",
  bands: "bandas",
  medicine_ball: "balon_medicinal",
  e_z_curl_bar: "barra",
  "e-z_curl_bar": "barra",
  foam_roll: "otro",
  exercise_ball: "balon_medicinal",
  other: "otro",
};

const DIFFICULTY_EN_TO_ES: Record<string, ExerciseDifficulty> = {
  beginner: "principiante",
  intermediate: "intermedio",
  expert: "avanzado",
};

const TERM_TRANSLATIONS: Array<[RegExp, string]> = [
  [/\bbarbell\b/gi, "con barra"],
  [/\bdumbbell\b/gi, "con mancuernas"],
  [/\bkettlebell\b/gi, "con kettlebell"],
  [/\bbodyweight\b/gi, "con peso corporal"],
  [/\bincline\b/gi, "inclinado"],
  [/\bdecline\b/gi, "declinado"],
  [/\bsquat\b/gi, "sentadilla"],
  [/\blunge\b/gi, "zancada"],
  [/\bdeadlift\b/gi, "peso muerto"],
  [/\bpress\b/gi, "press"],
  [/\bpush-?up\b/gi, "flexión"],
  [/\bpull-?up\b/gi, "dominada"],
  [/\brow\b/gi, "remo"],
  [/\bcurl\b/gi, "curl"],
  [/\bplank\b/gi, "plancha"],
  [/\bstretch\b/gi, "estiramiento"],
  [/\bjump\b/gi, "salto"],
  [/\bsingle-?leg\b/gi, "unilateral"],
  [/\bhammer\b/gi, "martillo"],
  [/\bglute bridge\b/gi, "puente de glúteo"],
];

function translateTitleToSpanish(englishName: string): string {
  let translated = englishName.trim();
  for (const [pattern, replacement] of TERM_TRANSLATIONS) {
    translated = translated.replace(pattern, replacement);
  }
  return translated.charAt(0).toUpperCase() + translated.slice(1);
}

function isMachineExercise(raw: ApiNinjasExerciseRaw): boolean {
  const eqList = [
    ...(raw.equipments ?? []),
    ...(raw.equipment ? [raw.equipment] : []),
  ]
    .join(" ")
    .toLowerCase();

  const nameLower = raw.name.toLowerCase();
  return EXCLUDED_EQUIPMENT_KEYWORDS.some(
    (kw) => eqList.includes(kw) || nameLower.includes(kw)
  );
}

function mapCategory(rawType: string): ExerciseCategory {
  switch (rawType.toLowerCase()) {
    case "stretching":
      return "movilidad";
    case "plyometrics":
      return "funcional";
    case "cardio":
      return "cardio";
    default:
      return "fuerza";
  }
}

function mapDefaultMetric(
  rawType: string,
  equipment: EquipmentType[]
): ExerciseMetricType {
  const t = rawType.toLowerCase();
  if (t === "stretching" || t === "cardio") return "time";
  if (equipment.length === 1 && equipment[0] === "peso_corporal") {
    return "reps_only";
  }
  return "weight_reps";
}

export function buildExternalSourceId(rawName: string): string {
  const normalized = rawName.trim().toLowerCase();
  return `api_ninjas_${crypto.createHash("sha1").update(normalized).digest("hex").slice(0, 12)}`;
}

/**
 * Fetches exercises from API Ninjas (server-only), filters out gym machines,
 * translates metadata to Spanish, and maps them into our `ExerciseDoc` format.
 */
export async function fetchFromApiNinjas(params: {
  name?: string;
  muscle?: MuscleGroup;
  type?: string;
}): Promise<Omit<ExerciseDoc, "id">[]> {
  const apiKey = process.env.API_NINJAS_KEY;
  if (!apiKey) {
    return [];
  }

  const qs = new URLSearchParams();
  if (params.name?.trim()) qs.set("name", params.name.trim());
  if (params.muscle && MUSCLE_ES_TO_API_NINJAS[params.muscle]) {
    qs.set("muscle", MUSCLE_ES_TO_API_NINJAS[params.muscle]!);
  }
  if (params.type) qs.set("type", params.type);

  const url = `https://api.api-ninjas.com/v1/exercises?${qs.toString()}`;
  const res = await fetch(url, {
    headers: { "X-Api-Key": apiKey },
    cache: "no-store",
  });

  if (!res.ok) {
    console.warn("[API Ninjas] Non-OK response:", res.status);
    return [];
  }

  const rawList = (await res.json()) as ApiNinjasExerciseRaw[];
  if (!Array.isArray(rawList)) return [];

  const nowIso = new Date().toISOString();

  return rawList
    .filter((item) => !isMachineExercise(item))
    .map((item) => {
      const rawEq = [
        ...(item.equipments ?? []),
        ...(item.equipment ? [item.equipment] : []),
      ];
      const mappedEq: EquipmentType[] = Array.from(
        new Set(
          rawEq
            .map((e) => EQUIPMENT_EN_TO_ES[e.toLowerCase()] ?? "otro")
            .filter(Boolean)
        )
      );
      const equipment: EquipmentType[] =
        mappedEq.length > 0 ? mappedEq : ["peso_corporal"];

      const spanishName = translateTitleToSpanish(item.name);
      const primaryMuscle: MuscleGroup =
        MUSCLE_EN_TO_ES[item.muscle?.toLowerCase()] ?? "cuerpo_completo";

      return {
        scope: "global",
        ownerCoachId: null,
        clonedFromId: null,
        archived: false,
        name: spanishName,
        aliases:
          spanishName.toLowerCase() !== item.name.toLowerCase()
            ? [item.name]
            : [],
        primaryMuscle,
        secondaryMuscles: [],
        equipment,
        movementPattern:
          item.type === "stretching"
            ? "movilidad"
            : item.type === "plyometrics"
            ? "pliometria"
            : null,
        category: mapCategory(item.type || "strength"),
        defaultMetricType: mapDefaultMetric(item.type || "strength", equipment),
        difficulty:
          DIFFICULTY_EN_TO_ES[item.difficulty?.toLowerCase()] ?? "intermedio",
        unilateral: /single|unilateral|one-arm|one-leg|bulgarian/i.test(
          item.name
        ),
        instructions: item.instructions || "",
        technicalCues: null,
        youtubeUrl: null,
        youtubeVideoId: null,
        youtubeStartSec: null,
        youtubeEndSec: null,
        fallbackMediaUrl: null,
        alternativeExerciseIds: [],
        source: "api_ninjas",
        externalSourceId: buildExternalSourceId(item.name),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    });
}
