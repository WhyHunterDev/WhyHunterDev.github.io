# Xyro Fans para Windows

App de escritorio del creador. Muestra su comunidad (fans, tops, actividad, nuevos) y,
cuando transmite, lee sus lives de **TikTok, Twitch y Kick** y suma puntos a sus fans en
Xyro Fans. Trae overlays para OBS (top de fans, alertas y cartel del código).

## Cómo se vincula
1. El creador entra a `/fans/panel` en la web → «App Xyro Fans para Windows» → **Sacar código** (8 letras, 10 min, un solo uso).
2. Lo escribe en la app. La web le da a esa PC un token propio (en la base solo queda su hash, tabla `fans_apps`).
3. La app manda los eventos a `POST /api/fans/eventos` con ese token. Una app solo puede sumar en la comunidad de su creador.
4. El fan escribe una vez su código de 4 dígitos en el chat del live; la base recuerda su usuario (`vinculos_live`).

## Puntos (supabase/fans-puntos-v2*.sql, premian la fidelidad)
Minuto visto 1 pt (máx. 240/día) · comentario 1 pt (1 por minuto, 60/día) · like 1 pt (20/día) · follow 10 (una vez) ·
sub 50 (1/día) · regalo: valor completo al ranking de apoyos, pero solo 1 de experiencia por cada 10 (máx. 100/día) ·
racha de lives seguidos: 5 × días (máx. 35).

## Conectores
- **Twitch**: chat IRC anónimo (mensajes, bits, subs). Sin login.
- **Kick**: Pusher público de kick.com (mensajes, subs, Kicks). El id del chat se lee de la API pública.
- **TikTok**: `tiktok-live-connector` (no oficial; usa el servidor de firmas de Euler Stream). Puede fallar si TikTok cambia algo.

## Desarrollo
```
npm install
npm start                                   # usa https://creators.xyrostudio.net
XYRO_FANS_SERVIDOR=http://localhost:3000 npm start
XYRO_FANS_SIMULAR=1 npm start               # eventos falsos para probar sin estar en vivo
npm test
```
Overlays locales: `http://127.0.0.1:4777/overlay/top`, `/overlay/alertas`, `/overlay/codigo`.

## Instalador
Se arma en GitHub Actions (`.github/workflows/xyro-fans-windows.yml`, Windows) porque wine no corre en la nube.
Sale `XyroFans-Setup.exe` + `latest.yml`; se suben al release fijo `xyro-fans` de `WhyHunterDev/WhyHunterDev.github.io`
(se reemplazan los archivos en cada versión; la app se actualiza sola leyendo `latest.yml` de ahí).
Descarga directa: https://github.com/WhyHunterDev/WhyHunterDev.github.io/releases/download/xyro-fans/XyroFans-Setup.exe
