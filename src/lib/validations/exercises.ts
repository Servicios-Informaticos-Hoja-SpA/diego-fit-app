import { z } from "zod";

const muscleEnum = z.enum([
  "cuadriceps",
  "isquiotibiales",
  "gluteos",
  "gemelos",
  "aductores",
  "core",
  "espalda",
  "pecho",
  "hombros",
  "biceps",
  "triceps",
  "cuerpo_completo",
  "movilidad_cadera",
  "movilidad_tobillo",
  "movilidad_toracica",
]);

const equipmentEnum = z.enum([
  "peso_corporal",
  "mancuernas",
  "barra",
  "kettlebell",
  "bandas",
  "balon_medicinal",
  "balon_futbol",
  "conos",
  "vallas",
  "cajon_pliometrico",
  "trx",
  "otro",
]);

const movementPatternEnum = z.enum([
  "empuje",
  "traccion",
  "bisagra",
  "rodilla",
  "core",
  "locomocion",
  "agilidad",
  "movilidad",
  "pliometria",
]);

const categoryEnum = z.enum([
  "fuerza",
  "movilidad",
  "funcional",
  "futbol",
  "cardio",
  "tactica",
]);

const metricTypeEnum = z.enum([
  "weight_reps",
  "reps_only",
  "time",
  "weight_time",
  "distance_time",
]);

const difficultyEnum = z.enum(["principiante", "intermedio", "avanzado"]);

export const createExerciseSchema = z.object({
  scope: z.enum(["global", "personal"]).default("personal"),
  name: z.string().trim().min(2, "Nombre obligatorio").max(120),
  aliases: z.array(z.string().trim().max(120)).max(10).default([]),
  primaryMuscle: muscleEnum,
  secondaryMuscles: z.array(muscleEnum).max(8).default([]),
  equipment: z.array(equipmentEnum).min(1, "Selecciona al menos un equipamiento").max(6),
  movementPattern: movementPatternEnum.nullable().optional(),
  category: categoryEnum.default("fuerza"),
  defaultMetricType: metricTypeEnum.default("weight_reps"),
  difficulty: difficultyEnum.nullable().optional(),
  unilateral: z.boolean().default(false),
  instructions: z.string().trim().max(3000).default(""),
  technicalCues: z.string().trim().max(1000).nullable().optional(),
  youtubeUrl: z.string().trim().max(500).nullable().optional(),
  youtubeStartSec: z.number().int().min(0).max(36000).nullable().optional(),
  youtubeEndSec: z.number().int().min(0).max(36000).nullable().optional(),
  fallbackMediaUrl: z.string().trim().max(2000).nullable().optional(),
  alternativeExerciseIds: z.array(z.string().trim().min(1)).max(8).default([]),
});

export const updateExerciseSchema = createExerciseSchema
  .omit({ scope: true })
  .partial()
  .extend({
    archived: z.boolean().optional(),
  });

export type CreateExerciseInput = z.infer<typeof createExerciseSchema>;
export type UpdateExerciseInput = z.infer<typeof updateExerciseSchema>;
