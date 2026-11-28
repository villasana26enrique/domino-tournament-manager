# Plan de Lanzamiento a Edición Pro (`PLAN_PRO.md`)

> **Estado actual:** La edición Pro está **pausada intencionalmente** (`PRO_MONETIZATION_ENABLED = false` en `src/infrastructure/commercial-config.ts`) mientras la app opera 100% gratis para validar uso y tráfico orgánico. Este plan documenta exactamente cómo activar **Pro** cuando exista demanda real, manteniendo **\$0/mes de costo fijo** y **cero servidores propios**.

---

## 1. Objetivo y Modelo de Negocio (Opción B — Clave Universal)

Activar **Domino Tournament Manager Pro** por **\$10 pago único de por vida**, usando **una sola clave firmada (`DTM-PRO-1....`)** que funciona indistintamente en la versión **Web / PWA** (celular, tablet, Mac, PC) y en el **instalador de Windows (`.exe`)**.

| Capacidad | Gratis (Web / PWA) | Pro (\$10 pago único) |
| :--- | :--- | :--- |
| Formato *Por rondas* y *Clasificatoria + Eliminaciones* | Completo | Completo |
| Reloj de 25 min, sustituciones, auditoría, respaldo | Completo | Completo |
| Límite de jugadores por torneo | Hasta **16 jugadores** | **Ilimitado (17+ jugadores)** |
| Marca del Club (Nombre + Logo en Modo TV) | Marca estándar | **Logo y nombre personalizados** |
| Reportes PDF | Con pie discreto de la app | **Limpios + nombre de tu club** |
| Tarjeta PNG para WhatsApp (`1080×1350`) | Bloqueada (upsell Pro) | **Incluida** |
| Instalador nativo Windows (`.exe` + SQLite local) | Opcional / descarga Pro | **Incluido en el correo de entrega** |

> **Regla financiera del lanzamiento:** **\$0/mes de infraestructura**. GitHub Pages aloja la PWA gratis, la verificación de licencias corre 100% offline con criptografía **Ed25519**, y **Payhip** (*Free Forever*: \$0/mes + 5% por venta concretada) procesa el pago y envía el correo automático con la clave.

---

## 2. Inventario Actual (Qué ya existe vs. Qué falta)

### Ya implementado y probado en el repositorio
- **Verificación offline Ed25519:** `src/infrastructure/license-store.ts` y `src/infrastructure/license-public-key.ts` (usa `globalThis.crypto.subtle`, cero dependencias externas).
- **Llave privada local del desarrollador:** `.keys/ed25519-private.pem` (en tu Mac, protegida en `.gitignore`, nunca subida a GitHub).
- **Emisión unitaria de licencias:** `scripts/issue-license.mjs` (`npm run license:issue`).
- **Interruptor comercial y configuración:** `src/infrastructure/commercial-config.ts` (`PRO_MONETIZATION_ENABLED`, `FREE_MAX_PLAYERS = 16`, `PRO_LAUNCH_PRICE_USD = 10`).
- **UI de activación y marca del club:** `src/ui/components/ProLicenseModal.tsx`, `src/infrastructure/club-branding-store.ts`, `src/infrastructure/pdf-exporter.ts`, `src/infrastructure/share-card-exporter.ts`.
- **Pipeline de compilación Windows NSIS (`.exe`):** `.github/workflows/build-windows.yml`.
- **Pruebas unitarias y E2E listas:** `tests/infrastructure/license-store.test.ts`, `tests/ui/pro-licensing-and-branding.test.tsx` y 4 pruebas E2E de paywall en `tests/e2e/tournament-phase5.spec.ts` (actualmente marcadas como `skip` automático cuando `PRO_MONETIZATION_ENABLED === false`).

### Pendiente por ejecutar en el paso a Pro (4 bloques)
1. **Generador de claves por lotes** para alimentar el inventario automático de Payhip.
2. **Tienda Payhip + correo automático de entrega** (sin programar servidor SMTP ni backend).
3. **Ajuste de UX en `ProLicenseModal` y textos bilingües** explicando con total claridad cómo funciona la licencia y el recuerdo entre dispositivos.
4. **Publicación del Release `v1.0.0` de Windows (`.exe`), compra de prueba con cupón 100% y encendido del interruptor.**

---

## 3. Flujo Completo de Compra, Correo y Activación

```mermaid
flowchart LR
    A["Organizador en la App (Web/PWA o Windows)"] -->|"Click Comprar Pro ($10)"| B["Checkout Payhip (PayPal / Tarjeta)"]
    B -->|"Pago aprobado"| C["Payhip toma 1 clave unica del lote subido"]
    C -->|"Email automatico inmediato"| D["Correo al comprador: Clave DTM-PRO-1 + Guia + Link .exe"]
    D -->|"Pega clave una vez"| E["Validacion offline Ed25519 en el dispositivo"]
    E -->|"Guardado local permanente"| F["Pro activo en Web/PWA y/o Windows .exe"]
```

---

## 4. Cambios Propuestos (4 Bloques Ordenados)

### Bloque 1 — Generador de Claves por Lotes (`scripts/issue-license-batch.mjs`)

Payhip permite subir una lista de claves pre-generadas para entregar exactamente **1 clave única por cada compra**. En lugar de emitir claves una por una, crearemos un generador por lotes seguro y local.

#### [MODIFY] `package.json`
Agregar script:
```json
"license:batch": "node scripts/issue-license-batch.mjs"
```

#### [NEW] `scripts/issue-license-batch.mjs`
- Lee `.keys/ed25519-private.pem` (falla con mensaje claro si no existe).
- Parámetros CLI:
  - `--count 200` (cantidad de claves a emitir, default `100`)
  - `--start 1` (número inicial consecutivo para el titular: `Pro License #0001`, `#0002`, ...)
  - `--batch lote-01` (identificador de lote para el nombre de archivo y nota interna)
  - `--out-dir .keys` (siempre dentro de `.keys/`, carpeta ignorada por Git)
- Genera **dos archivos** en `.keys/`:
  1. **`.keys/payhip-keys-<batch>.txt`:** exactamente 1 token `DTM-PRO-1.<payloadB64>.<sigB64>` por línea, listo para copiar/pegar en Payhip (*License Keys → Upload your own list*).
  2. **`.keys/payhip-keys-<batch>.csv`:** registro local de auditoría con columnas `seq,licenseId,holder,issuedAt,batch` (sin necesidad de exponer los archivos fuera de tu Mac).
- Uso previsto cuando se acerque el agotamiento de inventario en Payhip:
  ```bash
  npm run license:batch -- --count 200 --start 1 --batch lote-01
  # Siguiente reposicion cuando queden ~30 claves en Payhip:
  npm run license:batch -- --count 200 --start 201 --batch lote-02
  ```

#### [MODIFY] `tests/infrastructure/license-store.test.ts`
- Agregar prueba TDD ejecutando `scripts/issue-license-batch.mjs` con una llave temporal en `os.tmpdir()` y verificando:
  - Genera exactamente `--count` líneas únicas no vacías.
  - Todas las claves comienzan con `DTM-PRO-1.` y pasan `verifyProLicenseKey(...)` con `valid: true` y el `holder` esperado (`Pro License #0001`, etc.).

---

### Bloque 2 — Configuración en Payhip y Entrega Automática por Correo (Cero Backend)

> [!IMPORTANT]
> No hace falta programar ningún servidor de envío de correos (Nodemailer, Resend, webhooks ni base de datos). **Payhip** entrega la clave por correo electrónico de forma nativa e inmediata al confirmar cada pago.

#### Pasos operativos en Payhip
1. Crear cuenta en **Payhip** (plan **Free Forever**: **\$0/mes**, comisión 5% por venta, cobro conectado a tu PayPal).
2. Crear el producto digital:
   - **Nombre:** `Domino Tournament Manager Pro — Licencia de por vida (Web + Windows)`
   - **Precio:** `\$10.00` (pago único)
   - **Archivo descargable adjunto:** un PDF liviano `Guia_Rapida_Activacion_Pro.pdf` (que incluya también el enlace oficial al `.exe` de Windows en GitHub Releases para mantener siempre la última versión).
3. En la sección **License Keys** del producto:
   - Activar **"Generate / issue license keys for this product"** → **"Upload your own list"**.
   - Pegar el contenido de `.keys/payhip-keys-lote-01.txt`.
   - Configurar alerta de inventario bajo cuando queden ~30 claves para generar el `lote-02`.
4. Personalizar la **plantilla del correo de recibo / entrega automática** en Payhip con el texto bilingüe siguiente:

```text
¡Gracias por apoyar Domino Tournament Manager! / Thank you for supporting Domino Tournament Manager!

Aquí tienes tu clave Pro de por vida (válida para Web/PWA y Windows .exe):
Your lifetime Pro license key (works on Web/PWA and Windows .exe):

{{license_key}}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CÓMO ACTIVARLA (ESPAÑOL)
1. Abre la app web (https://villasana26enrique.github.io/domino-tournament-manager/) o el programa de Windows (.exe).
2. Presiona "Hazte Pro ($10)" arriba a la derecha.
3. Pega la clave completa (empieza por DTM-PRO-1....) y presiona "Activar Pro".

Descarga opcional para Windows (.exe):
https://github.com/villasana26enrique/domino-tournament-manager/releases/latest

IMPORTANTE — GUARDA ESTE CORREO:
Tu licencia funciona 100% sin internet y queda guardada en tu equipo.
Si cambias de teléfono/PC o borras los datos del navegador, solo vuelve a pegar esta misma clave para reactivar Pro al instante.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOW TO ACTIVATE (ENGLISH)
1. Open the web app (https://villasana26enrique.github.io/domino-tournament-manager/) or the Windows (.exe) app.
2. Click "Get Pro ($10)" in the top-right corner.
3. Paste the full key (starts with DTM-PRO-1....) and click "Activate Pro".

Optional Windows (.exe) installer:
https://github.com/villasana26enrique/domino-tournament-manager/releases/latest

IMPORTANT — SAVE THIS EMAIL:
Your license works 100% offline and stays saved on your device.
If you switch devices or clear browser data, simply paste this same key again to reactivate Pro immediately.
```

> **Canal alternativo opcional (pagos locales en Venezuela):** mantener en el modal un enlace discreto secundario (*"¿Pagas por Pago Móvil / Zelle / USDC?"*) hacia WhatsApp o correo para emitir 1 clave manual con `npm run license:issue -- --name "Nombre del Club"` cuando alguien no tenga PayPal ni tarjeta internacional.

---

### Bloque 3 — Experiencia de Licencia Transparente en la App (`ProLicenseModal` + Config + i18n)

#### [MODIFY] `src/infrastructure/commercial-config.ts`
- Agregar URLs de compra y descarga de Windows junto al interruptor principal:
  ```ts
  export const PRO_MONETIZATION_ENABLED = true; // Activar SOLO en Bloque 4
  export const PRO_PURCHASE_CONFIG = {
    priceUsd: PRO_LAUNCH_PRICE_USD,
    checkoutUrl: 'https://payhip.com/b/<tu-producto>',
    windowsDownloadUrl:
      'https://github.com/villasana26enrique/domino-tournament-manager/releases/latest',
    contactEmail: 'enrique.villasana26@gmail.com',
    whatsappUrl: '',
    usdcWalletNote: '',
    acceptedMethods: {
      en: 'Card · PayPal (Instant email key) · Local options',
      es: 'Tarjeta · PayPal (Clave al correo al instante) · Opciones locales'
    }
  } as const;
  ```

#### [MODIFY] `src/ui/components/ProLicenseModal.tsx`
#### [MODIFY] `src/i18n/en.ts` & `src/i18n/es.ts`
- **Botón principal de compra:** cuando `PRO_PURCHASE_CONFIG.checkoutUrl` está definido, abrir Payhip en pestaña nueva con texto claro:
  - ES: `Comprar Pro ($10) — Entrega inmediata por correo`
  - EN: `Get Pro ($10) — Instant email delivery`
- **Bloque explícito "¿Cómo funciona tu licencia?" / "How your license works":**
  1. **Pago único (\$10):** sin suscripciones ni renovaciones mensuales.
  2. **Una sola clave para todo:** funciona en este navegador, en la app instalada (PWA) y en el instalador de Windows (`.exe`).
  3. **Cómo se recuerda en tu equipo:** la app valida tu clave offline y la guarda localmente. **Guarda el correo de Payhip:** si formateas, cambias de dispositivo o borras datos del navegador, solo vuelves a pegar tu código y recuperas Pro sin volver a pagar.
- **Enlace secundario para descargar Windows (`.exe`):** visible dentro del modal (especialmente útil si el usuario quiere usar la versión de escritorio con SQLite local).
- **Enlace discreto de pago alternativo:** mantiene `mailto:` / WhatsApp solo como opción secundaria para quienes prefieran Pago Móvil, Zelle o USDC.

#### [MODIFY] `LICENSING.md`
- Documentar el nuevo flujo `npm run license:batch` + carga y reposición de inventario en Payhip junto al flujo manual `npm run license:issue`.

---

### Bloque 4 — Publicación Windows `.exe` `v1.0.0`, Prueba Real y Encendido

1. **Compilar y publicar el `.exe` oficial `v1.0.0`:**
   - Crear/subir el tag `v1.0.0` o ejecutar **Actions → Build Windows Installer (`build-windows.yml`)** en `main`.
   - Publicar el instalador NSIS generado en **GitHub Releases (`v1.0.0`)** para que `/releases/latest` apunte siempre al `.exe` vigente.
2. **Prueba real de extremo a extremo en Payhip (compra de \$0 con cupón 100%):**
   - Realizar una compra de prueba usando un cupón de descuento del 100% creado en Payhip.
   - Verificar que llega el correo automático con una clave `DTM-PRO-1....` válida.
   - Probar activación en:
     - Web / PWA publicada (`https://villasana26enrique.github.io/domino-tournament-manager/`)
     - Programa instalado de Windows (`.exe`)
     - Reactivación tras limpiar `localStorage` en modo incógnito.
3. **Encender la monetización en un PR final dedicado:**
   - Cambiar `PRO_MONETIZATION_ENABLED = true` y completar `checkoutUrl` / `windowsDownloadUrl` en `src/infrastructure/commercial-config.ts`.
   - Hacer merge a `main` para desplegar la actualización en GitHub Pages y habilitar las pruebas E2E de Pro.

---

## 5. Plan de Verificación (cuando se ejecute el paso a Pro)

### Pruebas automatizadas
- `npm run typecheck` (0 errores TypeScript estrictos)
- `npm test` (toda la suite Vitest, incluyendo verificación del script `license:batch` y la nueva UI del modal Pro)
- `npm run build` (bundle producción + Service Worker PWA)
- `npm run test:e2e` (las **16/16 pruebas Playwright** activas — con `PRO_MONETIZATION_ENABLED = true` se reactivan automáticamente las 4 pruebas de límite de 16 jugadores, rechazo de claves falsas, activación persistente y branding en modo TV)

### Verificación manual previa al anuncio público
- Compra real con cupón 100% en Payhip → recepción de correo en < 30 segundos.
- Activación de la misma clave en Web/PWA y en `.exe` de Windows.
- Comprobación de que `Enlace de descarga Windows (.exe)` en el modal abre el Release `v1.0.0` sin 404.
- Revisión en móvil (`390px`) de que el modal Pro ampliado no desborda ni oculta botones.

---

## 6. Cuándo ejecutar este plan (Criterio de arranque)

1. **Hoy (sin cambios de código Pro):** mantener la app 100% gratuita para maximizar pruebas reales y recomendaciones boca a boca.
2. **Medición ligera opcional:** cuando quieras saber cuántas personas reales usan la web cada semana, agregar **Cloudflare Web Analytics** (gratis, sin cookies y sin banner).
3. **Respaldo obligatorio previo:** asegurarte de tener copia segura (fuera de esta Mac, p. ej. en gestor de contraseñas o pendrive) de `.keys/ed25519-private.pem` antes de emitir el primer lote para Payhip.
4. **Disparador para ejecutar los 4 bloques:** al ver uso recurrente orgánico (p. ej. decenas de usuarios semanales o organizadores preguntando por personalización / Windows `.exe`), ejecutar este plan en una sola sesión de trabajo.
