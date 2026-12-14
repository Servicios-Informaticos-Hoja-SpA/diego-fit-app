/**
 * Idempotent Exercise Library Seeding Script (100% Spanish titles & instructions)
 * Sources:
 *   - Public-domain `free-exercise-db` (real demonstration photos), strictly excluding
 *     machines and cables (allows free weights, bodyweight, kettlebells, bands,
 *     medicine ball, plyometrics, stretching), deduplicated with natural technical
 *     Spanish titles and step-by-step instructions.
 *
 * Usage:
 *   pnpm run seed:exercises
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const rawPrivateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY;

if (!projectId || !clientEmail || !rawPrivateKey) {
  console.error("Missing Firebase Admin env vars in .env.local.");
  process.exit(1);
}

const app =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey: rawPrivateKey.replace(/\\n/g, "\n"),
        }),
      });

const db = getFirestore(app);
const nowIso = new Date().toISOString();

const FREE_EX_DB_JSON =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json";
const FREE_EX_IMG_BASE =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";

const ALLOWED_EQUIPMENT = new Set([
  "body only",
  "dumbbell",
  "barbell",
  "kettlebells",
  "bands",
  "medicine ball",
  "foam roll",
  "e-z curl bar",
]);

const MUSCLE_MAP = {
  quadriceps: "cuadriceps",
  hamstrings: "isquiotibiales",
  glutes: "gluteos",
  calves: "gemelos",
  adductors: "aductores",
  abductors: "gluteos",
  abdominals: "core",
  "lower back": "espalda",
  "middle back": "espalda",
  lats: "espalda",
  traps: "espalda",
  chest: "pecho",
  shoulders: "hombros",
  biceps: "biceps",
  triceps: "triceps",
};

const EQUIPMENT_MAP = {
  "body only": "peso_corporal",
  dumbbell: "mancuernas",
  barbell: "barra",
  kettlebells: "kettlebell",
  bands: "bandas",
  "medicine ball": "balon_medicinal",
  "foam roll": "otro",
  "e-z curl bar": "barra",
};

const DIFFICULTY_MAP = {
  beginner: "principiante",
  intermediate: "intermedio",
  expert: "avanzado",
};

// High-value curated selection: Spanish title + technical Spanish instructions + cues
const CURATED_FREE_DB_SPANISH = {
  Barbell_Squat: {
    title: "Sentadilla trasera con barra",
    instructions:
      "Apoyá la barra sobre los trapecios con pies al ancho de hombros y puntas ligeramente abiertas. Activá el abdomen, descendé flexionando cadera y rodillas manteniendo el pecho erguido hasta romper el paralelo y subí empujando el suelo con todo el pie.",
    cues: "Rodillas alineadas con la punta de los pies; espalda neutra en todo el recorrido.",
  },
  Front_Barbell_Squat: {
    title: "Sentadilla frontal con barra",
    instructions:
      "Apoyá la barra sobre la parte anterior de los hombros con codos altos y torso vertical. Descendé de forma controlada manteniendo los talones apoyados y extendé con potencia sin dejar caer los codos.",
    cues: "Codos arriba durante todo el ascenso para evitar inclinarte hacia adelante.",
  },
  Goblet_Squat: {
    title: "Sentadilla goblet",
    instructions:
      "Sostené la carga pegada al pecho con codos cerrados, descendé profundo llevando las rodillas hacia afuera y subí empujando desde el centro del pie.",
    cues: "Talones firmes y torso erguido.",
  },
  Dumbbell_Lunges: {
    title: "Zancadas con mancuernas",
    instructions:
      "Con una mancuerna en cada mano, da un paso firme hacia adelante y descendé controlando hasta que ambas rodillas formen aproximadamente 90°. Empujá con la pierna delantera para volver a la posición inicial y alterná.",
    cues: "Mantené la pelvis estable y evitá golpear el suelo con la rodilla trasera.",
  },
  Barbell_Deadlift: {
    title: "Peso muerto convencional con barra",
    instructions:
      "Colocá los pies debajo de la barra al ancho de cadera, tomá la barra por fuera de las rodillas, tensá dorsales y abdomen, y levantá extendiendo cadera y rodillas de forma sincronizada manteniendo la barra pegada a las piernas.",
    cues: "Sacá la holgura de la barra antes de despegar; espalda siempre neutra.",
  },
  Romanian_Deadlift: {
    title: "Peso muerto rumano con barra",
    instructions:
      "Con rodillas semibloqueadas y espalda neutra, llevá la cadera hacia atrás deslizando la barra pegada a los muslos hasta sentir estiramiento en isquiotibiales y volvé extendiendo con glúteos.",
    cues: "Bisagra pura de cadera; no redondees la zona lumbar.",
  },
  "Stiff-Legged_Dumbbell_Deadlift": {
    title: "Peso muerto rumano con mancuernas",
    instructions:
      "Sostené dos mancuernas al frente de los muslos, flexioná ligeramente las rodillas y proyectá la cadera hacia atrás bajando las mancuernas pegadas a las piernas. Regresá contrayendo glúteos e isquiotibiales.",
    cues: "Escápulas retraídas y mirada acompañando la inclinación del torso.",
  },
  "Single-Leg_Glute_Bridge": {
    title: "Puente de glúteo unilateral",
    instructions:
      "Acostado boca arriba con una pierna flexionada apoyada en el suelo y la otra extendida, empujá desde el talón de apoyo hasta alinear hombro, cadera y rodilla. Bajá con control y repetí.",
    cues: "Evitá arquear la lumbar; mantené ambas caderas a la misma altura.",
  },
  Barbell_Hip_Thrust: {
    title: "Hip thrust con barra",
    instructions:
      "Apoyá las escápulas en un banco con la barra acolchada sobre la cadera y pies firmes al ancho de hombros. Empujá extendiendo la cadera hasta quedar paralelo al suelo y sostené un segundo arriba.",
    cues: "Mirada al frente y costillas bajas para aislar glúteos.",
  },
  Kettlebell_Sumo_High_Pull: {
    title: "Tirón alto sumo con kettlebell",
    instructions:
      "Con postura amplia y la kettlebell entre los pies, extendé cadera y rodillas de forma explosiva aprovechando el impulso para traccionar la pesa hacia el pecho con codos altos.",
    cues: "La potencia sale de la cadera, no de tirar con los hombros en frío.",
  },
  "One-Arm_Kettlebell_Swings": {
    title: "Swing unilateral con kettlebell",
    instructions:
      "Cargá la cadera atrás pasando la kettlebell entre las piernas con una mano y proyectala al frente mediante una extensión explosiva de glúteos y abdomen, evitando rotar el tronco.",
    cues: "Hombro empaquetado y brazo extendido como una cuerda.",
  },
  "Kettlebell_Turkish_Get-Up_Squat_style": {
    title: "Levantamiento turco con kettlebell",
    instructions:
      "Desde decúbito supino con la kettlebell bloqueada sobre el hombro, incorporáte paso a paso apoyando codo, mano, pasando a media rodilla y poniéndote de pie sin perder la verticalidad del brazo. Invertí la secuencia para bajar.",
    cues: "Mirada fija en la kettlebell durante las transiciones al suelo.",
  },
  Dumbbell_Step_Ups: {
    title: "Subida al cajón con mancuernas",
    instructions:
      "Apoyá todo el pie delantero sobre un cajón estable con mancuernas a los lados. Subí empujando exclusivamente con la pierna de arriba hasta extender la cadera y descendé lento y controlado.",
    cues: "Evitá impulsarte con el pie trasero al despegar del suelo.",
  },
  Box_Jump_Multiple_Response: {
    title: "Saltos reactivos al cajón",
    instructions:
      "Realizá un contramovimiento breve de brazos y cadera, saltá sobre el cajón aterrizando suave con ambos pies completos y mantené estabilidad antes de bajar.",
    cues: "Priorizá calidad de despegue y aterrizaje silencioso.",
  },
  Broad_Jump: {
    title: "Salto horizontal de potencia",
    instructions:
      "Flexioná cadera y cargá brazos atrás, luego proyectate hacia adelante con máxima extensión de tobillo, rodilla y cadera. Amortiguá la caída en posición atlética estable.",
    cues: "Aterrizá con rodillas alineadas y cadera atrás para absorber impacto.",
  },
  Lateral_Bound: {
    title: "Saltos laterales de potencia",
    instructions:
      "Impulsate lateralmente desde una pierna hacia la otra cubriendo distancia horizontal y amortiguá aterrizando en un pie con control de rodilla y tronco antes de volver a saltar.",
    cues: "Estabilizá un segundo en cada apoyo si buscás control neuromuscular.",
  },
  Depth_Jump_Leap: {
    title: "Salto en profundidad (pliometría)",
    instructions:
      "Dejate caer desde una altura baja/media y, apenas toques el suelo con el antepié, rebotá hacia arriba con el menor tiempo de contacto posible.",
    cues: "Contacto mínimo con el suelo; tobillo rígido y reactivo.",
  },
  Plank: {
    title: "Plancha frontal isométrica",
    instructions:
      "Apoyá antebrazos y puntas de pies manteniendo una línea recta de talones a cabeza. Contraé abdomen, glúteos y empujá el suelo con los antebrazos sin hundir la cadera.",
    cues: "Respiración controlada manteniendo tensión en el core.",
  },
  Side_Bridge: {
    title: "Plancha lateral isométrica",
    instructions:
      "Apoyá un antebrazo debajo del hombro y elevá la cadera formando una línea recta lateral desde pies a cabeza. Sostené el tiempo prescripto y cambiá de lado.",
    cues: "Evitá que la cadera caiga hacia el suelo o rote hacia adelante.",
  },
  Dead_Bug: {
    title: "Bicho muerto (estabilidad de core)",
    instructions:
      "Boca arriba con brazos extendidos al techo y caderas/rodillas a 90°, extendé lentamente un brazo atrás y la pierna contraria hacia el suelo manteniendo la zona lumbar pegada al piso.",
    cues: "Exhalá al extender para fijar las costillas y la lumbar.",
  },
  Ab_Roller: {
    title: "Rueda abdominal",
    instructions:
      "De rodillas con manos en la rueda y pelvis en retroversión, rodá hacia adelante manteniendo el abdomen firme sin arquear la espalda baja y regresá traccionando desde el core.",
    cues: "Limitá el rango al punto donde mantenés control lumbar total.",
  },
  Russian_Twist: {
    title: "Rotación rusa de core",
    instructions:
      "Sentado con torso inclinado ligeramente hacia atrás y espalda neutra, rotá el tronco de lado a lado de forma controlada manteniendo las costillas firmes.",
    cues: "Rotá desde la caja torácica, no solo moviendo los brazos.",
  },
  Hanging_Leg_Raise: {
    title: "Elevación de piernas colgado",
    instructions:
      "Colgado de una barra con hombros activos, elevá las piernas (extendidas o flexionadas) llevando la pelvis hacia arriba sin balancear el cuerpo y descendé en control.",
    cues: "Frená el balanceo antes de iniciar la siguiente repetición.",
  },
  Pullups: {
    title: "Dominadas pronas",
    instructions:
      "Tomá la barra con palmas hacia adelante un poco más ancho que los hombros. Iniciá deprimiendo escápulas y traccioná hasta pasar el mentón sobre la barra; descendé hasta extensión completa.",
    cues: "Cuerpo compacto y sin balanceo de piernas.",
  },
  "Chin-Up": {
    title: "Dominadas supinas",
    instructions:
      "Tomá la barra con palmas hacia vos al ancho de hombros. Traccioná llevando el pecho hacia la barra manteniendo codos cerca del torso y bajá de manera controlada.",
    cues: "Extensión completa de brazos abajo sin perder tensión escapular.",
  },
  Bent_Over_Barbell_Row: {
    title: "Remo inclinado con barra",
    instructions:
      "Con bisagra de cadera y torso inclinado a ~45°, tomá la barra y traccioná hacia el abdomen bajo juntando las escápulas. Descendé controlado manteniendo la espalda neutra.",
    cues: "Evitá levantarte con el torso para ayudar la subida.",
  },
  "One-Arm_Dumbbell_Row": {
    title: "Remo unilateral con mancuerna",
    instructions:
      "Apoyá mano y rodilla contraria sobre un banco manteniendo espalda paralela al suelo. Traccioná la mancuerna hacia la cadera llevando el codo atrás y bajá con control.",
    cues: "Tirá hacia el bolsillo del pantalón, evitando rotar el tronco.",
  },
  Inverted_Row: {
    title: "Remo invertido con peso corporal",
    instructions:
      "Colgado debajo de una barra baja o anillas con el cuerpo recto en plancha invertida, traccioná llevando el pecho hacia la barra juntando escápulas y descendé en control.",
    cues: "Glúteos activos para mantener línea recta del cuerpo.",
  },
  Pushups: {
    title: "Flexiones de brazos",
    instructions:
      "En plancha alta con manos debajo de los hombros, descendé el pecho cerca del suelo manteniendo codos a ~45° respecto al tronco y empujá hasta extender completamente.",
    cues: "Abdomen y glúteos firmes; no dejes caer la cadera.",
  },
  Dumbbell_Bench_Press: {
    title: "Press plano con mancuernas",
    instructions:
      "Acostado en banco plano con pies firmes y escápulas retraídas, descendé las mancuernas a los lados del pecho con codos a ~45° y empujá verticalmente sin chocarlas arriba.",
    cues: "Controlá la bajada en 2 segundos y empujá firme.",
  },
  Incline_Dumbbell_Press: {
    title: "Press inclinado con mancuernas",
    instructions:
      "En banco inclinado a 30°, descendé las mancuernas de forma controlada hacia la parte superior del pecho y empujá hacia arriba manteniendo hombros estables.",
    cues: "Hombros abajo y lejos de las orejas.",
  },
  "Barbell_Bench_Press_-_Medium_Grip": {
    title: "Press de banca con barra",
    instructions:
      "Acostado en banco plano con pies firmes y escápulas juntas, bajá la barra en control hasta tocar suavemente el esternón y empujá de forma estable hasta bloquear codos.",
    cues: "Muñecas neutras alineadas sobre los codos.",
  },
  Standing_Military_Press: {
    title: "Press militar de pie con barra",
    instructions:
      "De pie con la barra apoyada en los hombros anteriores, glúteos y abdomen apretados, empujá la barra en línea recta sobre la cabeza metiendo ligeramente la cabeza al pasar la barra.",
    cues: "No hiperextiendas la lumbar; apretá glúteos durante el empuje.",
  },
  Dumbbell_Shoulder_Press: {
    title: "Press de hombros con mancuernas",
    instructions:
      "De pie o sentado con mancuernas a la altura de los hombros y codos ligeramente adelantados, empujá hacia arriba hasta extender brazos y descendé controlado.",
    cues: "Mantené las costillas abajo y el core firme.",
  },
  Arnold_Dumbbell_Press: {
    title: "Press Arnold con mancuernas",
    instructions:
      "Comenzá con las mancuernas frente a los hombros y palmas mirando hacia vos. Al empujar hacia arriba, rotá las muñecas hasta terminar con palmas al frente; invertí el giro al bajar.",
    cues: "Movimiento fluido sin encoger los hombros.",
  },
  Side_Lateral_Raise: {
    title: "Elevaciones laterales con mancuernas",
    instructions:
      "De pie con mancuernas a los costados y codos ligeramente flexionados, elevá los brazos hacia los lados hasta la altura de los hombros y bajá lentamente resistiendo la gravedad.",
    cues: "Evitá balancear el torso o encoger los trapecios.",
  },
  Band_Pull_Apart: {
    title: "Separaciones con banda elástica (escápulas)",
    instructions:
      "Sostené una banda elástica al frente con brazos extendidos a la altura del pecho. Separá las manos abriendo los brazos hasta tocar el pecho con la banda juntando las escápulas.",
    cues: "Hombros bajos y control lento al regresar.",
  },
  External_Rotation_with_Band: {
    title: "Rotación externa de hombro con banda",
    instructions:
      "Con el codo pegado al costado flexionado a 90° y la banda fijada al lado contrario, rotá el antebrazo hacia afuera manteniendo el codo inmóvil junto al torso y regresá en control.",
    cues: "Excelente para estabilidad y salud del manguito rotador.",
  },
  Internal_Rotation_with_Band: {
    title: "Rotación interna de hombro con banda",
    instructions:
      "Con el codo pegado al costado flexionado a 90° y la banda fijada del mismo lado, rotá el antebrazo hacia el abdomen sin separar el codo del cuerpo y volvé lento.",
    cues: "Priorizá tensión constante y rango limpio sin compensar con el hombro.",
  },
  Lateral_Band_Walk: {
    title: "Caminata lateral con banda elástica (glúteo medio)",
    instructions:
      "Colocá una minibanda alrededor de tobillos o rodillas, adoptá una media sentadilla atlética y da pasos laterales controlados manteniendo tensión constante sin juntar completamente los pies.",
    cues: "Puntas de pies hacia adelante; evitá balancear el torso.",
  },
  Monster_Walk: {
    title: "Caminata frontal con banda elástica",
    instructions:
      "Con minibanda en tobillos o rodillas y cadera en posición atlética, avanzá en pasos diagonales cortos manteniendo las rodillas empujando suavemente hacia afuera.",
    cues: "Mantené la altura de la cadera estable en cada paso.",
  },
  Dumbbell_Bicep_Curl: {
    title: "Curl de bíceps con mancuernas",
    instructions:
      "De pie con mancuernas a los lados y codos pegados al torso, flexioná los codos elevando las pesas con palmas hacia arriba y descendé de manera controlada.",
    cues: "Sin balanceo de espalda; codos fijos.",
  },
  Hammer_Curls: {
    title: "Curl martillo con mancuernas",
    instructions:
      "Con agarre neutro (palmas enfrentadas entre sí), flexioná los codos elevando las mancuernas hacia los hombros y bajá lentamente hasta extensión completa.",
    cues: "Muñecas firmes y codos pegados a los costados.",
  },
  "Dips_-_Triceps_Version": {
    title: "Fondos en paralelas",
    instructions:
      "Sostenete sobre barras paralelas con torso casi vertical, descendé flexionando codos hacia atrás hasta que el hombro quede cerca de la línea del codo y empujá arriba.",
    cues: "Hombros estables y lejos de las orejas al bajar.",
  },
  Standing_Dumbbell_Triceps_Extension: {
    title: "Extensión de tríceps sobre cabeza con mancuerna",
    instructions:
      "Sostené una mancuerna sobre la cabeza con codos apuntando al frente, bajá la pesa detrás de la nuca flexionando solo los codos y extendé de nuevo hacia arriba.",
    cues: "Abdomen firme para no arquear la espalda baja.",
  },
  Medicine_Ball_Chest_Pass: {
    title: "Pase explosivo de pecho con balón medicinal",
    instructions:
      "De frente a una pared sólida con balón al pecho en posición atlética, extendé brazos y transferí el peso del cuerpo lanzando el balón con máxima velocidad y recibilo amortiguando.",
    cues: "Empujá desde las piernas y la cadera, no solo desde los brazos.",
  },
  Overhead_Slam: {
    title: "Lanzamiento explosivo al suelo (Med Ball Slam)",
    instructions:
      "Elevá el balón medicinal por encima de la cabeza extendiendo todo el cuerpo y lanzalo contra el suelo con máxima potencia flexionando cadera y activando el abdomen.",
    cues: "Mantené la espalda neutra al recoger el balón.",
  },
  Standing_Calf_Raises: {
    title: "Elevación de talones de pie",
    instructions:
      "Apoyá el antepié en un escalón o suelo, elevá los talones al máximo haciendo una pausa arriba y descendé lentamente estirando los gemelos.",
    cues: "Subí cargando sobre el dedo gordo del pie para máxima activación.",
  },
  Inchworm: {
    title: "Caminata de oruga (movilidad cadena posterior)",
    instructions:
      "De pie, incliná el torso para apoyar las manos en el suelo, caminá con las manos hasta plancha alta y luego caminá con los pies hacia las manos manteniendo rodillas lo más extendidas posible.",
    cues: "Movimiento fluido ideal para entrada en calor general.",
  },
  "World's_Greatest_Stretch": {
    title: "Estiramiento dinámico integral (World's Greatest)",
    instructions:
      "Desde zancada profunda con la mano contraria apoyada en el suelo, llevá el codo interno hacia el tobillo y luego rotá ese brazo hacia el techo abriendo el pecho.",
    cues: "Seguí la mano con la mirada durante la rotación torácica.",
  },
  "90_90_Hamstring": {
    title: "Movilidad de isquiotibiales 90/90",
    instructions:
      "Acostado boca arriba, sostené un muslo con cadera a 90° y extendé lentamente la rodilla hasta sentir estiramiento controlado en la parte posterior del muslo; flexioná y repetí.",
    cues: "Mantené la pierna contraria apoyada y estable en el suelo.",
  },
  Hip_Circles_prone: {
    title: "Movilidad articular de cadera",
    instructions:
      "En cuadrupedia con columna neutra y abdomen activo, realizá círculos amplios y lentos con una rodilla explorando todo el rango articular de la cadera sin mover la zona lumbar.",
    cues: "Círculos lentos y controlados; evitá compensar doblando los codos.",
  },
  Groin_and_Back_Stretch: {
    title: "Movilidad de aductores y espalda baja",
    instructions:
      "Sentado con piernas separadas cómodamente y espalda larga, incliná el torso suavemente hacia adelante desde la cadera respirando profundo para relajar aductores y zona lumbar.",
    cues: "Respirá lento sin forzar rebotes.",
  },
  Ankle_Circles: {
    title: "Movilidad articular de tobillo",
    instructions:
      "Elevá ligeramente un pie del suelo y dibujá círculos amplios y lentos con la punta del pie en ambos sentidos manteniendo la tibia quieta.",
    cues: "Buscá máxima amplitud controlada en todo el círculo.",
  },
  Shoulder_Stretch: {
    title: "Movilidad de hombro",
    instructions:
      "Llevá un brazo cruzado frente al pecho y asistí suavemente con la mano contraria manteniendo el hombro relajado y bajo, o realizá círculos articulares amplios controlados.",
    cues: "Sin dolor articular; mantené el cuello relajado.",
  },
  Cat_Stretch: {
    title: "Movilidad torácica gato-camello",
    instructions:
      "En cuadrupedia, redondeá lentamente toda la espalda llevando el mentón al pecho al exhalar y luego arqueá suavemente abriendo el pecho al inhalar.",
    cues: "Enfocá el movimiento vértebra por vértebra en la zona dorsal.",
  },
};

async function main() {
  console.log("Sincronizando catálogo en español con imágenes reales...");
  const res = await fetch(FREE_EX_DB_JSON);
  if (!res.ok) {
    throw new Error(`No se pudo descargar free-exercise-db: ${res.status}`);
  }
  const all = await res.json();
  const byId = new Map(all.map((e) => [e.id, e]));

  let created = 0;
  let updated = 0;

  for (const [rawId, meta] of Object.entries(CURATED_FREE_DB_SPANISH)) {
    const raw = byId.get(rawId);
    if (!raw) continue;
    const eq = String(raw.equipment || "body only").toLowerCase();
    if (!ALLOWED_EQUIPMENT.has(eq)) continue;
    if (!Array.isArray(raw.images) || raw.images.length === 0) continue;

    const extId = `freedb_${raw.id.toLowerCase()}`;
    const imageUrl = `${FREE_EX_IMG_BASE}${raw.images[0]}`;
    const docRef = db.collection("exercises").doc(extId);
    const snap = await docRef.get();

    if (snap.exists) {
      await docRef.update({
        name: meta.title,
        instructions: meta.instructions,
        technicalCues: meta.cues,
        fallbackMediaUrl: imageUrl,
        updatedAt: nowIso,
      });
      updated += 1;
      continue;
    }

    const mappedEq = EQUIPMENT_MAP[eq] || "peso_corporal";
    const primaryRaw = String(raw.primaryMuscles?.[0] || "").toLowerCase();
    const primaryMuscle = MUSCLE_MAP[primaryRaw] || "cuerpo_completo";
    const secondaryMuscles = (raw.secondaryMuscles || [])
      .map((m) => MUSCLE_MAP[String(m).toLowerCase()])
      .filter((m) => m && m !== primaryMuscle);

    const catRaw = String(raw.category || "strength").toLowerCase();
    const category =
      catRaw === "stretching"
        ? "movilidad"
        : catRaw === "plyometrics"
        ? "funcional"
        : catRaw === "cardio"
        ? "cardio"
        : "fuerza";

    const defaultMetricType =
      category === "movilidad" || /plank|bridge|isom/i.test(raw.name)
        ? "time"
        : mappedEq === "peso_corporal"
        ? "reps_only"
        : "weight_reps";

    await docRef.set({
      id: extId,
      scope: "global",
      ownerCoachId: null,
      clonedFromId: null,
      archived: false,
      name: meta.title,
      aliases: [raw.name],
      primaryMuscle,
      secondaryMuscles: Array.from(new Set(secondaryMuscles)),
      equipment: [mappedEq],
      movementPattern:
        category === "movilidad"
          ? "movilidad"
          : catRaw === "plyometrics"
          ? "pliometria"
          : null,
      category,
      defaultMetricType,
      difficulty: DIFFICULTY_MAP[raw.level] || "intermedio",
      unilateral: /single|one-arm|unilateral|lunge|step/i.test(raw.name),
      instructions: meta.instructions,
      technicalCues: meta.cues,
      youtubeUrl: null,
      youtubeVideoId: null,
      youtubeStartSec: null,
      youtubeEndSec: null,
      fallbackMediaUrl: imageUrl,
      alternativeExerciseIds: [],
      source: "curated_seed",
      externalSourceId: extId,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    created += 1;
  }

  console.log(
    `Sincronización finalizada: ${updated} actualizados a español completo, ${created} creados.`
  );
}

main().catch((err) => {
  console.error("Error en seed-exercises:", err);
  process.exit(1);
});
