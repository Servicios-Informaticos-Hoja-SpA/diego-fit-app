export type ExerciseScope = "global" | "personal";

export type MuscleGroup =
  | "cuadriceps"
  | "isquiotibiales"
  | "gluteos"
  | "gemelos"
  | "aductores"
  | "core"
  | "espalda"
  | "pecho"
  | "hombros"
  | "biceps"
  | "triceps"
  | "cuerpo_completo"
  | "movilidad_cadera"
  | "movilidad_tobillo"
  | "movilidad_toracica";

export type EquipmentType =
  | "peso_corporal"
  | "mancuernas"
  | "barra"
  | "kettlebell"
  | "bandas"
  | "balon_medicinal"
  | "balon_futbol"
  | "conos"
  | "vallas"
  | "cajon_pliometrico"
  | "trx"
  | "otro";

export type MovementPattern =
  | "empuje"
  | "traccion"
  | "bisagra"
  | "rodilla"
  | "core"
  | "locomocion"
  | "agilidad"
  | "movilidad"
  | "pliometria";

export type ExerciseCategory =
  | "fuerza"
  | "movilidad"
  | "funcional"
  | "futbol"
  | "cardio"
  | "tactica";

export type ExerciseMetricType =
  | "weight_reps"
  | "reps_only"
  | "time"
  | "weight_time"
  | "distance_time";

export type ExerciseDifficulty = "principiante" | "intermedio" | "avanzado";

export type ExerciseSource = "manual" | "api_ninjas" | "curated_seed";

export interface ExerciseDoc {
  id: string;
  scope: ExerciseScope;
  ownerCoachId: string | null;
  clonedFromId?: string | null;
  archived: boolean;
  name: string;
  aliases: string[];
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  equipment: EquipmentType[];
  movementPattern?: MovementPattern | null;
  category: ExerciseCategory;
  defaultMetricType: ExerciseMetricType;
  difficulty?: ExerciseDifficulty | null;
  unilateral: boolean;
  instructions: string;
  technicalCues?: string | null;
  youtubeUrl?: string | null;
  youtubeVideoId?: string | null;
  youtubeStartSec?: number | null;
  youtubeEndSec?: number | null;
  fallbackMediaUrl?: string | null;
  alternativeExerciseIds: string[];
  source: ExerciseSource;
  externalSourceId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  cuadriceps: "Cuádriceps",
  isquiotibiales: "Isquiotibiales",
  gluteos: "Glúteos",
  gemelos: "Gemelos",
  aductores: "Aductores",
  core: "Core",
  espalda: "Espalda",
  pecho: "Pecho",
  hombros: "Hombros",
  biceps: "Bíceps",
  triceps: "Tríceps",
  cuerpo_completo: "Cuerpo completo",
  movilidad_cadera: "Movilidad de cadera",
  movilidad_tobillo: "Movilidad de tobillo",
  movilidad_toracica: "Movilidad torácica",
};

export const EQUIPMENT_LABELS: Record<EquipmentType, string> = {
  peso_corporal: "Peso corporal",
  mancuernas: "Mancuernas",
  barra: "Barra",
  kettlebell: "Kettlebell",
  bandas: "Bandas elásticas",
  balon_medicinal: "Balón medicinal",
  balon_futbol: "Balón de fútbol",
  conos: "Conos",
  vallas: "Vallas / Aros",
  cajon_pliometrico: "Cajón pliométrico",
  trx: "Suspensión (TRX)",
  otro: "Otro",
};

export const METRIC_LABELS: Record<ExerciseMetricType, string> = {
  weight_reps: "Peso + Reps",
  reps_only: "Solo Reps",
  time: "Tiempo (seg)",
  weight_time: "Peso + Tiempo",
  distance_time: "Distancia + Tiempo",
};

export const CATEGORY_LABELS: Record<ExerciseCategory, string> = {
  fuerza: "Fuerza",
  movilidad: "Movilidad",
  funcional: "Funcional",
  futbol: "Fútbol / Desplazamientos",
  cardio: "Cardio / Acondicionamiento",
  tactica: "Táctica",
};
