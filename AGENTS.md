<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Reglas de diseño UI (Diego Fit)

- **Sin eyebrows con punto verde sobre títulos**: No agregar etiquetas descriptivas con un punto verde/accent (`• SUBTÍTULO`) encima de los títulos principales de páginas, modales, drawers o secciones. Dejar únicamente el título limpio.
- **Sin modales o paneles laterales innecesarios en flujos de planificación**: Integrar la edición y planificación en línea dentro de la vista principal siempre que sea posible.
