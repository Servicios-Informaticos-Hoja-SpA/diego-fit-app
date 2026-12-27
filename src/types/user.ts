export type UserRole = "master" | "coach" | "client";

export type InactiveReason = "self" | "coach_inactive" | null;

export type PreferredUnit = "kg" | "lb";
export type PreferredTheme = "dark" | "light";
export type PaymentPlanType = "mensual" | "semestral" | "anual" | "por_clase";
export type CoachSubscriptionPeriod = "mensual" | "semestral" | "anual";
export type CoachPlanTier = "inicial" | "pro" | "club" | "ilimitado";

export const COACH_PLAN_LIMITS: Record<CoachPlanTier, number | null> = {
  inicial: 10,
  pro: 25,
  club: 60,
  ilimitado: null,
};

export type CoachLogoSource = "default" | "upload" | "link";

export interface CoachBranding {
  brandName: string;
  loginSlug?: string | null;
  logoUrl?: string | null;
  logoSource?: CoachLogoSource;
  logoUploadedUrl?: string | null;
  logoLinkUrl?: string | null;
  accentHex: string;
  bio?: string;
  instagramHandle?: string;
  whatsappNumber?: string;
}

export interface CoachSubscription {
  period: CoachSubscriptionPeriod;
  planTier?: CoachPlanTier;
  maxActiveClients?: number | null;
  amount?: number | null;
  currency?: string;
  nextDueDate?: string | null; // YYYY-MM-DD (optional)
  notes?: string;
}

export interface ClientProfileData {
  birthDate?: string | null;
  gender?: string | null;
  heightCm?: number | null;
  initialWeightKg?: number | null;
  goal?: string | null; // Read-only for client
  injuriesNotes?: string | null;
}

export interface PaymentReminder {
  enabled: boolean;
  planType: PaymentPlanType;
  amount?: number | null;
  currency?: string;
  nextDueDate?: string | null; // YYYY-MM-DD (optional)
  reminderDaysBefore?: number;
}

export interface UserDoc {
  uid: string;
  role: UserRole;
  coachId: string | null;
  active: boolean;
  deactivationScheduledAt?: string | null; // ISO timestamp for scheduled deactivation
  deactivationReason?: string | null;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  photoUrl?: string | null;
  mustChangePassword: boolean;
  onboardingCompleted: boolean;
  tourCompleted: boolean;
  preferredUnit: PreferredUnit;
  preferredTheme: PreferredTheme;
  autoPlayVideos?: boolean;
  intervalsAthleteId?: string | null;
  intervalsApiKey?: string | null;
  branding?: CoachBranding;
  subscription?: CoachSubscription;
  clientProfile?: ClientProfileData;
  paymentReminder?: PaymentReminder;
  createdAt: string;
  updatedAt: string;
}

export interface AuthCustomClaims {
  role: UserRole;
  coachId: string | null;
  active: boolean;
}

export interface PaginatedUsersResponse {
  items: Array<UserDoc & { readOnly?: boolean }>;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
