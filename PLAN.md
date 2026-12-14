# PLAN.md — Especificación Técnica y Hoja de Ruta

> **Nombre interno de trabajo:** Diego Fit App *(white-label por entrenador; renombrable en cualquier momento)*
> **Estado:** Fase 3 — Pendiente de aprobación antes de iniciar la Fase 4 (implementación).

---

## 1. Visión General y Principios Arquitectónicos

Aplicación web privada (**PWA instalable**) orientada al **rendimiento deportivo integral** (pesos libres, movilidad, preparación física y pizarra táctica de fútbol), diseñada para un entrenador maestro (**Diego**) y con soporte de **subarriendo multi-entrenador (*white-label*)**.

### Restricciones y decisiones clave
- **100% privada:** Sin registro público ni landing SEO (`robots: { index: false, follow: false }`). La ruta `/` redirige a `/login` o al panel según rol.
- **Stack:** Next.js 16 (App Router, Turbopack), TypeScript estricto, Tailwind CSS v4, `shadcn/ui`, `@dnd-kit/core`, `react-hook-form` + `zod`, `pnpm`.
- **Infraestructura gratuita:** Firebase **plan Spark** (Firebase Auth + Cloud Firestore + Storage inicial con adaptador preparado para migrar a **Cloudflare R2**), sin Cloud Functions. Hosting en **Vercel** (`*.vercel.app`).
- **Zona horaria operativa:** `America/Santiago` (Chile) para el cálculo de semana actual y desbloqueo automático los **lunes a las 00:00**.
- **Seguridad sobre conveniencia:** Toda lógica privilegiada, gestión de cuentas y llamadas a APIs externas (API Ninjas) se ejecutan exclusivamente en el servidor (Next.js Route Handlers con `firebase-admin`).

---

## 2. Roles, Permisos y Modelo Multi-Entrenador

| Capacidad | `master` (Diego) | `coach` (Subarrendado) | `client` (Alumno) |
| :--- | :---: | :---: | :---: |
| Gestionar cuentas de `coach` (alta, estado, subarriendo) | Sí | No | No |
| Gestionar sus propios alumnos (`coachId == uid`) | Sí | Sí | No |
| Ver alumnos/rutinas/historial de **otros** `coach` | **Solo lectura** | No | No |
| Editar alumnos/rutinas de **otros** `coach` | No | No | No |
| Biblioteca global de ejercicios (crear/editar/archivar/seeding) | Sí | Solo lectura + clonar a personal | Solo lectura (si está en su rutina) |
| Biblioteca personal de ejercicios | Sí (elige global o personal) | Sí (solo propia) | No |
| Planificar semanas futuras y plantillas reutilizables | Sí (sus alumnos) | Sí (sus alumnos) | No |
| Dirigir/registrar entrenamiento presencial por un alumno | Sí (sus alumnos) | Sí (sus alumnos) | No |
| Ver semana actual (`Lun–Dom`), entrenar y registrar cargas | — | — | Sí (si activo y coach activo) |
| Editar datos personales propios (peso, altura, foto, clave) | Sí | Sí | Sí |
| Editar objetivos o rutinas asignadas | Sí (sus alumnos) | Sí (sus alumnos) | No (solo lectura) |
| Dejar notas en entrenamientos pasados / corregir "No completada" | Sí | Sí | Sí (solo notas / completar no realizadas) |
| Submarca propia (nombre, logo, paleta dinámica) | Sí | Sí | Ve la submarca de su `coach` |

### Reglas críticas de ciclo de vida
- **Estados:** `active` | `inactive` (sin borrado físico definitivo; borrado lógico para preservar historiales).
- **Cascada de subarriendo:** Si `master` desactiva un `coach`, el `coach` y **todos sus alumnos** pierden acceso inmediatamente (revocación de tokens + verificación en reglas y servidor). Al reactivar el `coach`, recuperan su estado previo e historial intacto.
- **Vencimientos y recordatorios de pago:** **100% opcionales**. Si el entrenador no configura plan/fecha/recordatorio para un alumno, no se muestra ningún aviso. Si los configura (`mensual`, `semestral`, `anual`, `por_clase`, monto, fecha próximo pago), se muestran indicadores discretos (ej. *"Faltan 3 días"*, *"Cuota vencida — consultá a tu entrenador"*). El bloqueo de acceso sigue gobernado explícitamente por `active`/`inactive`.
- **Onboarding obligatorio al primer ingreso:**
  - **Alumno:** Cambio de contraseña temporal (si aplica) → completar datos personales iniciales → mini-tour guiado de 4–5 pasos (repetible desde Perfil).
  - **Entrenador (`coach`):** Cambio de contraseña temporal (si aplica) → configurar submarca/perfil inicial → mini-tour guiado del panel.

---

## 3. Arquitectura de Seguridad

1. **Gestión de contraseñas:**
   - 100% delegada a **Firebase Authentication** (hashing criptográfico `scrypt` con sal única por usuario).
   - **Jamás** se almacenan contraseñas (ni temporales) en Firestore, cookies ni logs.
   - Alta/reseteo con 2 modos: (A) contraseña temporal generada en servidor y mostrada **una única vez** al entrenador (`mustChangePassword: true`), o (B) link oficial de establecimiento/reseteo de contraseña (`generatePasswordResetLink`).
2. **Sesiones y Custom Claims:**
   - Custom Claims en Firebase Auth: `{ role: 'master' | 'coach' | 'client', coachId: string | null, active: boolean }`.
   - Al desactivar un usuario (o un `coach` y sus alumnos), el backend llama a `adminAuth.updateUser(uid, { disabled: true })` y `adminAuth.revokeRefreshTokens(uid)`.
   - Todos los Route Handlers bajo `/api/admin/**` y `/api/exercises/**` verifican el token con `adminAuth.verifyIdToken(token, true)` (`checkRevoked: true`), revalidan el documento del usuario y su `coach.active` en Firestore, y validan cada payload con **Zod**.
3. **Defensa en profundidad (`firestore.rules`):**
   - Por defecto *deny all*.
   - Aislamiento estricto por `coachId` y `clientId`.
   - `master` tiene permiso `get`/`list` global, pero `write` restringido a sus propios clientes, cuentas de `coach` y biblioteca global.
   - Bloqueo de lectura de semanas futuras para `client`: los documentos de `scheduledSessions` incluyen `weekStartDate` (`YYYY-MM-DD`, lunes en `America/Santiago`); las reglas + consultas impiden leer semanas posteriores a la semana actual.
   - Notas privadas (`coachPrivateNotes`) almacenadas en subcolección/documento separado inaccesible por `client` a nivel de `firestore.rules`.
4. **Secretos y cabeceras HTTP:**
   - `FIREBASE_ADMIN_*` y `API_NINJAS_KEY` viven solo en variables de entorno de servidor.
   - Cabeceras de seguridad en `next.config.ts`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restringido, y CSP compatible con `youtube-nocookie.com` y Firebase.

---

## 4. Modelo de Datos en Cloud Firestore

### Colecciones principales

#### `users/{uid}`
Perfil base de cualquier usuario (`master`, `coach`, `client`).
```ts
interface UserDoc {
  uid: string;
  role: "master" | "coach" | "client";
  coachId: string | null; // null para master; uid del coach asignado para client; propio uid para coach
  active: boolean;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string; // Formato E.164 para enlace wa.me
  photoUrl?: string; // Firebase Storage / R2 / URL externa
  mustChangePassword: boolean;
  onboardingCompleted: boolean;
  tourCompleted: boolean;
  preferredUnit: "kg" | "lb";
  preferredTheme: "dark" | "light";
  // Campos específicos de coach/master (white-label)
  branding?: {
    brandName: string;
    logoUrl?: string;
    accentHex: string; // Default "#D4FF00"
    bio?: string;
    instagramHandle?: string;
    whatsappNumber?: string;
  };
  // Control opcional de subarriendo (solo para role === "coach")
  subscription?: {
    period: "mensual" | "semestral" | "anual";
    amount?: number;
    currency?: string;
    nextDueDate?: string; // YYYY-MM-DD
    notes?: string;
  };
  // Campos específicos de client
  clientProfile?: {
    birthDate?: string;
    gender?: string;
    heightCm?: number;
    initialWeightKg?: number;
    goal?: string; // Solo lectura para el alumno
    injuriesNotes?: string;
  };
  // Recordatorio opcional de pago del alumno (solo si el coach lo activa)
  paymentReminder?: {
    enabled: boolean;
    planType: "mensual" | "semestral" | "anual" | "por_clase";
    amount?: number;
    currency?: string;
    nextDueDate?: string; // YYYY-MM-DD
    reminderDaysBefore?: number;
  };
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `users/{uid}/privateCoachNotes/{noteId}`
Subcolección **100% invisible para el alumno** (bloqueada en `firestore.rules`).
- Notas internas del entrenador (comerciales, observaciones clínicas, seguimiento privado).

#### `users/{uid}/sharedNotes/{noteId}`
Notas visibles entre entrenador y alumno (`scope: "general" | "routine" | "exercise" | "session"`, `refId?`, `authorId`, `authorRole`, `content`, `createdAt`).

#### `users/{uid}/bodyMetrics/{metricId}`
Registro histórico de peso corporal y medidas opcionales (`date`, `weightKg`, `notes`, `recordedBy`).

#### `exercises/{exerciseId}`
Biblioteca unificada (global + personal por coach).
```ts
interface ExerciseDoc {
  id: string;
  scope: "global" | "personal";
  ownerCoachId: string | null; // null si global; uid del coach si personal
  clonedFromId?: string; // si un coach clonó un ejercicio global
  archived: boolean;
  name: string; // Siempre en español
  aliases?: string[]; // Incluye nombre original en inglés para búsqueda
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  equipment: EquipmentType[]; // Sin máquinas en seeding (barra, mancuernas, kettlebell, peso corporal, banda, balón, conos, etc.)
  movementPattern?: "empuje" | "traccion" | "bisagra" | "rodilla" | "core" | "locomocion" | "agilidad" | "movilidad" | "pliometria";
  category: "fuerza" | "movilidad" | "funcional" | "futbol" | "cardio" | "tactica";
  defaultMetricType: "weight_reps" | "reps_only" | "time" | "weight_time" | "distance_time";
  difficulty?: "principiante" | "intermedio" | "avanzado";
  unilateral: boolean;
  instructions: string;
  technicalCues?: string;
  youtubeUrl?: string;
  youtubeVideoId?: string;
  youtubeStartSec?: number;
  youtubeEndSec?: number;
  fallbackMediaUrl?: string; // Imagen/GIF de API mientras no haya video propio
  alternativeExerciseIds?: string[]; // Solo definidas explícitamente por el coach
  source: "manual" | "api_ninjas";
  externalSourceId?: string; // Para deduplicación idempotente
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `tacticalBoards/{boardId}`
Pizarras tácticas reutilizables (cancha de fútbol) que pueden incrustarse en un ejercicio de rutina o asignarse como sesión táctica dedicada.
```ts
interface TacticalBoardDoc {
  id: string;
  coachId: string;
  title: string;
  description?: string;
  pitchType: "full" | "half";
  durationPerStepMs: number; // Para animación fluida entre pasos
  steps: Array<{
    id: string;
    title: string;
    coachNote?: string;
    pieces: Array<{
      id: string;
      type: "team_a" | "team_b" | "gk" | "ball" | "cone" | "hurdle" | "ring";
      label?: string; // Número de camiseta o letra
      x: number; // 0..100 (% relativo a la cancha)
      y: number; // 0..100 (% relativo a la cancha)
    }>;
    arrows: Array<{
      id: string;
      kind: "pass" | "run" | "dribble"; // Sólida, punteada, ondulada
      from: { x: number; y: number };
      to: { x: number; y: number };
      controlPoint?: { x: number; y: number }; // Curva Bézier opcional
    }>;
    freehandPaths?: Array<{ points: Array<{ x: number; y: number }>; color: string }>;
    labels?: Array<{ id: string; text: string; x: number; y: number }>;
  }>;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `templates/{templateId}`
Plantillas 100% reutilizables por coach (`kind: "block" | "routine" | "day" | "week"`). Al asignarse a un alumno se crea una **copia independiente** (y si el coach edita una plantilla, el sistema pregunta si desea propagar cambios a sesiones futuras no completadas o aplicar solo a nuevas asignaciones).

#### `scheduledSessions/{sessionId}`
Sesiones/rutinas asignadas a un alumno por fecha calendario (pueden existir **múltiples sesiones el mismo día**, incluyendo sesiones de `type: "training" | "tactical" | "rest"`).
```ts
interface ScheduledSessionDoc {
  id: string;
  coachId: string;
  clientId: string;
  date: string; // YYYY-MM-DD en America/Santiago
  weekStartDate: string; // Lunes de esa semana (YYYY-MM-DD) — usado para bloqueo lunes 00:00
  order: number; // Orden de tarjetas apiladas en el día
  type: "training" | "tactical" | "rest";
  title: string;
  estimatedMinutes?: number;
  focusTags: string[];
  coverImageUrl?: string;
  coachNotes?: string;
  sourceTemplateId?: string;
  // Estructura Pre / Entreno / Post con sub-bloques configurables
  phases: Array<{
    phase: "pre" | "main" | "post";
    blocks: Array<{
      id: string;
      name: string;
      format: "standard" | "superset" | "triset" | "circuit" | "amrap" | "emom" | "tabata" | "dropset";
      rounds?: number;
      timeCapSec?: number;
      workSec?: number;
      restBetweenRoundsSec?: number;
      items: Array<{
        id: string;
        itemType: "exercise" | "tactical_board";
        exerciseId?: string;
        exerciseNameSnapshot: string; // Respaldo en caso de archivado
        tacticalBoardId?: string;
        metricType: "weight_reps" | "reps_only" | "time" | "weight_time" | "distance_time";
        notes?: string;
        sets: Array<{
          setNumber: number;
          targetReps?: string; // "10", "8-10", "AMRAP"
          targetWeight?: number;
          targetTimeSec?: number;
          targetDistanceM?: number;
          targetRpe?: number;
          targetRir?: number;
          restSec?: number;
          tempo?: string; // "3-1-1-0"
        }>;
      }>;
    }>;
  }>;
  status: "scheduled" | "in_progress" | "completed" | "missed";
  // Bloqueo en vivo anti-colisión (modo presencial coach vs alumno)
  activeLock?: {
    lockedByUid: string;
    lockedByRole: "coach" | "master" | "client";
    lockedAt: Timestamp;
    heartbeatAt: Timestamp;
  } | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `workoutLogs/{logId}`
Registro **inmutable** de cada entrenamiento completado (con *snapshot* de nombres de ejercicios para que el historial jamás se rompa).
- Guarda `sessionId`, `clientId`, `coachId`, `scheduledDate`, `completedAt` (fecha/hora real de ejecución), `completedByUid` + `completedByRole`, `durationSec`, `totalVolumeKg`, `entries` (con ejercicio ejecutado real —incluyendo si usó una alternativa—, series con valores prescriptos vs. reales y `isPR`), `clientFeedback?`, y `postNotes[]` (único campo agregable después de confirmar el cierre).

#### `notifications/{notificationId}`
Avisos internos en la app (`recipientUid`, `type`, `title`, `body`, `read`, `link`, `createdAt`).

### Índices compuestos clave en Firestore
- `scheduledSessions`: `(clientId ASC, weekStartDate ASC, date ASC, order ASC)`
- `scheduledSessions`: `(coachId ASC, date ASC, status ASC)`
- `workoutLogs`: `(clientId ASC, completedAt DESC)`
- `exercises`: `(scope ASC, archived ASC, primaryMuscle ASC)` y `(ownerCoachId ASC, archived ASC)`
- `notifications`: `(recipientUid ASC, read ASC, createdAt DESC)`

---

## 5. Integración de APIs y Estrategia *Cache-Through* (Ejercicios)

1. **Fuente externa:** **API Ninjas Exercises API** (`https://api.api-ninjas.com/v1/exercises`) vía `X-Api-Key` (`process.env.API_NINJAS_KEY`, solo servidor).
2. **Filtro deportivo de Diego:**
   - **Incluir:** `barbell`, `dumbbell`, `kettlebell`, `body_only`, `bands`, `medicine_ball`, `e-z_curl_bar`, `other` y tipos `strength`, `plyometrics`, `stretching`, `powerlifting`, `cardio` (enfocado en pesos libres, movilidad, agilidad y desplazamientos deportivos).
   - **Excluir:** ejercicios con equipamiento `machine` o `cable`.
3. **Flujo *cache-through* (`GET /api/exercises/search`):**
   - Paso 1: Buscar primero en Firestore (`exercises` global + personal del coach).
   - Paso 2: Si el entrenador solicita ampliar desde API externa (o no hay coincidencias suficientes), el servidor consulta API Ninjas, filtra máquinas, traduce campos clave al **español** (glosario técnico deportivo + traducción normalizada conservando el nombre en inglés en `aliases`), deduplica por `externalSourceId` y persiste en `exercises` (`scope: "global"`).
4. **Script de carga inicial (`pnpm run seed:exercises`):**
   - Script idempotente para poblar el catálogo inicial en español (pesos libres + movilidad + ejercicios de desplazamiento/agilidad/fútbol curados) antes de salir a producción.

---

## 6. Contratos de Route Handlers (Backend Next.js)

| Endpoint | Método | Roles | Propósito |
| :--- | :---: | :---: | :--- |
| `/api/admin/users` | `GET`, `POST` | `master`, `coach` | Listar (paginado) y crear `client` (o `coach` si `master`). Genera clave temporal única o link de reseteo. |
| `/api/admin/users/[uid]` | `PATCH` | `master`, `coach` | Actualizar estado `active`/`inactive` (revoca tokens; en cascada si es `coach`), sincronizar Custom Claims. |
| `/api/admin/users/[uid]/reset-password` | `POST` | `master`, `coach` | Generar link de reseteo o nueva contraseña temporal (`mustChangePassword: true`). |
| `/api/exercises/search` | `GET` | `master`, `coach` | Búsqueda *cache-through*: Firestore primero, API Ninjas como respaldo traducido y persistido. |
| `/api/sessions/[id]/lock` | `POST`, `DELETE` | `master`, `coach`, `client` | Adquirir/renovar/liberar bloqueo en vivo anti-colisión durante entrenamiento presencial. |
| `/api/reports/export` | `POST` | `master`, `coach` | Generar reporte descargable en **PDF** (plan semanal / progreso) o **Excel/CSV** (cargas e historial). |

---

## 7. Mapa Completo de Pantallas

### Públicas (sin sesión, `noindex`)
- `/login` — Inicio de sesión (Email y Contraseña).
- `/recuperar-contrasena` — Recuperación vía email de Firebase Auth.
- `/cuenta-inactiva` — Estado claro cuando el alumno o su entrenador está desactivado + contacto WhatsApp.

### Alumno (`client` — Mobile-first PWA + PC)
- `/onboarding` — Cambio de clave temporal + datos iniciales + tour interactivo.
- `/hoy` — **Pantalla principal:** Barra semanal `Lun–Dom` con anillos de cumplimiento (tocar cualquier día de la semana actual), tarjetas apiladas de rutinas del día (o estado vacío / día de descanso / aviso de sesión en vivo dirigida por coach).
- `/entrenar/[sessionId]` — Vista previa de la sesión (`Pre / Entreno / Post`) → botón **INICIAR ENTRENAMIENTO** → modo activo **paso a paso** (con toggle a lista completa), cronómetro de descanso y de intervalo, video YouTube en modal/drawer, pizarra táctica interactiva (diapositivas + animación), sustitución por alternativa aprobada → pantalla de **revisión y confirmación** antes del cierre definitivo + feedback libre opcional.
- `/historial` — Calendario mensual con anillos + detalle inmutable de sesiones pasadas (con opción de agregar notas o completar una sesión marcada como "No completada").
- `/progreso` — Racha, sesiones totales, minutos, récords personales (PRs), gráficos de evolución por ejercicio y registro de peso corporal.
- `/perfil` — Datos personales editables, preferencias (kg/lb, modo oscuro/claro), notas del entrenador, recordatorio de pago (solo si está activo), botón WhatsApp y repetir tour.

### Entrenador (`coach` y `master` — PC productivo + Mobile presencial)
- `/coach` — Dashboard principal (KPIs, entrenamientos de hoy, alertas de alumnos sin rutina próxima semana, recordatorios de pago opcionales, feedback reciente).
- `/coach/alumnos` — Listado paginado con filtros y creación de alumno.
- `/coach/alumnos/[clientId]` — Ficha 360° con pestañas: **Planificador semanal** (drag & drop + reutilización + última carga real), **Progreso e historial** (prescripto vs. real + exportación PDF/Excel), **Notas** (privadas + compartidas), **Perfil y Pagos**.
- `/coach/sesion-en-vivo/[sessionId]` — Modo presencial (optimizado para móvil): dirige y registra la sesión del alumno con bloqueo anti-colisión.
- `/coach/biblioteca` — Biblioteca de ejercicios (global + personal), búsqueda *cache-through* con API Ninjas, previsualización YouTube, clonar global → personal, variantes.
- `/coach/pizarras` — Editor y galería de **pizarras tácticas** (cancha completa/media, fichas, flechas, diapositivas + animación).
- `/coach/plantillas` — Gestión de bloques, rutinas, días y semanas reutilizables.
- `/coach/perfil` — Perfil público, submarca *white-label*, selector de color acento dinámico + restaurar defecto, contacto WhatsApp.
- `/master/entrenadores` *(exclusivo `master`)* — Gestión de entrenadores subarrendados (alta, estado, vencimiento opcional, vista de solo lectura de sus alumnos).

---

## 8. Hoja de Ruta de Implementación (Fase 4)

Cada sub-fase cierra con verificación obligatoria de `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm build` y pruebas funcionales.

- **Fase 4.1 — Identidad, Design System y Motor de Tema Dinámico:**
  Implementación de tokens en `globals.css`, modo oscuro/claro, motor de paleta dinámica por teoría del color con contraste WCAG, logo elegido e íconos PWA finales (`192x192`, `512x512`, `favicon.ico`).
- **Fase 4.2 — Autenticación, Roles (`master`/`coach`/`client`), Seguridad y Usuarios:**
  `firestore.rules` definitivas (vía `firestore-rules-author`), script de inicialización (Diego `master` + `coach` prueba + `client` prueba), `/login`, `/api/admin/users`, gestión de entrenadores y alumnos, cascada de desactivación, recordatorios de pago opcionales, onboarding y tours guiados.
- **Fase 4.3 — Biblioteca de Ejercicios, Media y Seeding con API Ninjas:**
  CRUD biblioteca global + personal, clonado global → personal, YouTube embebido (`youtube-nocookie.com`) con tiempos opcionales, variantes, adaptador de almacenamiento (Firebase Storage listo para Cloudflare R2), endpoint *cache-through* `/api/exercises/search` y script `pnpm run seed:exercises` (pesos libres, movilidad y deporte/fútbol en español sin máquinas).
- **Fase 4.4 — Pizarra Táctica de Cancha de Fútbol:**
  Editor visual interactivo (cancha completa/media, jugadores, arquero, pelota, conos, vallas, flechas rectas/curvas, dibujo libre, texto), múltiples diapositivas y reproductor de animación fluida entre pasos.
- **Fase 4.5 — Planificador Semanal, Plantillas y Drag & Drop:**
  Constructor de rutinas (`Pre / Entreno / Post`, sub-bloques, todos los tipos de series/variables, `@dnd-kit/core`), reutilización de bloques/rutinas/días/semanas, consulta rápida de última carga real, múltiples rutinas por día, días de descanso y regla de desbloqueo lunes 00:00 (`America/Santiago`).
- **Fase 4.6 — Experiencia de Entrenamiento (Alumno + Modo Presencial Coach):**
  Vista `/hoy` con barra semanal `Lun–Dom`, vista previa, modo paso a paso + toggle lista, temporizadores de descanso e intervalo (AMRAP/EMOM/Tabata), sustitución por alternativas, pantalla de revisión/confirmación pre-cierre, persistencia offline Firestore, notas post-sesión y modo presencial con bloqueo anti-colisión.
- **Fase 4.7 — Progreso, Historial, Notificaciones y Exportación PDF/Excel:**
  Calendario mensual con anillos, PRs, gráficos de evolución por ejercicio, medidas corporales, corrección de sesiones *"No completada"*, notificaciones internas, botón WhatsApp y exportación de reportes a PDF y Excel/CSV.
- **Fase 4.8 — Auditoría Final de Seguridad, Accesibilidad y Pulido PWA:**
  Auditoría integral de `firestore.rules` y endpoints `/api/admin/**`, pruebas responsive (móvil/PC) en modo oscuro y claro, checklist de instalación PWA y preparación de deploy en Vercel.
