# Reporte de Pruebas y Auditoría (TEST_REPORT.md)

Este archivo conserva evidencia real y reproducible de cada comando de verificación ejecutado por fase. Nunca se documenta una prueba que no haya sido ejecutada y verificada en consola.

---

## PR-F (Lanzamiento `v1.2.0`) — Rediseño «Club Moderno», capturas actualizadas y mejora SEO en español (TDD estricto)

- **Fecha de ejecución:** 2026-12-14
- **Rama / PR:** `feat/pr-f-landing-redesign-v1-2` → `main`
- **Ciclo TDD (Rojo → Verde):**
  - **Rojo (`27876a9`):** actualización de `tests/infrastructure/release-readiness.test.ts` y `tests/e2e/landing-and-seo.spec.ts` para exigir `v1.2.0` sincronizada en manifiestos/pies de página, nuevo H1 y copy del hero (`Crea y organiza torneos de dominó` / `método suizo o clasificatoria` en ES; `Create & Organize Domino Tournaments` / `Swiss System or knockout tournaments` en EN), títulos transaccionales en buscadores, showcase interactivo (`[data-showcase-tab]`), metadatos `v1.2.0` en `app/index.html` y `0px` de desbordamiento en móvil (`390px`) tanto en modo oscuro como claro (`2/5` pruebas fallando en `release-readiness.test.ts` antes de implementar).
  - **Verde:** rediseño visual **«Club Moderno»** en `src/marketing/landing.css` (aislado bajo `body.club-landing`, `3.46 kB` gzip) + controlador ligero (`initScrolledHeader` + `initShowcaseTabs` en `src/marketing/landing.ts`, `1.30 kB` gzip), renovación de las `10` capturas reales de la app (`public/screenshots/` y `public/screenshots/es/`), optimización SEO en español en `index.html`, `guia/index.html` (enlace interno natural), `app/index.html`, `vite.config.ts` y `public/sitemap.xml`, manteniendo intactos todos los ganchos PWA/GA4/consentimiento/tema y sincronizando la versión **`1.2.0`** con `npm run version:set -- 1.2.0`.
- **Verificación completa final:**
  - `npx tsc --noEmit`: **APROBADO** (`0` errores).
  - `npm test`: **42/42 archivos, 217/217 pruebas aprobadas**.
  - `npm run simulate:matrix -- --seeds 1,2,3`: **63 torneos simulados, 0 violaciones de restricciones**.
  - `npm run audit:scale`:
    - Individual Suizo (`8–200`): **0 compañeros repetidos**, `maxCycleMs <= 2.9 ms` (`totalMs <= 13.4 ms`, `standingsMs <= 0.48 ms`).
    - Parejas fijas suizo (`10–100` parejas): **0 rivales repetidos**, `maxCycleMs <= 22.8 ms`, `totalMs <= 98.2 ms`.
    - PDF Hojas de Mesa (`160` jugadores = `40` hojas en `37.9 ms`; `200` jugadores = `50` hojas en `35.8 ms`).
  - `npm run build`: **APROBADO** (`tsc --noEmit && vite build`, `landing-*.css` `3.46 kB` gzip + `landing-*.js` `1.30 kB` gzip, PWA `generateSW`, `29` entradas precacheadas).
  - `npm run test:e2e`: **50 aprobadas, 4 omitidas, 0 fallidas** en Chromium desktop y mobile (incluye `tests/e2e/landing-and-seo.spec.ts` verificando pestañas del showcase y `0px` de desbordamiento a `390px` en oscuro y claro; las 4 omitidas corresponden a `tests/e2e/pro-licensing.spec.ts` por `PRO_MONETIZATION_ENABLED = false`).
  - `cargo test` (`src-tauri`): sin cambios de código Rust; versión `1.2.0` verificada en el job `rust-sqlite-tests` (`windows-latest`) de GitHub Actions.

---

## PR-E (Fase 4) — Posicionamiento SEO bilingüe del Método suizo en landings y guías (TDD estricto)

- **Fecha de ejecución:** 2026-12-14
- **Rama / PR:** `feat/pr-e-swiss-seo-and-guides` → `main`
- **Ciclo TDD (Rojo → Verde):**
  - **Rojo (`3706ffd`):** actualización de `tests/infrastructure/release-readiness.test.ts` y `tests/e2e/landing-and-seo.spec.ts` para exigir títulos, meta descripciones, sección explicativa *«¿Qué es el método suizo en dominó?»*, cobertura Individual (compañeros rotativos sin repetir) y Por parejas, escala hasta `200+` jugadores, hojas de mesa imprimibles opcionales y guías ES/EN (`1/5` pruebas fallando en `release-readiness.test.ts` antes de editar HTML).
  - **Verde:** actualización SEO bilingüe en `index.html`, `en/index.html`, `guia/index.html` y `en/guide/index.html` (H1, meta tags, Open Graph, Twitter Cards, datos estructurados `SoftwareApplication` y `FAQPage`, sección explicativa `#que-es-metodo-suizo` / `#what-is-swiss-system`, 4 tarjetas de modalidades realmente implementadas, distinción Jornada vs Turno físico y hojas de mesa A4 opcionales, conservando URLs, `canonical`, `hreflang`, verificación Search Console y sin afirmar certificación federativa ni funciones pendientes).
- **Verificación completa final:**
  - `npm run typecheck`: **APROBADO** (`0` errores).
  - `npm test`: **42/42 archivos, 217/217 pruebas aprobadas** (incluye `tests/infrastructure/release-readiness.test.ts`).
  - `npm run simulate:matrix -- --seeds 1,2,3`: **63 torneos simulados, 0 violaciones de restricciones**.
  - `npm run build`: **APROBADO** (`tsc --noEmit && vite build`, PWA `generateSW`, `28` entradas precacheadas).
  - `npm run test:e2e`: **50 aprobadas, 4 omitidas, 0 fallidas** en Chromium desktop y mobile (incluye `tests/e2e/landing-and-seo.spec.ts` con `0px` de desbordamiento y cero errores de consola; las 4 omitidas corresponden a `tests/e2e/pro-licensing.spec.ts` por `PRO_MONETIZATION_ENABLED = false`).
  - `cargo test` (`src-tauri`): sin cambios en Rust; se verifica en el job `rust-sqlite-tests` (`windows-latest`) de GitHub Actions.

---

## PR-D (Fase 3) — Hojas de mesa imprimibles opcionales y listado general de asignaciones (TDD estricto)

- **Fecha de ejecución:** 2026-12-14
- **Rama / PR:** `feat/pr-d-table-sheets-and-assignments` → `main`
- **Ciclo TDD (Rojo → Verde):**
  - **Rojo (`fd3b684`):** `tests/core/table-assignments.test.ts`, `tests/infrastructure/table-sheets-pdf.test.ts`, `tests/ui/table-assignments-ui.test.tsx` y `tests/e2e/table-sheets-and-assignments.spec.ts` (`13/13` pruebas Vitest fallando antes de implementar).
  - **Verde:** módulo puro `table-assignments.ts` (`formatPlayerSeatCode` `12A`/`24B` temporal por mesa, estadísticas estrictamente previas a la jornada sin filtrar resultados parciales o de turnos de la misma jornada, alcance `Turno actual` vs `Jornada completa` sin duplicar descansos, y búsqueda normalizada por nombre, `#número`, código corto, mesa y turno), exportadores A4 offline (`generateTableSheetsPdf`, `downloadTableSheetsPdf`, `generateAssignmentsListPdf`, `downloadAssignmentsListPdf`) en `pdf-exporter.ts`, eventos `table_sheets`/`assignments_list` en `analytics.ts`, `AssignmentsModal.tsx` y botón secundario `Ver asignaciones` + códigos de asiento en `ActiveTournamentScreen.tsx` y `ProjectionView.tsx`.
- **Verificación completa final:**
  - `npm run typecheck`: **APROBADO** (`0` errores).
  - `npm test`: **42/42 archivos, 217/217 pruebas aprobadas** (incluyendo hojas exactas A4 sin páginas vacías para `20`→`5`, `24`→`6`, `30`→`7`, `160`→`40` y `200`→`50` jugadores).
  - `npm run simulate:matrix -- --seeds 1,2,3`: **63 torneos simulados, 0 violaciones de restricciones**.
  - `npm run audit:scale`:
    - PDF Hojas de Mesa (`160` jugadores = **`40` hojas**, `380.8 KB` en **`37.9 ms`**; `200` jugadores = **`50` hojas**, `475.5 KB` en **`36.1 ms`**).
    - Individual Suizo (`8–200`): **0 compañeros repetidos**, `maxCycleMs <= 2.9 ms` (`totalMs <= 13.3 ms`).
    - Parejas fijas suizo (`10–100` parejas): **0 rivales repetidos**, `maxCycleMs <= 22.7 ms`, `totalMs <= 97.8 ms`.
  - `npm run build`: **APROBADO** (`tsc --noEmit && vite build`, PWA `generateSW`, `28` entradas precacheadas).
  - `npm run test:e2e`: **50 aprobadas, 4 omitidas, 0 fallidas** en Chromium desktop y mobile (incluye `tests/e2e/table-sheets-and-assignments.spec.ts`; las 4 omitidas corresponden a `tests/e2e/pro-licensing.spec.ts` por `PRO_MONETIZATION_ENABLED = false`).
  - `cargo test` (`src-tauri`): sin cambios en Rust; se verifica en el job `rust-sqlite-tests` (`windows-latest`) de GitHub Actions.

---

## PR-C (Fase 2) — Método suizo Individual (Compañeros rotativos) (TDD estricto)

- **Fecha de ejecución:** 2026-12-14
- **Rama / PR:** `feat/pr-c-individual-swiss` → `main`
- **Ciclo TDD (Rojo → Verde):**
  - **Rojo (`0682596`):** `tests/core/individual-swiss.test.ts`, `tests/application/individual-swiss-service.test.ts`, `tests/ui/individual-swiss-ui.test.tsx`, `tests/e2e/individual-swiss.spec.ts` y alineación de selector a 2 formatos en pruebas existentes (`11/12` pruebas nuevas fallando antes de implementar).
  - **Verde:** motor progresivo `individual-swiss-scheduler.ts` (`Blossom` + lookahead sin repetir compañeros y permitiendo repetir rivales; clasificación individual sin Buchholz con desempates `Puntos > Dif. tantos > PF > Victorias > Empate compartido` y descansos rotativos `+1 pt` solo en Turno 1), servicio (`TournamentService`), migración SQLite v2 (`src-tauri/migrations/002_individual_swiss_format.sql` + 2 pruebas Rust en `src-tauri/src/db/mod.rs`), selector limpio de 2 formatos en `PreviewScreen` (retirando `Por rondas` de UI con compatibilidad histórica), reglamento congelado y PDF/tarjeta compartible.
- **Verificación completa final:**
  - `npm run typecheck`: **APROBADO** (`0` errores).
  - `npm test`: **39/39 archivos, 204/204 pruebas aprobadas**.
  - `npm run simulate:matrix -- --seeds 1,2,3`: **63 torneos simulados, 0 violaciones de restricciones**.
  - `npm run audit:scale`:
    - Individual Suizo (`8–200` jugadores, incl. `30` jugadores con `4` mesas, `160` jugadores con `20` mesas y `200` jugadores en `6` y `7` jornadas): **0 compañeros repetidos**, `maxByes <= 1`, `maxCycleMs <= 3.6 ms` (`totalMs <= 14.2 ms` en `200`p × `6`j / `13.3 ms` en `200`p × `7`j), `standingsMs <= 0.30 ms`.
    - Individual Clásico (`8–200` jugadores): **0 violaciones**.
    - Parejas fijas suizo (`10–100` parejas): **0 rivales repetidos**, `maxByes <= 1`, `maxCycleMs <= 22.5 ms`, `totalMs <= 98.1 ms`, `standingsMs <= 0.20 ms`, JSON máx. `97.1 KB`.
  - `npm run build`: **APROBADO** (`tsc --noEmit && vite build`, PWA `generateSW`, `28` entradas precacheadas).
  - `npm run test:e2e`: **48 aprobadas, 4 omitidas, 0 fallidas** en Chromium desktop y mobile (incluye `tests/e2e/individual-swiss.spec.ts`; las 4 omitidas corresponden a `tests/e2e/pro-licensing.spec.ts` por `PRO_MONETIZATION_ENABLED = false`).
  - `cargo test` (`src-tauri`): no disponible en máquina local (sin `cargo`); se verifica en el job `rust-sqlite-tests` (`windows-latest`) de GitHub Actions.

---

## PR-B (Fase 1) — Auditoría de escala hasta 200 participantes / 100 parejas, selector libre de mesas, claridad Jornada/Turno y buscador de lista (TDD estricto)

- **Fecha de ejecución:** 2026-12-14
- **Rama / PR:** `feat/pr-b-capacity-tables-and-shifts` → `main`
- **Ciclo TDD (Rojo → Verde):**
  - **Rojo (`b5a5eb0`):** `tests/core/scale-capacity.test.ts` y `tests/ui/capacity-tables-and-shifts-ui.test.tsx` (6/9 pruebas fallando antes de implementar por límite máximo `100` de mesas, selector fijo `[1,2,3,4,6,8]`, encabezado `Ronda X de Y` en turnos por parejas, ausencia de `stageName` en estadísticas y falta de buscador en listas grandes).
  - **Verde:** validación hasta `500` mesas físicas en `validation.ts`, `stageName` en `tournament-stats.ts`, helpers `resolveRoundCycleMeta`/`formatCycleTurnProgress`/`formatActiveRoundProgress` en `domain-labels.ts`, selector libre (`Sin límite` / `Límite personalizado`) con conteo de turnos por jornada en `PreviewScreen`, etiquetas claras `Jornada X de Y — Turno A de B` / `Round X of Y — Turn A of B` en cabecera, proyección, auditoría, resumen y PDF, buscador por nombre o `#número` en `RegistrationScreen` (8+ parejas / 10+ jugadores) y subcomando `npm run audit:scale` en `src/cli/simulate.ts`.
- **Verificación completa final:**
  - `npm run typecheck`: **APROBADO** (0 errores).
  - `npm test`: **36/36 archivos, 192/192 pruebas aprobadas**.
  - `npm run simulate:matrix -- --seeds 1,2,3`: **63 torneos simulados, 0 violaciones de restricciones**.
  - `npm run audit:scale`:
    - Individual (`8–200` jugadores): **0 violaciones**, `123.1 ms` para `200` jugadores × `7` rondas (`50` mesas; máx. `143.1 ms` en `40` jugadores × `7` rondas).
    - Parejas fijas suizo (`10–100` parejas, `6` y `7` jornadas, mesas ilimitadas y límite de `20` mesas): **0 rivales repetidos**, `maxByes <= 1` (`99` parejas), `maxCycleMs <= 20.6 ms`, `totalMs <= 89.2 ms`, `standingsMs <= 0.19 ms`, JSON de rondas `92.2 KB` (`100` parejas × `7` jornadas sin límite) / máx. `97.1 KB` (`99` parejas × `7` jornadas en `21` turnos).
  - `npm run build`: **APROBADO** (`tsc --noEmit && vite build`, PWA `generateSW`, `28` entradas precacheadas).
  - `npm run test:e2e`: **46 aprobadas, 4 omitidas, 0 fallidas** en Chromium desktop y mobile (incluye `fixed-pairs.spec.ts` y `fixed-pairs-swiss.spec.ts` actualizados; las 4 omitidas corresponden a `tests/e2e/pro-licensing.spec.ts` por `PRO_MONETIZATION_ENABLED = false`).
  - `cargo test` (`src-tauri`): sin cambios en Rust; se verifica en el job `rust-sqlite-tests` (`windows-latest`) de GitHub Actions.

---

## PR-A — Formato arriba, unicidad de nombres activos/borrador y SEO Suizo por parejas (TDD estricto)

- **Fecha de ejecución:** 2026-12-14
- **Rama / PR:** `feat/pr-a-seo-swiss-and-ux` → `main`
- **Ciclo TDD (Rojo → Verde):**
  - **Rojo (`f80865d`):** `tests/application/tournament-name-uniqueness.test.ts`, `tests/ui/fixed-pairs-swiss-ui.test.tsx`, `tests/infrastructure/release-readiness.test.ts` y `tests/e2e/landing-and-seo.spec.ts` (4 fallas esperadas en Vitest antes de implementar).
  - **Verde:** validación de nombres duplicados solo contra torneos `draft`/`ready`/`in_progress` en `TournamentService` y `HomeScreen` (ES/EN), selector de `Formato` movido arriba en `PreviewScreen`, y SEO bilingüe en `index.html`, `en/index.html`, `guia/index.html`, `en/guide/index.html` y `public/sitemap.xml` (`lastmod` `2026-12-14`).
- **Verificación completa final:**
  - `npm run typecheck`: **APROBADO** (0 errores).
  - `npm test`: **34/34 archivos, 183/183 pruebas aprobadas**.
  - `npm run simulate:matrix -- --seeds 1,2,3`: **63 torneos simulados, 0 violaciones de restricciones**.
  - `npm run build`: **APROBADO** (`tsc --noEmit && vite build`, PWA `generateSW`, 28 entradas precacheadas).
  - `npm run test:e2e`: **46 aprobadas, 4 omitidas, 0 fallidas** en Chromium desktop y mobile (incluye `landing-and-seo.spec.ts` actualizado; las 4 omitidas corresponden a `tests/e2e/pro-licensing.spec.ts` por `PRO_MONETIZATION_ENABLED = false`).
  - `cargo test` (`src-tauri`): sin cambios en Rust; se verifica en el job `rust-sqlite-tests` (`windows-latest`) de GitHub Actions.

---

## Integridad de marcadores y auditoría · 2026-12-14

- Base `19195df`. En rojo, `956e0d6` reprodujo sobrescrituras entre mesas, correcciones incompatibles, guardados atrasados del reloj y avance, y la falta de aviso en el editor. `638c15e` reprodujo dos escrituras aceptadas sobre una misma revisión en instancias sin Web Locks.
- Node 24, Linux y datos sintéticos. Pasaron `npm run typecheck`, `npm run build` y `npm run simulate:matrix -- --seeds 1,2,3` (63 torneos, cero infracciones). Vitest pasó 179/179 en 33 archivos con `npm test -- --testTimeout=15000`. Dos pruebas de UI habían excedido 5 s durante ejecuciones concurrentes.
- Playwright con Chromium 156 del entorno, perfiles de escritorio y móvil. Suite completa con 46 aprobadas y 4 omitidas de licencias. Tras compartir la cola local y proteger la recuperación, se repitieron los 8 casos de PWA offline, sincronización, suizo por parejas y edición en dos pestañas. Pasaron los 8, incluidos recarga, auditoría y conservación de los campos rechazados.
- Cargo no estaba disponible en el entorno local. Las pruebas nativas de SQLite corresponden al trabajo de Windows de la CI.

---

## Sistema Suizo por Parejas Fijas (ADR-019 — TDD estricto)

- **Fecha de ejecución:** 2026-12-07
- **Rama / PR:** `feature/fixed-pairs-swiss` → `main`
- **Ciclo TDD (Rojo → Verde):**
  - **Bloque 1 — Motor suizo, Blossom, lookahead, descansos y Buchholz ajustado:**
    - Rojo (`9f697c7`): `tests/core/fixed-pairs-swiss.test.ts` (7/7 pruebas fallando antes de implementar).
    - Verde (`8f60392`): implementación core en `fixed-pairs-swiss-scheduler.ts`, `fixed-pairs-ranking.ts`, `errors.ts` y `types.ts` (30/30 archivos, 161/161 pruebas aprobadas).
  - **Bloque 2 — Servicio progresivo, concurrencia persistente CAS, reglamento, PDF y SVG:**
    - Rojo (`d1c0767`): `tests/application/fixed-pairs-swiss-service.test.ts` (3/3 pruebas fallando antes de implementar).
    - Verde (`3a5dfd8`): implementación en `tournament-service.ts`, repositorios, `rule-generator.ts`, `pdf-exporter.ts` y `share-card-exporter.ts` (31/31 archivos, 164/164 pruebas aprobadas).
  - **Bloque 3 — UI, i18n (`Rivales` / `Opp`), E2E escritorio/móvil y confirmación de cierre anticipado:**
    - Rojo (`2ffcba3`): `tests/ui/fixed-pairs-swiss-ui.test.tsx` (3/3 pruebas fallando) y `tests/e2e/fixed-pairs-swiss.spec.ts`.
    - Verde (`05ba180`): implementación en UI/i18n y ajuste de espera de render previo a recarga en `fixed-pairs-swiss.spec.ts`.
  - **Revisión PR #25 — CAS atómico Tauri/SQLite, conservación de `ruleSnapshot` y bloqueo con turnos pendientes:**
    - Rojo (`4d5c0e4`): `tests/infrastructure/tauri-sqlite-repository.test.ts` (3/5 nuevas fallando) y `tests/application/fixed-pairs-swiss-service.test.ts` (2/4 fallando antes de implementar).
    - Verde (`cd91224`): implementación de CAS atómico en `src-tauri/src/db/mod.rs` + `TauriSqliteRepository`, guarda de turnos pendientes y conservación de `ruleSnapshot` en `TournamentService` y exportación PDF (CI run `47906278680` aprobada incluyendo `rust-sqlite-tests`).
  - **Revisión independiente PR #25 — Celda `Rivales`/`Opp` en `TeamStandingsTable` y etiqueta suiza en `HomeScreen`:**
    - Rojo (`e4b6c87`): `tests/ui/fixed-pairs-swiss-ui.test.tsx` (3/4 fallando: alineación 11 vs 12 celdas, Buchholz faltante y tarjeta en `HomeScreen` mostrando `Todos contra todos`/`Round Robin`) y `tests/e2e/fixed-pairs-swiss.spec.ts`.
    - Verde: celda `row.buchholz ?? 0` añadida en `TeamStandingsTable` y etiqueta `Sistema suizo`/`Swiss System` en `HomeScreen`.
- **Verificación completa final:**
  - `npm run typecheck`: **APROBADO** (0 errores).
  - `npm test`: **33/33 archivos, 174/174 pruebas aprobadas** (incluye CAS de `TauriSqliteRepository`, alineación/valores `Rivales`/`Opp`, etiqueta `HomeScreen`, motor individual, todos contra todos, suizo, servicio y UI).
  - `npm run simulate:matrix -- --seeds 1,2,3`: **63 torneos simulados, 0 violaciones de restricciones**.
  - `npm run build`: **APROBADO** (`tsc --noEmit && vite build`, PWA `generateSW`, 28 entradas precacheadas).
  - `npm run test:e2e`: **44 aprobadas, 4 omitidas, 0 fallidas** en Chromium desktop y mobile (incluye `tests/e2e/fixed-pairs-swiss.spec.ts`, `tests/e2e/fixed-pairs.spec.ts`, individual y persistencia; las 4 omitidas corresponden a `tests/e2e/pro-licensing.spec.ts` por `PRO_MONETIZATION_ENABLED = false`).
  - `cargo test` (`src-tauri`): verificado previamente en GitHub Actions `rust-sqlite-tests` (`windows-latest`, run `47906278680`, aprobado) y re-verificado en la nueva ejecución de CI sobre este commit.

---

## Eventos clave GA4 del embudo (ADR-018 — TDD estricto)

- **Fecha de ejecución:** 2026-12-07
- **Rama / PR:** `feat/seo-canonical-key-events` → `main`
- **Ciclo TDD:**
  - **Rojo (commits `d8c9037` y `b5d6edf`):** en `d8c9037` fallaron 7/7 pruebas nuevas; en `b5d6edf` (revisión) fallaron 3/8 pruebas al exigir omitir `pair_formation_mode` en individuales y adjuntar campos sanitizados de página en `trackKeyEvent`.
  - **Verde:** después de implementar `trackKeyEvent` y aplicar los fixes de revisión en `analytics.ts` y `App.tsx`, pasaron 8/8: 7 en `tests/infrastructure/analytics-key-events.test.ts` y 1 de flujo completo en `tests/ui/analytics-key-events.test.tsx`.
- **Verificación completa:**
  - `npm run typecheck`: **APROBADO** (0 errores).
  - `npm test`: **29/29 archivos, 154/154 pruebas aprobadas**.
  - `npm run build`: **APROBADO** (PWA `generateSW`, 28 entradas precacheadas).
  - `npm run test:e2e`: **42 aprobadas, 4 omitidas** (las omitidas ya lo estaban por configuración).

---

## PWA 100% Offline, Wake Lock Web, SEO/Open Graph y Limpieza (ADR-015 — TDD estricto)

- **Fecha de ejecución:** 2026-11-27
- **Rama / PR:** `feature/pwa-offline-seo` → `main`
- **Ciclo TDD (`tests/infrastructure/power-and-pwa.test.ts`):**
  - **Rojo:** Falló al importar `src/infrastructure/pwa-register.ts` antes de crear el módulo.
  - **Verde:** Tras implementar Screen Wake Lock web en `power-manager.ts` y registro seguro de Service Worker en `pwa-register.ts` (omitido en Tauri), pasaron **3/3 pruebas**.
- **Verificación completa tras la última edición de código y pruebas:**
  - `npm run typecheck`: **APROBADO** (`exit code 0`, `0` errores).
  - `npm test`: **19/19 archivos, 97/97 pruebas aprobadas** en `3.82s`.
  - `npm run build`: **APROBADO** (`vite build` en `1.62s` + `PWA v2.0.0` `generateSW`: `20` entradas precacheadas, `1672.25 KiB`, `dist/sw.js` y `dist/manifest.webmanifest`).
  - `npm run test:e2e`: **10/10 pruebas Playwright aprobadas** (`5.8s`, 5 en desktop `1280x800` + 5 en móvil `390x844`), validando HTTP 200 en manifest/SW/iconos/`og-card.png`/`robots.txt`/`sitemap.xml`, etiquetas SEO/JSON-LD y **recarga + creación de torneo con `context.setOffline(true)`**.
  - `npm run simulate:matrix -- --seeds 1,2`: **42 ejecuciones** (`0..41`) con **`Total de violaciones de restricciones: 0`**.

---

## Bilingüe `EN` (principal) + `ES` con autodetección (ADR-014 — TDD estricto)

- **Fecha de ejecución:** 2026-11-27
- **Rama / PR:** `feature/i18n-en-es` → `main`
- **Ciclos TDD (Rojo → Verde):**
  1. **Ciclo 1 — Core i18n, detección de idioma, reglamento y PDFs en inglés (`tests/i18n/i18n-and-localization.test.ts`):**
     - **Rojo:** Falló (`ERR_MODULE_NOT_FOUND` para `src/i18n/locale.js`) antes de implementar `src/i18n/`.
     - **Verde:** Tras implementar `CoreLocale`, `generateTournamentRules(..., 'en')`, `src/i18n/*` (`en.ts`, `es.ts`, `locale.ts`, `domain-labels.ts`, `context.tsx`) y `pdf-exporter.ts` bilingüe, pasaron **5/5 pruebas** (incluyendo paridad exacta de claves `en`/`es` y bytes `%PDF-` válidos).
  2. **Ciclo 2 — UI completa bilingüe y autodetección (`tests/ui/i18n-bilingual.test.tsx`):**
     - **Rojo:** Falló **2/2 pruebas** antes de cablear `I18nProvider`, el selector `EN | ES` y los diccionarios en pantallas y modales.
     - **Verde:** Tras actualizar `index.html`, `App.tsx`, todas las pantallas y componentes, pasaron **2/2 pruebas** nuevas y toda la suite previa (**18/18 archivos, 94/94 pruebas**).
- **Verificación completa tras la última edición de código y pruebas:**
  - `npm run typecheck`: **APROBADO** (`exit code 0`, `0` errores).
  - `npm test`: **18/18 archivos, 94/94 pruebas aprobadas** en `3.56s`.
  - `npm run build`: **APROBADO** (`tsc --noEmit && vite build`, `1.64s`).
  - `npm run test:e2e`: **8/8 pruebas Playwright aprobadas** (`5.4s`, 4 en desktop `1280x800` + 4 en móvil `390x844` cubriendo flujo completo en inglés, llave visual, PIN de organizador, cambio persistente `EN <-> ES` y autodetección `es-ES`).
  - `npm run simulate:matrix -- --seeds 1,2`: **42 ejecuciones** (`0..41`) con **`Total de violaciones de restricciones: 0`**.

---

## Fase 5 — PIN Local de Organizador, Llave Visual por Fases y Pruebas E2E Playwright (TDD estricto)

- **Fecha de ejecución:** 2026-11-27
- **Rama / PR:** `feature/phase-5-pin-bracket-e2e` → `main` (ADR-013)
- **Ciclos TDD (Rojo → Verde):**
  1. **Ciclo 1 — Store local de PIN (`src/infrastructure/organizer-pin.ts`):**
     - **Rojo:** `npm test -- tests/infrastructure/organizer-pin.test.ts` falló (`ERR_MODULE_NOT_FOUND`) antes de crear `organizer-pin.ts`.
     - **Verde:** Tras implementar `validatePinFormat` y `createOrganizerPinStore` (hash con sal, nunca PIN en texto plano), pasaron **3/3 pruebas**.
  2. **Ciclo 2 — UI PIN + Llave Visual (`OrganizerPinModal.tsx`, `EliminationBracketView.tsx`, `ProjectionView.tsx`, `ActiveTournamentScreen.tsx`, `CompletedTournamentScreen.tsx`, `App.tsx`):**
     - **Rojo:** `npm test -- tests/ui/phase5-pin-and-bracket.test.tsx` falló **2/2 pruebas** antes de implementar los componentes.
     - **Verde:** Tras implementar `EliminationBracketView` (solo para `qualifying_elimination`), `OrganizerPinModal`, la barra superior con bloqueo y las guardas de eliminación/corrección/retiro/sustitución, pasaron todas las pruebas de Vitest (`tests/ui/phase5-pin-and-bracket.test.tsx` **2/2**).
- **Verificación completa tras la última edición de código y pruebas:**
  - `npm run typecheck`: **APROBADO** (`exit code 0`, `0` errores).
  - `npm test`: **16/16 archivos, 87/87 pruebas aprobadas** en `3.41s`.
  - `npm run build`: **APROBADO** (`tsc --noEmit && vite build`, `1.51s`).
  - `npm run test:e2e` (Playwright Chromium sobre `dist/` servido en `127.0.0.1:1425` con `scripts/serve-dist.mjs`): **6/6 pruebas aprobadas** en `6.3s` (3 en viewport desktop `1280x800` + 3 en viewport móvil `390x844`, cubriendo `qualifying_elimination` + llave visual + proyección en vivo, `rounds_all_play` sin pestaña `Llave` + guardia de salida, y persistencia/bloqueo de PIN tras recarga).
  - `npm run simulate:matrix -- --seeds 1,2`: **42 ejecuciones** (`0..41`) con **`Total de violaciones de restricciones: 0`**.

---

## Ajuste Post-Fase 4 (ADR-012) — Descansos de Clasificatoria 2 para Ganadores de R1 (TDD estricto)

- **Fecha de ejecución:** 2026-11-27
- **Rama / PR:** `fix/adr-012-r2-winner-byes` → `main`
- **Ciclo TDD (Rojo → Verde):**
  - **Rojo:** `npm test -- tests/core/elimination-and-substitutes.test.ts tests/application/tournament-execution.test.ts` falló **4/13 pruebas** antes de implementar `selectQualifyingRound2Byes`: 3 pruebas nuevas en `Qualifying Round 2 Byes Favor R1 Winners (ADR-012)` y 1 aserción añadida en `executes full qualifying_elimination tournament` al confirmar que R2 asignaba descansos sin priorizar ganadores de R1.
  - **Verde:** Tras implementar `selectQualifyingRound2Byes` en `src/core/algorithms/elimination-planner.ts` e integrarlo en `tournament-simulator.ts`, `TournamentService.completeRoundAndAdvance`, `tournament-planner.ts` y `rule-generator.ts`:
    - `npm run typecheck`: **APROBADO** (`0` errores).
    - `npm test`: **14/14 archivos, 82/82 pruebas aprobadas** en `3.59s` (`tests/core/elimination-and-substitutes.test.ts` **8/8**; `tests/application/tournament-execution.test.ts` **5/5**; `tests/core/matchmaking-properties.test.ts` **26/26** incluyendo 60 ensayos de fuzzing).
    - `npm run build`: **APROBADO** (`tsc --noEmit && vite build` en `1.61s`).
    - `npm run simulate:matrix -- --seeds 1,2`: **42 ejecuciones** (`0..41`) con **0 violaciones de restricciones**.

---

## Fase 4 — Eliminar Torneo, PDF Offline, Modo Proyección, Respaldo JSON, Estadísticas y Responsive (TDD estricto)

- **Fecha de ejecución:** 2026-11-27
- **Entorno:** macOS, Node.js `v24.15.0`, npm `11.12.1`, TypeScript `5.8.2`, Vitest `3.2.7`, Vite `6.4.6`
- **Metodología:** **TDD estricto (Rojo → Verde → Refactor)** en los 3 ciclos de Fase 4.

### 1. Evidencia de ciclos TDD (Rojo → Verde)

1. **Ciclo 1 — Estadísticas, `deleteTournament` y Respaldo JSON (`computeTournamentStats`, `TournamentService`, `src-tauri/`):**
   - **Rojo:** `npm test -- tests/core/tournament-stats.test.ts tests/application/backup-and-delete.test.ts` falló **3/3 pruebas** antes de implementar las funciones.
   - **Verde:** Tras implementar `tournament-stats.ts`, `deleteTournament`, `exportBackupPayload`, `importBackupPayload` (validado con Zod), `delete_tournament` en Rust y `power/mod.rs` (`SetThreadExecutionState`), pasaron las **3 pruebas nuevas** y toda la suite previa de servicio (**9/9** en ese bloque).
2. **Ciclo 2 — Exportador PDF 100% offline (`src/infrastructure/pdf-exporter.ts`):**
   - **Rojo:** `npm test -- tests/infrastructure/pdf-exporter.test.ts` falló (`ERR_MODULE_NOT_FOUND`) antes de crear `pdf-exporter.ts`.
   - **Verde:** Tras implementar `generateRulesPdfBytes` y `generateFinalReportPdfBytes` con `jsPDF` + `jspdf-autotable`, pasaron **2/2 pruebas** verificando cabecera binaria real `%PDF-` y tamaño >1000 bytes.
3. **Ciclo 3 — UI Fase 4 (Eliminar con modal, BackupModal, ProjectionView, Estadísticas, PDF y Responsive móvil):**
   - **Rojo:** `npm test -- tests/ui/phase4-features.test.tsx` falló **4/4 pruebas** antes de crear los componentes.
   - **Verde:** Tras implementar `DeleteTournamentModal`, `BackupModal`, `ProjectionView` y actualizar `HomeScreen`, `PreviewScreen`, `ActiveTournamentScreen`, `CompletedTournamentScreen` y `App.tsx`, pasaron **4/4 pruebas** E2E en `jsdom`.

### 2. Verificación completa TypeScript, Suite Total, Build y Auditoría (`2026-11-27`)

- `npm run typecheck`: **APROBADO** (`exit code 0`, 0 errores).
- `npm test`: **14/14 archivos, 79/79 pruebas aprobadas** en `3.18s`:
  - `tests/core/round-timer.test.ts` (6/6)
  - `tests/core/tournament-stats.test.ts` (1/1)
  - `tests/core/validation-and-ranking.test.ts` (9/9)
  - `tests/core/round-planner-and-byes.test.ts` (7/7)
  - `tests/core/elimination-and-substitutes.test.ts` (5/5)
  - `tests/core/matchmaking-properties.test.ts` (26/26 — incluye 60 ensayos de fuzzing)
  - `tests/application/tournament-service.test.ts` (6/6)
  - `tests/application/tournament-execution.test.ts` (5/5)
  - `tests/application/backup-and-delete.test.ts` (2/2)
  - `tests/infrastructure/browser-local-repository.test.ts` (2/2)
  - `tests/infrastructure/pdf-exporter.test.ts` (2/2)
  - `tests/ui/tournament-flow.test.tsx` (2/2)
  - `tests/ui/tournament-execution-flow.test.tsx` (2/2)
  - `tests/ui/phase4-features.test.tsx` (4/4)
- `npm run build`: **APROBADO** (`tsc --noEmit && vite build` en `1.59s`).
- `npm run simulate:matrix -- --seeds 1,2`: **42/42 torneos** con **0 violaciones de restricciones** y **0 repeticiones de compañero**.

### 3. Estado honesto de pruebas Rust / SQLite (`src-tauri/`)

- **Pendiente de ejecución local:** `rustc` / `cargo` no están instalados en esta Mac, por lo que `cargo test` (que incluye `delete_tournament` y `power::set_keep_awake`) no ha corrido en local todavía; se ejecuta en CI `windows-latest` o al instalar `rustup`.

---

## Verificación PR #5 — Licenciamiento Pro Offline Ed25519, Branding y Tarjeta PNG (`feature/pro-licensing-branding-share`, `2026-11-27`)

- `npm run typecheck`: **APROBADO** (0 errores bajo `strict: true`).
- `npm test`: **22/22 archivos, 106/106 pruebas aprobadas** en `4.12s`:
  - Nuevas suites: `tests/infrastructure/license-store.test.ts` (4/4), `tests/infrastructure/club-branding-and-share.test.ts` (3/3), `tests/ui/pro-licensing-and-branding.test.tsx` (2/2).
- `npm run build`: **APROBADO** (`vite build` en `1.67s` + `PWA v2.0.0`, 20 entradas precacheadas, `1709.12 KiB`).
- `npm run test:e2e`: **14/14 pruebas Playwright aprobadas** en `8.3s` (7 desktop `1280x800` + 7 mobile `390x844`), incluyendo límite Free >16, rechazo de claves falsas, activación real Ed25519 persistente tras recarga, branding del club en TV y bloqueo de tarjeta PNG en Free.
- `npm run simulate:matrix -- --seeds 1,2`: **42/42 torneos** con **0 violaciones de restricciones**.

---

## Verificación Fase 6 — Íconos Tauri, CI Windows NSIS, Manual y SEO (`feat/phase-6-ci-windows-manual-seo`, `2026-11-27`)

- `npm run typecheck`: **APROBADO** (0 errores bajo `strict: true`).
- `npm test`: **23/23 archivos, 111/111 pruebas aprobadas** en `4.22s` (incluyendo `tests/infrastructure/release-readiness.test.ts` 3/3).
- `npm run build`: **APROBADO** (`vite build` en `1.64s` + `PWA v2.0.0`, 20 entradas precacheadas, `1710.12 KiB`).
- `npm run test:e2e`: **12/12 pruebas Playwright activas aprobadas** en `7.0s` (desktop `1280x800` + móvil `390x844` / `375x667`, 4 pruebas del paywall omitidas por `PRO_MONETIZATION_ENABLED = false` mientras Vitest sigue probando ambos modos).
- `npm run simulate:matrix -- --seeds 1,2`: **42/42 torneos** con **0 violaciones de restricciones**.
- **Nota sobre Windows / Rust (`src-tauri/`):** Esta Mac no tiene `rustc` instalado en local; al incorporar `src-tauri/icons/` (`icon.ico`, `icon.icns`, PNGs) y `.github/workflows/build-windows.yml`, el job `rust-sqlite-tests` en `windows-latest` pasa a contar con el recurso Windows requerido y queda listo el pipeline para compilar el instalador `.exe` NSIS (a probar en una PC Windows limpia al publicar el primer tag `v*` o disparo manual).
