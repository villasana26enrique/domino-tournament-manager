# Registro de Decisiones Técnicas y de Producto (DECISIONS.md)

Este documento registra las decisiones arquitectónicas (ADR), matemáticas y de reglamento del proyecto **Domino Tournament Manager**.

---

## ADR-001 — Stack desktop y separación de responsabilidades

- **Estado:** Aprobado (Fase 0)
- **Decisión:** `React + TypeScript + Vite + Tauri v2 + SQLite (rusqlite en Rust)` con motor de competición 100% en TypeScript puro (`src/core/`).
- **Motivo:** Instalador ligero y bajo consumo de RAM para laptops modestas de clubes/vecinos; un único lenguaje para dominio, algoritmos, validaciones Zod y pruebas Vitest; transacciones ACID reales en Rust (`WAL` + `synchronous=FULL`) evitando problemas de pool de `@tauri-apps/plugin-sql`.
- **Consecuencias:** La capa `src/core/` no puede importar React, Tauri ni SQLite. Toda prueba algorítmica y de auditoría se ejecuta headless en Node.

## ADR-002 — Cierre por tiempo y empates en partidas

- **Estado:** Aprobado por Enrique (Fase 0)
- **Decisión:** Al agotarse el tiempo de la ronda, cada mesa culmina únicamente la mano en curso y registra la puntuación exacta resultante. Si al finalizar esa mano ambas parejas quedan igualadas en puntos, **la partida queda empatada (`draw`), sin ganador ni perdedor y sin mano de muerte súbita**.
- **Motivo:** Mantiene el ritmo ágil del torneo social sin alargar las transiciones entre rondas y refleja la regla elegida explícitamente por el organizador.

## ADR-003 — Clasificación (con empates y cuando hay distinta cantidad de partidas)

- **Estado:** Aprobado (Fase 0)
- **Decisión:** Cada victoria suma `1.0` punto de partida (`matchPoints`), cada empate por tiempo suma `0.5` y cada derrota `0.0`.
  - Si todos disputan la misma cantidad de partidas (`equal_games`): `Puntos de partida (V + 0.5·E)` → `Victorias` → `Diferencia total (PF - PC)` → `Puntos a favor (PF)` → `Enfrentamiento directo` → `Desempate final`.
  - Si hay diferencia de partidas (`unequal_games`): `% de efectividad ((V + 0.5·E) / PJ)` → `Puntos de partida (V + 0.5·E)` → `Victorias` → `Diferencia promedio por partida` → `Puntos promedio a favor` → `Menor número de derrotas` → `Enfrentamiento directo` → `Desempate final`.
- **Motivo:** Cuando no ocurren empates se reduce exactamente a victorias y `% de victorias`; cuando ocurren empates, ningún equipo recibe una derrota ni una victoria injusta. Además, incluir `Puntos de partida` tras `% de efectividad` evita que un `4-0` supere a un `5-0` al 100%. El criterio se congela en un snapshot inmutable antes de iniciar.

## ADR-004 — Planificación modular de descansos y no-consecutividad

- **Estado:** Aprobado (Fase 0)
- **Decisión:** Cuando $B = N - 4M > 0$, los descansos se planifican con rotación modular sobre una permutación con semilla (`xoshiro128**`).
- **Propiedad demostrada:** Siempre que $M = \lfloor N/4 \rfloor$, se cumple $2B < N$, garantizando matemáticamente diferencia máxima de descansos $\le 1$ y **cero descansos consecutivos** para cualquier $N \ge 4$ y cualquier $R \ge 1$. Si una restricción física de mesas fuerza $B > A$, los descansos consecutivos son inevitables y el sistema lo advierte explícitamente.

## ADR-005 — Motor de emparejamiento híbrido con búsqueda local determinista

- **Estado:** Aprobado (Fase 0)
- **Decisión:** Enfoque **híbrido competitivo** por defecto (descansos planificados al inicio + cruces generados ronda a ronda con búsqueda local multi-start y simulated annealing corto con evaluación incremental $O(1)$), más opción de **calendario fijo previo**.
- **Jerarquía de costos:** Repetición de compañero ($W_P = 10{,}000$, cuadrático) $\gg$ Repetición de rival ($W_O = 120$, cuadrático) $>$ Emparejamiento competitivo progresivo ($W_C(r) \in [0, 25]$) $>$ Repetición de mesa física ($W_T = 2$).
- **Balance interno de mesa:** En rondas competitivas se favorece emparejar `1.º+4.º vs 2.º+3.º` para maximizar justicia individual.
- **Determinismo:** Todo uso de aleatoriedad depende exclusivamente de un PRNG propio con semilla (`xoshiro128**` + `splitmix32`), prohibiendo `Math.random()`.

## ADR-006 — Sustitución y retiro administrativo a mitad de torneo

- **Estado:** Actualizado y aprobado por Enrique (Fase 1)
- **Decisión:** Si un participante abandona un torneo en curso (especialmente en modalidad *Por rondas*, múltiplo de 4), el organizador dispone de dos salidas sin bloquear el campeonato ni alterar rondas pasadas:
  1. **Asignar sustituto (`substituteParticipant`):** Un reemplazo ocupa el puesto del jugador ausente, preservando el múltiplo de 4, el número exacto de mesas y 0 descansos.
  2. **Retiro sin sustituto (`withdrawn`):** Contingencia que recalcula únicamente las mesas y descansos de rondas futuras sin modificar resultados completados.

## ADR-007 — Validación física de puntuaciones en dominó

- **Estado:** Aprobado (Fase 0)
- **Decisión:**
  - Bloqueos duros: puntajes negativos, no enteros, empate cuando `endedBy = 'target_score'` (imposible alcanzar la meta empatados), ambas parejas $\ge$ objetivo (físicamente imposible en dominó porque solo una pareja anota por mano).
  - Empates permitidos: `pairAScore === pairBScore` es válido cuando `endedBy = 'time_expired'` o `'admin_override'` (resultado `draw`, sin ganador ni perdedor).
  - Advertencias suaves confirmables: puntaje ganador superior a `objetivo + 85` (posible error de digitación) o partida finalizada por `target_score` sin que nadie alcance el objetivo.

## ADR-008 — Dos modalidades en el MVP: "Por rondas" (solo múltiplos de 4) y "Clasificatoria con eliminaciones hasta la Final"

- **Estado:** Aprobado por Enrique (Fase 1)
- **Decisión:** Al armar el torneo el sistema ofrece dos modalidades claras según el número de participantes $N$:
  1. **Por rondas (`rounds_all_play`):** Disponible **únicamente cuando $N \bmod 4 = 0$** (ej. 4, 8, 12, 16, 20, 24, 40). Todos juegan exactamente las mismas rondas con **0 descansos** y 0 eliminaciones.
  2. **Clasificatoria con eliminaciones hasta la Final (`qualifying_elimination`):** Disponible para **cualquier $N \ge 4$** (obligatoria cuando $N \bmod 4 \ne 0$ para evitar que alguien termine un torneo corto con desventaja definitiva por descansar).
     - Consta de **2 rondas clasificatorias** (si $N \bmod 4 \ne 0$, los $N \bmod 4$ jugadores elegidos al azar en R1 obtienen pase libre a R2 y juegan obligatoriamente en R2; hacer 2 rondas clasificatorias rota las parejas para que el corte a múltiplo de 4 no divida por azar a compañeros empatados en R1).
     - Luego se corta a un cuadro eliminatorio exacto múltiplo de 4 con **0 descansos**: `Top 16 (Cuartos) → Top 8 (Semifinal) → Top 4 (Gran Final)` (o `Top 8 → Top 4` para $8 \le N \le 15$; directo `Top 4` para $4 \le N \le 7$). En cada fase eliminatoria avanzan las parejas ganadoras de cada mesa.
     - **Gran Final de 1 sola partida:** Los 4 finalistas juegan 1 partida decisiva; se proclama la **Pareja Ganadora de la Final** y, entre sus 2 integrantes, el **Campeón Individual** según rendimiento acumulado del torneo.
- **Motivo:** Elimina la injusticia percibida de los descansos desiguales en torneos cortos no múltiplos de 4, mantiene la duración en 3–5 rondas (~1h 30m – 2h 30m) y da un cierre emocionante con Gran Final.

## ADR-009 — TDD estricto, adaptador dual de persistencia y `src/core/` libre de dependencias Node

- **Estado:** Aprobado (Fase 2)
- **Decisión:**
  1. Toda nueva capa desde Fase 2 se desarrolla mediante **TDD estricto (Rojo → Verde → Refactor)**, documentado en `AGENTS.md` y `TEST_REPORT.md`.
  2. La capa `src/infrastructure/` provee `TauriSqliteRepository` (para desktop Tauri v2 + `rusqlite` WAL), `BrowserLocalRepository` (para vista previa web inmediata vía Vite) e `InMemoryTournamentRepository` (para pruebas rápidas).
  3. `src/core/` no importa módulos `node:*` (usa `globalThis.performance.now()`), garantizando compatibilidad directa tanto en Node CLI como en el bundle del navegador/WebView2.

## ADR-010 — Cronómetro wall-clock persistente, guardia de salida en torneo activo y auditoría de correcciones

- **Estado:** Aprobado (Fase 3)
- **Decisión:**
  1. **Cronómetro (`src/core/timer/round-timer.ts`):** El tiempo restante se deriva de `elapsedBeforeRunMs + max(0, nowUtcMs - timerStartedAtUtcMs)` y persiste `warningFiredAtUtcMs` y `expiredFiredAtUtcMs`. Al recuperarse tras cierre o suspensión: si ya venció, dispara únicamente la alarma final (nunca la alerta de 5 min atrasada); si el reloj retrocede, conserva el acumulado sin valores negativos.
  2. **Guardia de navegación en torneo `in_progress`:** Cualquier intento de abandonar la pantalla activa (`Salir al inicio`, botón `Inicio`, logo o `Modalidades y reglamentos`) abre `LeaveTournamentModal` pidiendo confirmación explícita y tranquilizando al usuario respecto al guardado automático local; además `beforeunload` protege el cierre accidental mientras el reloj corre.
  3. **Auditoría y contingencias:** Todo registro o corrección administrativa genera una entrada inmutable en `resultAuditLogs` (exigiendo motivo al corregir) y recalcula la clasificación desde cero; los registros legacy de Fase 2 sin `resultAuditLogs` o `finalChampion` se normalizan automáticamente al leer del repositorio.

## ADR-011 — Eliminación confirmada, PDF offline, Modo Proyección, Respaldo local y Backlog de PIN organizador

- **Estado:** Aprobado (Fase 4)
- **Decisión:**
  1. **Eliminación de torneos (`deleteTournament`):** Disponible para borradores, torneos en curso y finalizados, siempre mediada por `DeleteTournamentModal` con advertencia contextual por estado. `deleteDraft` se conserva en la API para protección programática de borradores.
  2. **Exportación PDF 100% offline (`jsPDF` + `jspdf-autotable`):** Genera bytes binarios PDF directamente en el cliente tanto para el Reglamento Oficial como para el Reporte Final (campeón, estadísticas, tabla, rondas y correcciones), sin depender de internet ni impresoras virtuales.
  3. **Respaldo y portabilidad (`exportBackupPayload` / `importBackupPayload`):** Formato JSON versionado (`schemaVersion: "1.0.0"`) validado con Zod que fusiona torneos sin borrar otros registros locales.
  4. **Modo Proyección Fullscreen (`ProjectionView`) + Keep-Awake Windows (`SetThreadExecutionState`):** Vista de alto contraste para proyectores y prevención de suspensión en Windows mientras el cronómetro o proyección estén activos.
  5. **Backlog acordado (Fase 5 / Post-MVP sin login):** Incorporar un **código/PIN local de organizador** (sin cuentas ni servidor) para proteger acciones sensibles (eliminar torneos, correcciones administrativas y herramientas de prueba como `Simular resultados (Prueba)`).

## ADR-012 — Descansos de Clasificatoria 2 asignados prioritariamente a ganadores de Ronda 1

- **Estado:** Aprobado (Post-Fase 4)
- **Contexto:** En la modalidad `qualifying_elimination` cuando $N \bmod 4 \ne 0$, los descansos de Ronda 2 (Clasificatoria 2) se preasignaban aleatoriamente entre quienes no descansaron en Ronda 1. Si un perdedor de Ronda 1 (`0-1`) resultaba elegido para descansar en Ronda 2, cerraba la fase clasificatoria con 1 derrota y 0 victorias sin oportunidad de jugar su segunda partida para intentar remontar a `1-1`.
- **Decisión:** Implementar `selectQualifyingRound2Byes` en `src/core/algorithms/elimination-planner.ts` (consumido por `tournament-simulator.ts` y `TournamentService.completeRoundAndAdvance`):
  1. Excluir siempre a quienes ya descansaron en Ronda 1 (0 descansos consecutivos mientras $N \ge 4$).
  2. Ordenar a los candidatos elegibles por **victorias descendente (`1-0` primero)** → empates descendente → diferencial de puntos descendente → desempate determinista con `SeededRng(`${seed}::qualifying-r2-byes`)`.
  3. Mantener intacto el caso borde $N = 7$ (2 ganadores de R1 para 3 descansos): descansan ambos ganadores más 1 elegible que no descansó en R1.
  4. Actualizar los textos explicativos en `tournament-planner.ts` y `rule-generator.ts`.
- **Motivo:** Garantiza que todo perdedor de Ronda 1 juegue su segunda partida clasificatoria para intentar llegar a `1-1`, mientras quienes ya aseguraron `1-0` en Ronda 1 mantienen su invicto (100% de victorias) si descansan en Ronda 2.

## ADR-013 — Modo Organizador con PIN local, Llave Visual por Fases y Pruebas E2E Playwright (Fase 5)

- **Estado:** Aprobado (Fase 5)
- **Decisión:**
  1. **Modo Organizador con PIN local (`src/infrastructure/organizer-pin.ts` + `OrganizerPinModal`):** Sin cuentas ni login. El PIN de 4–6 dígitos se almacena localmente como hash con sal (`domino_tm_organizer_pin_v1`, nunca en texto plano). Por defecto arranca abierto hasta que el organizador configura un PIN; al configurarlo o recargar con PIN activo, queda bloqueado automáticamente: oculta `Simular resultados (Prueba)` y solicita PIN antes de eliminar torneos, corregir resultados administrativos o registrar sustituciones/retiros.
  2. **Llave Visual por Fases (`EliminationBracketView.tsx`):** Visible **exclusivamente en `qualifying_elimination`** (oculta en `rounds_all_play`), dentro de la pestaña `Llave` en torneo activo, en el toggle `Llave en vivo` de `ProjectionView` y en `CompletedTournamentScreen`. Muestra la Clasificatoria (R1–R2) con línea de corte en vivo (`Top 4 / Top 8 / Top 16`), cada fase eliminatoria y el podio final.
  3. **Pruebas E2E Playwright (`tests/e2e/tournament-phase5.spec.ts`):** Suite automatizada en navegador Chromium real para viewports desktop (`1280x800`) y móvil (`390x844`), levantando Vite automáticamente (`npm run test:e2e`).
  4. **Alcance diferido a Fase 6:** Generación y firma/prueba del instalador Windows `.exe` (NSIS) y manual rápido de 1 página.

## ADR-014 — Aplicación bilingüe con Inglés principal, Español autodetectado y selector `EN | ES`

- **Estado:** Aprobado (Pre-comercialización — PR #3)
- **Contexto:** Para abrir el mercado internacional del microproducto manteniendo soporte completo en español, se prioriza el inglés como idioma canónico de descubrimiento (HTML/SEO) conservando detección automática del idioma del navegador.
- **Decisión:**
  1. **Motor i18n ligero (`src/i18n/`):** Diccionarios tipados con paridad estructural exacta (`en.ts` y `es.ts`) sin librerías externas pesadas, `I18nProvider` y selector instantáneo `EN | ES` en la cabecera.
  2. **Detección y persistencia (`detectInitialLocale`):** Respeta primero la preferencia guardada en `localStorage` (`domino_tm_locale_v1`), luego detecta idiomas `es` / `es-*` de `navigator.languages`, y usa **inglés (`en`)** como idioma predeterminado principal.
  3. **Reglas y PDFs bilingües:** `generateTournamentRules` (`CoreLocale = 'en' | 'es'`), `localizeRulesDocument`, `localizeStageName` y `pdf-exporter.ts` generan reglamento oficial, fases, tablas y reportes PDF íntegramente en inglés o español según el idioma activo.
  4. **Limpieza web:** `index.html` actualizado a `lang="en"` con metadatos SEO en inglés y reemplazo de `"Vista previa"` por almacenamiento local del dispositivo.

## ADR-015 — PWA instalable 100% offline, Wake Lock web y metadatos SEO / Open Graph

- **Estado:** Aprobado (Pre-comercialización — PR #4)
- **Decisión:**
  1. **PWA instalable (`vite-plugin-pwa` + `pwa-register.ts`):** `manifest.webmanifest`, Service Worker Workbox (`generateSW`) precacheando todo `dist/` para carga 100% offline (`navigateFallback: 'index.html'`), e iconos PNG reales (`192x192`, `512x512` `any maskable`, `180x180` Apple Touch Icon) + `favicon.svg`. El registro de SW se omite automáticamente dentro del runtime Tauri.
  2. **Wake Lock en navegador (`power-manager.ts`):** Además de `SetThreadExecutionState` en Tauri Windows, en la versión web/PWA usa la Screen Wake Lock API (`navigator.wakeLock.request('screen')`) con re-adquisición automática en `visibilitychange` mientras el cronómetro o el Modo Proyección estén activos.
  3. **Botón de instalación (`usePwaInstall`):** Escucha `beforeinstallprompt` y muestra `Install app` / `Instalar app` en la cabecera solo cuando el navegador permite instalarla.
  4. **SEO y vista previa social (`index.html`, `og-card.png`, `robots.txt`, `sitemap.xml`):** Metadatos Open Graph (`1200x630`), Twitter Card y esquema JSON-LD `SoftwareApplication` en inglés como idioma canónico.
  5. **Limpieza:** Retirada la dependencia no utilizada `zustand`.

## ADR-016 — Licenciamiento Pro Offline con Ed25519, Branding del Club y Tarjeta PNG para WhatsApp

- **Estado:** Aprobado (Pre-comercialización — PR #5)
- **Contexto:** Monetizar como microproducto con pago único (\$10 lanzamiento) manteniendo **\$0/mes** en infraestructura, funcionamiento **100% offline** y **cero recortes a la justicia del torneo gratuito**.
- **Decisión:**
  1. **Firmas asimétricas Ed25519 offline (`src/infrastructure/license-store.ts`, `scripts/generate-license-keys.mjs`, `scripts/issue-license.mjs`):** Las claves tienen formato `DTM-PRO-1.<payloadB64>.<sigB64>` verificadas localmente en el navegador vía Web Crypto `Ed25519` usando únicamente la clave pública embebida (`license-public-key.ts`). La clave privada vive exclusivamente en `.keys/ed25519-private.pem` (en `.gitignore`) y permite a Enrique emitir claves de por vida desde su Mac (`npm run license:issue -- --name "..."`) para él, vecinos o compradores sin base de datos ni servidor.
  2. **Modelo Free vs Pro justo (`src/infrastructure/commercial-config.ts`):**
     - **Free (\$0):** ambas modalidades (`rounds_all_play` y `qualifying_elimination`), hasta **16 jugadores**, cronómetro, llave visual, tabla de posiciones, respaldo JSON, PIN de organizador y PDFs con pie sutil `Free Edition`.
     - **Pro (\$10 pago único):** **17+ jugadores**, **Branding local del club** (nombre + logo en `ProjectionView` y PDFs sin pie gratuito) y **Tarjeta PNG resumen del campeón** para compartir por WhatsApp (`share-card-exporter.ts`).
  3. **Documentación operativa:** Guía paso a paso en `LICENSING.md` para emitir claves, instalarlas offline en cualquier equipo y respaldar la clave privada.

## ADR-017 — Cierre Fase 6: Íconos Tauri Windows, Workflow NSIS `.exe`, Manual de 1 Página y SEO Search Console

- **Estado:** Aprobado (Cierre Fase 6 — PR #8)
- **Decisión:**
  1. **Activos desktop Tauri (`src-tauri/icons/` + `tauri.conf.json`):** Generación del paquete oficial de íconos (`icon.ico`, `icon.icns`, PNGs) a partir de `public/icons/icon-512.png`, desbloqueando la compilación y pruebas Rust/SQLite (`cargo test`) en el job `windows-latest` de GitHub Actions.
  2. **Automatización de instalador Windows `.exe` (`.github/workflows/build-windows.yml`):** Workflow dedicado en `windows-latest` bajo demanda (`workflow_dispatch`) o tag `v*` que valida TypeScript, Vitest y Rust/SQLite antes de empaquetar el instalador NSIS (`npm run tauri:build`), subir el `.exe` como artefacto y adjuntarlo a GitHub Releases en tags.
  3. **Cierre documental y SEO (`MANUAL_ORGANIZADOR.md`, `README.md`, `docs/GOOGLE_INDEXING.md`, `index.html`, `public/sitemap.xml`):** Manual rápido imprimible de 1 página, guía de alta en Google Search Console, metadatos `robots`/`keywords`/`lastmod` y actualización integral del `README.md` manteniendo la monetización pausada por defecto (`PRO_MONETIZATION_ENABLED = false`).

## ADR-018 — Eventos clave GA4 del embudo del producto

- **Estado:** Propuesto (PR `feat/seo-canonical-key-events`)
- **Contexto:** GA4 solo recibía `page_view` y `create_tournament_cta_click`. Eso no dice si la gente que llega desde Google usa la app de verdad, ni permite marcar conversiones (eventos clave) en GA4.
- **Decisión:**
  1. **`trackKeyEvent` en `src/infrastructure/analytics.ts`:** cuatro eventos tipados, `tournament_created`, `tournament_started`, `tournament_completed` y `pdf_exported`. Siguen la misma regla que el resto del módulo: solo con consentimiento, apagados en Tauri, y nunca rompen la app.
  2. **Solo parámetros permitidos:** `modality`, `pair_formation_mode` (solo cuando `modality === 'fixed_pairs'`), `player_count_bucket` (`0-8`, `9-16`, `17-32`, `33+`, nunca el número exacto), `rounds_played` (entero entre 0 y 99) y `pdf_type` (`rules` o `final_report`), además de los campos sanitizados de página (`page_path`, `page_location` sin query/hash y `page_referrer`). Un valor fuera de la lista se descarta. Nunca se envían nombres de torneos, jugadores ni clubes.
  3. **Dónde se disparan:** `App.tsx` al crear, iniciar y finalizar un torneo, y `pdf-exporter.ts` al descargar el reglamento o el reporte final.
  4. **Canonical y hreflang:** ya existían en las 5 páginas (`/`, `/guia/`, `/en/`, `/en/guide/`, `/app/`) y en el sitio publicado, y los cubre `tests/e2e/landing-and-seo.spec.ts`. No hizo falta cambiarlos.

## ADR-019 — Sistema Suizo por Parejas Fijas (Calendario Progresivo y Buchholz Ajustado)

- **Estado:** Implementado en rama `feature/fixed-pairs-swiss`
- **Contexto:** En `Por parejas`, `FixedPairsFormat` incluía `'swiss'` deshabilitado. A diferencia de `Todos contra todos` (calendario completo anticipado), el sistema suizo requiere generar cada jornada progresivamente tras confirmar los resultados anteriores, evitando repetición de rivales, conflictos simultáneos, bloqueos evitables como el escenario `N=6` con 5 jornadas, y condiciones de carrera entre pestañas.
- **Decisión:**
  1. **Generación progresiva por jornadas:** al iniciar o planificar un torneo suizo (`N >= 4`), solo se genera la Jornada 1 mediante sorteo reproducible (`PRNG` + semilla). Al completar todos los turnos de una jornada, `completeRoundAndAdvance` genera la siguiente jornada a partir de la clasificación recalculada desde resultados confirmados. Si `physicalTables` es menor que los enfrentamientos de la jornada, la jornada se divide en turnos consecutivos sin generar la siguiente jornada hasta cerrar el último turno.
  2. **Emparejamiento exacto + viabilidad futura + distinción de imposibilidad:** `generateFixedPairsSwissCycle` usa `findMaximumMatching` (Edmonds' Blossom) para verificar viabilidad real en grafos generales y distinguir explícitamente entre `SwissPairingError('proven_impossible')` (no existe emparejamiento perfecto válido sin repetir rivales) y `SwissPairingError('search_limit_exceeded')` (límite de búsqueda sin agotar prueba negativa). El buscador MRV con backtracking incorpora lookahead de viabilidad (grado mínimo restante, componentes impares en `N` par, verificación de paso siguiente y chequeo de factores futuros en torneos pequeños como `N=6` a 5 rondas para evitar caer en trampas tipo $K_{3,3}$). Nunca se fabrican revanchas silenciosas.
  3. **Cantidad de jornadas:** recomendación por tramos (`4–8 → 3`, `9–16 → 4`, `17–32 → 5`, `33+ → 6`, equivalente a `Math.ceil(Math.log2(N))`), configurable en `Ajustes del torneo` entre `2` y `min(N - 1, recomendada + 2)`.
  4. **Descansos (N impar):** 1 pareja descansa por jornada completa, eligiendo preferentemente una pareja elegible con menor puntuación y menos descansos acumulados (prohibiendo un segundo descanso mientras existan parejas sin descanso) sin comprometer la existencia de un emparejamiento válido para el resto. El descanso suma `+1` punto de clasificación, sin inventar tantos a favor/en contra ni contarse como victoria jugada.
  5. **Clasificación y desempates (Buchholz Ajustado / `Rivales` / `Opp`):** desempates recalculados siempre desde resultados confirmados en orden: `Puntos -> Buchholz Ajustado -> Diferencia de tantos -> Tantos a favor -> Empate compartido explícito` (sin desempate silencioso por número de inscripción). Para compensar descansos sin regalar ni penalizar puntos, el rival virtual de cada descanso aporta el promedio actual de puntos de los rivales reales enfrentados por esa pareja: `sumaRivalesReales + (descansos * (sumaRivalesReales / cantRivalesReales))` (`0` si aún no tiene juegos reales).
  6. **Corrección de resultados y concurrencia entre pestañas/escritorio:** se permiten correcciones dentro de la misma jornada (`cycleNumber`), incluso en turnos ya cerrados de esa jornada, mientras no se haya generado la jornada siguiente. Para evitar duplicaciones por doble clic o múltiples ventanas/pestañas, `completeRoundAndAdvance` combina lock por torneo en memoria, idempotencia por `expectedRoundNumber` y escritura optimista persistente (`expectedUpdatedAt` / `StorageConflictError`) tanto en `BrowserLocalRepository` como en `TauriSqliteRepository` + SQLite (`TransactionBehavior::Immediate` y `UPDATE ... WHERE id = ?1 AND updated_at = ?15`).
  7. **Finalización anticipada excepcional:** únicamente ante `proven_impossible` (nunca ante `search_limit_exceeded`) y solo cuando no falten turnos por completar en la jornada actual, la UI ofrece confirmación explícita en dos pasos para cerrar el torneo con los resultados actuales. El cierre conserva intacta la instantánea original `ruleSnapshot`, registra `earlyTermination` por separado y muestra la incidencia en el resumen final y en los reportes PDF (incluyendo la sección separada de incidencia al exportar el reglamento).

## ADR-020 — Guardado condicional de marcadores y auditoría

- Cada escritura del torneo en curso compara la revisión leída con `expectedUpdatedAt`. La siguiente revisión avanza al menos un milisegundo aunque el reloj se repita o retroceda. Se reutiliza el contrato de almacenamiento existente.
- El formulario conserva el `recordedAt` que vio al abrir la mesa. El servicio guarda marcador y auditoría en una sola operación. Ante conflicto vuelve a leer y reintenta una vez si la mesa sigue siendo editable y conserva esa versión. Si cambió, el formulario mantiene los datos escritos y pide revisar el marcador vigente.
- El reloj y el avance también comprueban la revisión. Las reparaciones de las copias del navegador usan el mismo bloqueo que las escrituras. Web Locks coordina pestañas y la cola local coordina instancias dentro del mismo contexto JavaScript.
