# Platica (Versión Pública) — Aprendizajes y Registro de Modificaciones

> Archivo vivo (sin claves secretas ni datos privados). Se consulta antes de modificar y se actualiza tras cada cambio verificado.

## Lecciones técnicas clave

1. **Modo Voz en Opera (Mac) e iOS PWA (`v1beta/interactions`):**
   - Opera en macOS expone `window.webkitSpeechRecognition`, pero dispara `onerror` (`network`) asíncronamente al carecer de cuota privada de Chrome Speech API. Grabar siempre audio real con `MediaRecorder` en primer plano evita quedarse sin respaldo cuando falla `SpeechRecognition`.
   - `stopVoiceCapture()` debe ser `async` y esperar (`await`) `MediaRecorder.onstop` + `FileReader.onload` antes de validar `R.audio` al pulsar «Analizar voz».
   - El enum `AudioContentMimeType` de Gemini Interactions API (`/v1beta/interactions`) acepta `audio/m4a`, `audio/aac`, `audio/webm`, `audio/ogg`, `audio/wav` y `audio/mp3`, pero **no** `audio/mp4` (que devuelve `MediaRecorder` en Safari/iOS). Normalizar siempre `audio/mp4` → `audio/m4a`.
2. **Bloqueo de copiado manual sin romper formularios:**
   - Aplicar `user-select: none` globalmente excepto en `input, textarea, [contenteditable="true"]`, e interceptar `copy`/`cut` en `document` (`e.preventDefault()`). `navigator.clipboard.writeText()` en los botones dedicados (p. ej. `#calcOutBtn`) no dispara el evento `copy` del DOM y sigue funcionando normalmente.
3. **Migración segura en `Platica_Stats` (`stats-script/Code.gs`):**
   - Usar `ensureHeaders_()` para anexar nuevas columnas al final de la fila 1 de `Eventos` y `Usuarios` sin alterar las columnas históricas `1..16` / `1..13`.
4. **Panel privado `Platica Stats` como PWA en iPhone (`stats-web/` + `#c=`):**
   - Mantener cero claves y cero URLs en `stats-web/index.html` (publicado en `platica-stats-carlos.surge.sh`), omitir `"start_url"` en `stats-web/manifest.webmanifest` y escuchar también `hashchange` para que Safari conserve el hash `#c=` al usar *Añadir a pantalla de inicio* (dado que iOS aísla `localStorage` entre Safari y la PWA instalada).
   - El enlace privado `#c=` vive únicamente en local dentro de `SECRETS.local.md` (excluido por `.gitignore` y `.surgeignore`).

5. **Liquid Glass GPU-safe (`v1.2.0`) y selector `$$` en segmentos:**
   - Evitar `backdrop-filter: url(#svg-displacement)` con `<feImage>` en `<svg width="0" height="0">` y exceso de capas simultáneas con `backdrop-filter` (bloquea el compositor Skia en Chromium WebView). Reservar `backdrop-filter` real para cromo flotante y modales (`.topbar`, `.tabbar`, `.sidebar`, `.card.hero`, `.fab`, `.overlay`/`.sheet`), aplicar biseles Fresnel multicapa + cáustica reactiva al puntero en tarjetas, y dormir `requestAnimationFrame` en reposo (`SpringGlassLens`).
   - En `#expDestSeg`, usar siempre `$$('#expDestSeg button').forEach(...)` (no `$('#expDestSeg button')`, que devuelve un único nodo).

## Registro de versiones (`v1.x.x`)

- **2026-12-07 (`v1.1.0`):**
  - Actualizados logos oficiales (`icons/banks/*.png`, cacheados en `sw.js` `platica-pub-v1.1.0`) y ampliado el catálogo a **15 bancos de Venezuela** (incorporando `Banco Digital de los Trabajadores - BDT`, `Banco Exterior`, `Banco Plaza`, `Banco Activo` y `Venezolano de Crédito`, con soporte de alias `Bicentenario` → `BDT`) y **5 plataformas Cripto/Wallet** (`Binance USDT/USDC`, `Zinli`, `Wally Tech`, `PayPal` y `Airtm`), con chips de filtro rápido en Onboarding y `+ Cuenta`.
  - Reparado el modo **Voz** en `+ Registrar` (`MediaRecorder` primario + `await stopVoiceCapture()` + normalización MIME `audio/m4a` / `audio/webm`).
  - Bloqueada la selección y copia manual de textos en la interfaz, dejando habilitada únicamente la copia por botones configurados.
  - Rediseñado el **Reporte Ejecutivo en PDF** (`generateBrandExecutivePdfBlob` para descarga y Google Drive + `#pdfPrintSheet` para impresión) replicando la estructura ejecutiva de la versión personal y la estética del Manual de Marca `v1.1` (`#FAF6F2`, cabecera `#120C08` con imagotipo vectorial custom `Platica`, 4 KPIs, 2 columnas de cuentas/categorías con barras proporcionales y compromisos).
  - Añadido pop-up automático de **Novedades `v1.1.0`** (`#whatsNewOverlay`) al ingresar, con botón `×` para cerrar y persistencia por versión (`pp.whatsnew.v1`).
  - Ampliada la telemetría anónima y el panel privado `stats-dashboard.local.html` + `stats-script/Code.gs` para recibir nombres limpios de **cuentas personalizadas**, mostrar el embudo **Hasta dónde llegan los usuarios** en `Funciones / Export`, contabilizar usuarios **Google vs Local** y registrar cuántos usuarios **negaron compartir sus datos anónimos** (`telemetry_consent`).
- **2026-12-10 (`v1.2.0`):**
  - Incorporado el motor **Liquid Glass** nativo (mismo de la versión personal `fz-v13`): cromo de cristal en topbar/tabbar/sidebar/hero/FAB/modales, biseles Fresnel en tarjetas, onboarding y exportación, lentes con física de resorte en `#tabbar`, `#resCurSeg`, `#calcPairSeg`, `#histModeSeg` y `#expDestSeg`, y riel **«Desliza el cristal para borrar →»** dentro de la nueva confirmación en dos pasos `#movDetConfirmBox` (reemplaza `confirm()` nativo).
  - Pop-up `#whatsNewOverlay` rediseñado como **«Nuevo diseño Liquid Glass»** (`APP_VERSION`/`WHATS_NEW` `v1.2.0`, banner `.wn-lg-banner`, botón `Explorar Liquid Glass` y `×`), mostrado automáticamente una vez por versión (`pp.whatsnew.v1`) y desde Ajustes → «Ver novedades».
  - Corregido `$` → `$$` en `#expDestSeg`. `sw.js` subido a `platica-pub-v1.2.0`. Verificado en `390×844` y `1280×900` con `0` errores JS y `0 px` de overflow.
- **2026-12-16 (`v1.3.0`):**
  - **Tasas siempre actualizadas en vivo:** `fetchPublicTasas()` ahora consulta primero `raw.githubusercontent.com/fotosamorir/Platica-Publica/main/tasas.json` (actualizado diariamente por GitHub Actions sin depender de republicar en Surge), con respaldo local `./tasas.json` y consulta en vivo a `ve.dolarapi.com` (`oficial` + `paralelo`) cuando falta el corte de hoy o al pulsar el nuevo botón **`↻ Actualizar tasas`** en `#ratesToday`.
  - **Sección Tasas enfocada en el día:** `#ratesToday` muestra únicamente la tasa vigente del día; el desplegable `#tasasHistWrap` no renderiza la lista mientras permanece cerrado y abre por defecto en modo `Fecha` (1 registro), conservando los botones `Fecha`, `Rango` y `General`.
  - **Norma Pago Móvil a RIF Jurídico (`J`) sin comisión:** incorporada en el prompt de Gemini (`callGeminiDirect`), en `ensurePagoMovilCommissions` (`isRifJuridicoItem`) y en `renderDrafts` (`RIF Jurídico (J) · sin comisión bancaria`).
  - Actualizados `APP_VERSION` / `WHATS_NEW` a `v1.3.0` y `sw.js` a `platica-pub-v1.3.0`. Verificado sintaxis JS en Node y despliegue en GitHub + Release `v1.3.0` + Surge (`platica-publica.surge.sh`).
