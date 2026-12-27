import { z } from "zod";

const optionalUrlSchema = z
  .string()
  .trim()
  .url("URL inválida")
  .optional()
  .or(z.literal(""));

const optionalDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato esperado YYYY-MM-DD")
  .optional()
  .nullable()
  .or(z.literal(""));

export const loginSchema = z.object({
  email: z.string().trim().email("Ingresa un email válido"),
  password: z.string().min(6, "La contraseña debe tener al menos 6 caracteres"),
});

export const resetPasswordRequestSchema = z.object({
  email: z.string().trim().email("Ingresa un email válido"),
});

export const changePasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, "La nueva contraseña debe tener al menos 8 caracteres")
      .max(128, "Máximo 128 caracteres"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Las contraseñas no coinciden",
    path: ["confirmPassword"],
  });

export const paymentReminderSchema = z.object({
  enabled: z.boolean().default(false),
  planType: z.enum(["mensual", "semestral", "anual", "por_clase"]).default("mensual"),
  amount: z.number().nonnegative().nullable().optional(),
  currency: z.string().trim().max(8).default("CLP"),
  nextDueDate: optionalDateSchema,
  reminderDaysBefore: z.number().int().min(0).max(30).default(5),
});

export const coachSubscriptionSchema = z.object({
  period: z.enum(["mensual", "semestral", "anual"]).default("mensual"),
  planTier: z.enum(["inicial", "pro", "club", "ilimitado"]).optional(),
  maxActiveClients: z.number().int().min(1).max(10000).nullable().optional(),
  amount: z.number().nonnegative().nullable().optional(),
  currency: z.string().trim().max(8).default("CLP"),
  nextDueDate: optionalDateSchema,
  notes: z.string().trim().max(500).optional(),
});

export const createUserSchema = z.object({
  role: z.enum(["coach", "client"]),
  email: z.string().trim().email("Email inválido").toLowerCase(),
  firstName: z.string().trim().min(1, "Nombre obligatorio").max(80),
  lastName: z.string().trim().min(1, "Apellido obligatorio").max(80),
  phone: z.string().trim().max(30).optional().nullable(),
  photoUrl: optionalUrlSchema,
  credentialMode: z.enum(["temp_password", "reset_link"]).default("temp_password"),
  temporaryPassword: z
    .string()
    .min(8, "Mínimo 8 caracteres")
    .max(64)
    .optional()
    .or(z.literal("")),
  // Client optional fields
  clientProfile: z
    .object({
      birthDate: optionalDateSchema,
      gender: z.string().trim().max(30).optional().nullable(),
      heightCm: z.number().min(80).max(250).nullable().optional(),
      initialWeightKg: z.number().min(20).max(300).nullable().optional(),
      goal: z.string().trim().max(240).optional().nullable(),
      injuriesNotes: z.string().trim().max(1000).optional().nullable(),
    })
    .optional(),
  paymentReminder: paymentReminderSchema.optional(),
  // Coach optional fields (master only)
  branding: z
    .object({
      brandName: z.string().trim().min(1).max(60),
      loginSlug: z.string().trim().max(32).optional().nullable(),
      accentHex: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/, "Color hex inválido")
        .default("#D4FF00"),
    })
    .optional(),
  subscription: coachSubscriptionSchema.optional(),
});

export const updateUserAdminSchema = z.object({
  active: z.boolean().optional(),
  deactivationScheduledAt: z.string().datetime().nullable().optional(),
  deactivationReason: z.string().trim().max(300).nullable().optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  clientProfile: z
    .object({
      birthDate: optionalDateSchema,
      gender: z.string().trim().max(30).nullable().optional(),
      heightCm: z.number().min(80).max(250).nullable().optional(),
      initialWeightKg: z.number().min(20).max(300).nullable().optional(),
      goal: z.string().trim().max(240).nullable().optional(),
      injuriesNotes: z.string().trim().max(1000).nullable().optional(),
    })
    .optional(),
  paymentReminder: paymentReminderSchema.optional(),
  branding: z
    .object({
      brandName: z.string().trim().min(1).max(60).optional(),
      loginSlug: z.string().trim().max(32).nullable().optional(),
    })
    .optional(),
  subscription: coachSubscriptionSchema.optional(),
});

export const adminResetPasswordSchema = z.object({
  mode: z.enum(["temp_password", "reset_link"]),
  temporaryPassword: z
    .string()
    .min(8, "Mínimo 8 caracteres")
    .max(64)
    .optional()
    .or(z.literal("")),
});

export const updateCoachBrandingSchema = z.object({
  brandName: z.string().trim().min(1, "Nombre de marca obligatorio").max(60),
  logoUrl: optionalUrlSchema,
  accentHex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color hex inválido"),
  bio: z.string().trim().max(400).optional(),
  instagramHandle: z.string().trim().max(60).optional(),
  whatsappNumber: z.string().trim().max(30).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserAdminInput = z.infer<typeof updateUserAdminSchema>;
export type AdminResetPasswordInput = z.infer<typeof adminResetPasswordSchema>;
export type UpdateCoachBrandingInput = z.infer<typeof updateCoachBrandingSchema>;
