# Platica (Versión Pública) — Reglas del Proyecto

Proyecto: **Platica** (`Platica · Finanzas Personales`), PWA multiusuario de finanzas personales 100% privada en el dispositivo del usuario (IndexedDB), con tasas BCV/Binance automatizadas, 15 bancos de Venezuela, 5 plataformas Cripto/Wallet y panel privado de analítica anónima (`Platica Stats`).

- **Repositorio GitHub:** `https://github.com/fotosamorir/Platica-Publica` (rama `main`)
- **Producción (Surge):** `https://platica-publica.surge.sh`
- **Idioma de UI y respuestas:** Español

## Regla obligatoria de Versionado (`v1.x.x`)

- La versión general de la app y sus etiquetas/releases en GitHub siguen estrictamente **`v1.x.x`** (actualmente `v1.1.0`).
- **Solo incrementar el nivel menor o parche (`v1.x.y`)** en mejoras incrementales, correcciones, catálogos o ajustes visuales.
- **NUNCA** pasar al siguiente nivel mayor (`v2.0.0`) salvo cuando se incorporen funciones que cambien drásticamente el funcionamiento de la app o cuando Carlos lo indique explícitamente.
- Cada actualización visible al usuario debe actualizar `APP_VERSION` y `WHATS_NEW` en `index.html` (mostrando el pop-up con botón `×` al ingresar), `VERSION` en `sw.js`, y publicar el tag/release correspondiente en GitHub.

## Privacidad y Despliegue

- `stats-dashboard.local.html`, `*.local.md`, `.env`, `AGENTS.md`, `LEARNINGS.md`, `scripts/`, `stats-script/` y `guia/` permanecen excluidos de Surge mediante `.surgeignore`.
- Nunca cachear APIs de Google, Apps Script ni Gemini en `sw.js`.
