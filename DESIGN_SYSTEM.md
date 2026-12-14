# DESIGN_SYSTEM.md — Sistema de Diseño y Branding Dinámico

> **Referencia estética:** Inspirado en la claridad atlética y contraste de **Ladder**, depurado de elementos sociales y adaptado a un tono **sobrio, técnico y de rendimiento deportivo integral**.

---

## 1. Filosofía Visual y Tono de Voz

- **Identidad:** Rendimiento atlético limpio. Evita clichés de fisicoculturismo y se enfoca en precisión, claridad de carga y lectura instantánea en gimnasio o cancha.
- **Tono de microcopy:** Sobrio, directo y técnico en español.
  - ✅ *"Sesión programada"*, *"Registrar serie"*, *"Descanso activo"*, *"Confirmar cierre de sesión"*, *"Sin sesiones asignadas esta semana"*.
  - ❌ Exclamaciones excesivas, jerga informal o gamificación social (*"¡Eres un crack!"*, *"23.340 personas completaron esto"*).
- **Soporte *White-Label*:** Cada entrenador (`coach` o `master`) define su nombre de marca, logo y color acento principal. Sus alumnos heredan automáticamente ese tema al iniciar sesión.

---

## 2. Sistema de Color y Motor de Paleta Dinámica

### Tema por defecto (Volt Lime + Negro Carbón)
| Token CSS | Modo Oscuro (Por defecto) | Modo Claro (Accesibilidad) | Uso |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#09090B` | `#F6F7F8` | Fondo principal de la app |
| `--bg-surface` | `#121216` | `#FFFFFF` | Tarjetas, modales, paneles |
| `--bg-surface-elevated` | `#1A1A20` | `#EEF0F3` | Superficies secundarias, inputs, chips |
| `--bg-glass` | `rgba(18, 18, 22, 0.78)` | `rgba(255, 255, 255, 0.85)` | Dock flotante y overlays (`backdrop-blur-md`) |
| `--border-subtle` | `rgba(255, 255, 255, 0.08)` | `rgba(9, 9, 11, 0.09)` | Bordes de tarjetas y divisores |
| `--border-strong` | `rgba(255, 255, 255, 0.16)` | `rgba(9, 9, 11, 0.18)` | Inputs activos y contenedores clave |
| `--text-primary` | `#FAFAFA` | `#09090B` | Títulos, valores de peso/reps |
| `--text-secondary` | `#A1A1AA` | `#52525B` | Subtítulos, etiquetas técnicas |
| `--text-muted` | `#71717A` | `#71717A` | Metadatos secundarios, días inactivos |
| `--brand-accent` | `#D4FF00` *(Volt Lime)* | `#4D7C0F` *(ajustado por contraste)* | CTA principal, anillos completados, progreso |
| `--brand-accent-fg` | `#09090B` | `#FFFFFF` | Texto sobre botones acento (calculado WCAG AA) |
| `--brand-complementary` | `#7C3AED` *(calculado a +180°/split)* | `#6D28D9` | Indicadores secundarios, gráficos comparativos, pizarra |

### Semánticos fijos (no dependen del color de marca)
- **Éxito / Completado:** `--status-success` (`#22C55E` en oscuro / `#15803D` en claro)
- **Alerta / Pago próximo / En vivo:** `--status-warning` (`#F59E0B` en oscuro / `#B45309` en claro)
- **Error / Vencido / No completada:** `--status-danger` (`#EF4444` en oscuro / `#B91C1C` en claro)
- **Información / Táctica:** `--status-info` (`#38BDF8` en oscuro / `#0369A1` en claro)

### Motor de Teoría del Color (Acento Dinámico por Coach)
Cuando un entrenador elige cualquier color hexadecimal `H` en su perfil:
1. **Conversión a HSL / OKLCH:** Se extrae matiz (`hue`), saturación y luminosidad.
2. **Escala derivada:**
   - `--brand-accent`: color principal calibrado (en modo claro se oscurece automáticamente la luminosidad si es demasiado brillante —como el Volt Lime o el amarillo— para garantizar contraste mínimo **4.5:1** sobre fondo blanco).
   - `--brand-accent-soft`: mismo matiz con opacidad `12%`–`16%` para fondos de badges y selecciones.
   - `--brand-accent-border`: mismo matiz con opacidad `35%` para anillos y bordes activos.
   - `--brand-accent-fg`: cálculo automático de luminancia relativa WCAG (`#09090B` si luminancia > 0.42, `#FAFAFA` si ≤ 0.42).
3. **Color complementario armónico:**
   - Se calcula un complementario dividido (*split-complementary* a `hue + 165°` con saturación controlada) para `--brand-complementary`, evitando choques visuales estridentes y sirviendo para series secundarias en gráficos de progreso o equipo B en la pizarra táctica.
4. **Botón de restauración inmediata:** *"Restaurar tema por defecto"* vuelve instantáneamente a `#D4FF00` (Volt Lime) + `#09090B` (Negro Carbón).

---

## 3. Tipografía

| Rol | Familia recomendada (`next/font/google`) | Peso y estilo | Reglas |
| :--- | :--- | :--- | :--- |
| **Display / Títulos de sesión y bloques** | **Syne** o **Barlow Condensed** / **Space Grotesk** (`--font-display`) | `700–800`, `uppercase`, `tracking-tight` | Alto impacto deportivo para títulos de rutinas (`FUERZA + AGILIDAD`, `PRE / ENTRENO / POST`) |
| **UI / Lectura general** | **Inter** o **Geist** (`--font-sans`) | `400`, `500`, `600` | Máxima legibilidad en listas, formularios y tablas de PC |
| **Datos numéricos / Cronómetros** | **Geist Mono** / `tabular-nums` (`--font-mono`) | `500`, `600`, `font-variant-numeric: tabular-nums` | Obligatorio en pesos (`60.0 kg`), repeticiones, RPE y relojes para evitar saltos horizontales |

### Escala tipográfica base
- **Hero título sesión:** `24px–32px` (`leading-none`, uppercase, extrabold)
- **Título de pantalla / sección:** `20px–24px` (`font-bold`)
- **Título de bloque (`PRE`, `ENTRENO`, `POST`):** `14px–16px` (`uppercase`, `tracking-wider`, `font-bold`)
- **Texto principal / ejercicio:** `15px–16px` (`font-medium`)
- **Etiquetas y metadatos:** `12px–13px` (nunca bajar de `12px` por accesibilidad)

---

## 4. Espaciado, Radios y Elevación

- **Escala de espaciado:** Base de `4px` (`4, 8, 12, 16, 20, 24, 32, 40`).
- **Radios de borde:**
  - *Hero cards* de entrenamiento: `24px` (`rounded-3xl`)
  - Tarjetas estándar y modales: `16px` (`rounded-2xl`)
  - Botones primarios / CTA móvil: `9999px` (`rounded-full`, estilo pill de Ladder)
  - Inputs y botones de panel admin PC: `10px–12px` (`rounded-xl`)
  - Chips y badges técnicos: `9999px` (`rounded-full`) con borde `1px solid var(--border-subtle)`
- **Áreas táctiles móviles:** Mínimo `44×44px` en todos los controles de entrenamiento (checks de series, botones `-15s / +15s`, selector de día, dock inferior).

---

## 5. Reglas de Estética Editorial (Anti-"Vibe Coded") y Componentes Clave

Para mantener una estética limpia, técnica y profesional (sin el aspecto genérico de plantillas con exceso de bordes y colores):
- **Etiquetas tipográficas en lugar de píldoras genéricas:** Usar encabezados *eyebrow* en mayúsculas con un punto discreto de color (`• FUERZA · PESOS LIBRES`) en lugar de encerrar metadatos en cápsulas/píldoras con borde.
- **Sin recuadros anidados dentro de tarjetas:** El desglose de bloques (`PRE / ENTRENO / POST`) usa una franja horizontal limpia separada por líneas finas (`divide-x`), nunca tarjetas dentro de tarjetas.
- **Franja de telemetría en lugar de KPIs arcoíris:** En el dashboard del coach, los indicadores principales se presentan en una barra horizontal unificada con divisores finos y números monocromáticos (`tabular-nums`, sin saltos de línea), con un punto sutil de color como único indicador.
- **Sin banners de alerta invasivos en pestañas ni en encabezados:** Estados como *"En vivo (presencial)"* o alertas pendientes se muestran mediante un punto de estado minimalista y texto discreto en el encabezado, nunca con cajas translúcidas llamativas ni contadores de alerta en las pestañas de navegación.

### Componentes principales
1. **Barra semanal `Lun–Dom` con anillos de cumplimiento:**
   - 7 columnas compactas en la parte superior de `/hoy` (en móvil y PC).
   - Estados visuales: completado (relleno `--brand-accent`), hoy (borde `--brand-accent`), futuro (neutro seleccionable), no completada (anillo sutil de error), descanso (anillo discontinuo).
2. **Tarjeta de sesión (tarjetas apiladas):**
   - Borde redondeado `16px–20px`, *eyebrow* tipográfico, título display en mayúsculas, franja horizontal `Pre / Entreno / Post` con divisores finos y CTA pill en `--brand-accent`.
3. **Dock de navegación flotante (móvil alumno) + Sidebar limpia (PC alumno y coach):**
   - Móvil alumno: 4 ítems (`Hoy`, `Historial`, `Progreso`, `Perfil`) con `backdrop-blur-md` y `safe-area-inset-bottom`.
   - **PC alumno:** Vista dedicada de 2 columnas (barra lateral limpia + semana actual + tarjetas de sesiones y resumen de ejercicios lado a lado).
4. **Doble vista durante el entrenamiento (funcionalidad idéntica en ambas):**
   - Selector superior limpio entre **Ejercicio actual** (enfoque paso a paso) y **Rutina completa** (vista general de todos los bloques y ejercicios).
   - En **ambas vistas** el alumno puede registrar pesos/reps reales, tildar series y usar la misma barra inferior persistente de **temporizador de descanso** (`-15s / +15s / Saltar`).
5. **Calendario Mensual de Historial y Pizarra Táctica de Cancha:**
   - Calendario mensual con anillos finos en `--brand-accent`.
   - Pizarra táctica SVG en tonos sobrios con piezas en `--brand-accent` y `--brand-complementary`, pasos y animación fluida.

---

## 6. Reglas de Densidad: Móvil vs. PC

| Dimensión | Móvil (Alumno + Coach presencial) | PC (Panel Admin del Coach / Master) |
| :--- | :--- | :--- |
| **Navegación** | Dock flotante inferior (4 ítems) + header limpio | Sidebar lateral fija (`240px`, colapsable) + barra superior con buscador y selector de tema |
| **Densidad** | Baja–media, foco en 1 acción por pantalla, padding `16px–20px` | Media–alta, tablas paginadas, vista dividida (planificador semanal + panel lateral drag & drop de biblioteca/plantillas) |
| **Interacción principal** | Pulgar (botones pill grandes, controles rápidos `±`) | Mouse + teclado (drag & drop `@dnd-kit/core`, edición inline de series, duplicado rápido de semanas) |
| **Accesibilidad** | Contraste mínimo WCAG AA (`4.5:1`), `prefers-reduced-motion`, foco visible con `ring-2` en `--brand-accent`, soporte completo de Modo Claro | Igual + navegación completa por teclado y estados de foco claros |
