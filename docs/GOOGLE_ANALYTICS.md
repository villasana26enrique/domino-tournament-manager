# Guía de configuración de Google Analytics 4 (GA4)

Esta guía explica cómo activar la medición básica y respetuosa con la privacidad en **Domino Tournament Manager** (GitHub Pages) sin modificar múltiples archivos ni exponer datos de torneos o jugadores.

> **Importante:** **Google Search Console** y **Google Analytics 4** son herramientas independientes. La etiqueta `<meta name="google-site-verification" ...>` ya presente en `index.html` sigue intacta y no debes tocarla al activar GA4.

---

## 1. Cómo crear una propiedad de Google Analytics 4

1. Entra en [analytics.google.com](https://analytics.google.com/) con tu cuenta de Google.
2. Si es tu primera vez, haz clic en **Empezar a medir**; si ya tienes cuenta, ve a **Administrar** (ícono de engranaje abajo a la izquierda) → **+ Crear → Propiedad**.
3. Escribe el nombre de la propiedad (por ejemplo, `Domino Tournament Manager`), elige tu zona horaria (por ejemplo `(GMT-04:00) Venezuela`) y moneda (`USD`), y pulsa **Siguiente**.
4. En tipo de negocio elige **Juegos** o **Deportes**, tamaño **Pequeño**, y selecciona objetivos básicos como **Examinar el comportamiento del usuario**.
5. **Recomendación de privacidad:** cuando pregunté por funciones publicitarias o **Google Signals**, déjalas **desactivadas** (el código también las desactiva explícitamente con `allow_google_signals: false` y `allow_ad_personalization_signals: false`).

---

## 2. Cómo agregar un flujo de datos web

1. Al terminar de crear la propiedad (o en **Administrar → Flujos de datos**), elige **Web**.
2. En **URL del sitio web** escribe exactamente:
   - Dominio/URL: `https://villasana26enrique.github.io/domino-tournament-manager/`
   - Nombre del flujo: `GitHub Pages Web`
3. Deja la **Medición mejorada** activada si lo deseas (o déjalo mínimo) y pulsa **Crear y continuar**.

---

## 3. Dónde obtener el identificador `G-XXXXXXXXXX`

1. Justo después de crear el flujo web se abrirá **Detalles del flujo web**.
2. Copia el **ID de medición** que empieza por **`G-`** (por ejemplo `G-ABC123XYZ9`).
3. **No necesitas** copiar ningún fragmento `<script>` manual: la aplicación ya incluye una integración centralizada en `src/infrastructure/analytics.ts`.

---

## 4. Cómo configurar ese identificador en el despliegue

Tienes dos formas, ambas sin editar código ni comprometer secretos (un ID de medición `G-...` es un identificador público de envío, no una clave privada):

### En producción (GitHub Pages — recomendado)
1. En tu repositorio de GitHub entra a **Settings → Secrets and variables → Actions**.
2. Cambia a la pestaña **Variables** (no hace falta usar Secrets para `G-...`) y pulsa **New repository variable**.
3. Rellena exactamente:
   - **Name:** `VITE_GA_MEASUREMENT_ID`
   - **Value:** tu ID real `G-...` (sin espacios)
4. Pulsa **Add variable**.
5. Ve a la pestaña **Actions → Deploy Web Preview to GitHub Pages → Run workflow → Run workflow** (o haz push/merge a `main`). El workflow pasará `VITE_GA_MEASUREMENT_ID` automáticamente a `npm run build`.

### Para probar localmente (opcional)
1. Crea un archivo `.env.local` (ignorado por Git) con:
   ```env
   VITE_GA_MEASUREMENT_ID=G-TU_ID_REAL
   ```
2. Ejecuta `npm run build && npm run preview`.

> Si `VITE_GA_MEASUREMENT_ID` está vacío o mantiene el texto de ejemplo `G-XXXXXXXXXX`, la app **no carga** `gtag.js` ni muestra el aviso de estadísticas.

---

## 5. Cómo comprobar que llegan visitas y clics del CTA

Recuerda que por privacidad la aplicación **no carga Google Analytics** mientras el visitante no pulse **Aceptar** en el aviso discreto de estadísticas (y siempre lo mantiene apagado dentro de la app de escritorio Tauri).

1. Abre la web publicada en una ventana limpia (o pulsa **Privacidad y estadísticas** en el pie de página) y haz clic en **Aceptar** en el banner.
2. En GA4 entra a **Informes → Tiempo real** (tarda ~10–30 segundos en reflejarse).
3. Visita `/`, `/guia/`, `/en/`, `/en/guide/` y haz clic en **«Crear torneo gratis»** o **«Create a Free Tournament»** para llegar a `/app/`.
4. En **Tiempo real** (en concreto en la tarjeta **Recuento de eventos por nombre de evento**) y en **Administrar → DebugView** si usas la extensión *Google Analytics Debugger* verás:
   - Eventos `page_view` con rutas limpias (`/domino-tournament-manager/`, `/domino-tournament-manager/guia/`, `/domino-tournament-manager/app/`, sin parámetros `?` sensibles).
   - El evento personalizado **`create_tournament_cta_click`** con los parámetros no sensibles `cta_language` / `language` (`es` o `en`) y `cta_location` (`hero`, `bottom_cta` o `guide_cta`).

### Verificación técnica en red (`g/collect`) desde el navegador

Si quieres confirmar exactamente qué sale por red antes de esperar a los informes agregados de GA4:

1. Abre las herramientas de desarrollo del navegador (**DevTools → Red / Network**), activa **Conservar registro / Preserve log** y filtra por `g/collect`.
2. Acepta estadísticas y entra en una URL con query string de prueba (por ejemplo `/app/?qa_marker=prueba`). Al aplicar `gtag('set', ...)` antes de `gtag('js', ...)`, el parámetro `dl` (y `dr` si aplica) de **todas** las peticiones salientes (tanto eventos automáticos como manuales) contendrá únicamente `origen + ruta` sin `?qa_marker=prueba` ni `#fragmento`.
3. En `/` y en `/en/`, pulsa el botón CTA **«Crear torneo gratis»** o **«Create a Free Tournament»**. Para no retrasar la navegación ni depender de timers que GA4 agrupa en lotes de 5 s antes de descargar la página, la navegación en la misma pestaña traspasa de forma efímera el CTA por `sessionStorage` y lo emite de inmediato al abrir `/app/` justo antes del `page_view` de `/app/`. Verás la petición real a `g/collect` con `en=create_tournament_cta_click`, `ep.cta_language` (`es` o `en`), `ep.cta_location` (`hero`, `bottom_cta` o `guide_cta`) y el `dl` limpio de la página de origen (`/` o `/en/`). Si estás sin internet o sin consentimiento, el enlace navega en 0 ms sin bloquear la experiencia offline.

---

## 6. Cómo interpretar las métricas básicas

- **Descubrimiento vs. uso real:** compara las visitas a `/` (y `/en/`) contra las visitas a `/app/` y el conteo de **`create_tournament_cta_click`**. Eso te indica cuánta gente lee la landing y cuánta da el paso real de crear un torneo.
- **Idiomas y guías:** compara vistas de `/` vs `/en/` y `/guia/` vs `/en/guide/` para saber en qué idioma y contenido hay mayor interés.
- **Procedencia del tráfico:** en **Informes → Adquisición → Adquisición de tráfico** verás si los usuarios llegan desde Google (`google / organic`), enlace directo (`(direct)`), GitHub, WhatsApp o redes.
- **Países y dispositivos:** en **Informes → Atributos de usuario / Tecnología** verás el desglose agregado de países y móvil vs escritorio (útil para validar si el público entra mayormente desde Latinoamérica y teléfono).

---

## 7. Qué datos recopila y cuáles están excluidos

### Datos recopilados (solo tras consentimiento explícito del visitante)
- Páginas públicas visitadas (`/`, `/en/`, `/guia/`, `/en/guide/`, `/app/`), con query strings eliminadas.
- Clics en los botones **«Crear torneo gratis»** / **«Create a Free Tournament»** (`language` y `cta_location`).
- Referente de llegada, país aproximado y tipo de dispositivo agregados por GA4.

### Datos estrictamente excluidos (NUNCA salen del navegador)
- Nombres de participantes y listas pegadas.
- Nombres de torneos, semillas, formatos o configuraciones.
- Marcadores, tablas de clasificación, llaves ni estadísticas de partidas.
- PIN del organizador, claves Pro o marca de club.
- Contenido de copias JSON ni parámetros de URL con información sensible.
- `User-ID`, `Google Signals`, personalización de anuncios o cookies publicitarias.
- La aplicación de escritorio Windows (`.exe` Tauri) mantiene GA4 **siempre desactivado**.
