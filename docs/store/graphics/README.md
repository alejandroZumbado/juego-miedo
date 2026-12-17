# Gráficos Play Store (juego-miedo)

- **Elegido (Alejandro, 2026-12-16): cerradura con ojo rojo.** `icon_512.png` (512, RGB opaco), `adaptive_foreground_432.png` (RGBA, forma dentro del círculo seguro de 264 px), `adaptive_background_432.png` (opaco).
- `variantes/`: las 3 propuestas (vela, cerradura, campana) + `hoja.png`. Se pueden borrar si no se usan.
- Regenerar: `python make_icons.py` (escribe en `variantes/`; luego copiar la cerradura a los nombres de arriba). Sin texto a propósito: el nombre es provisional.
- Filosofía visual: `FILOSOFIA_ICONO.md`.

## Dónde irán con Capacitor (pendiente)
- Opción simple: copiar a `client/assets/icon-foreground.png` (=adaptive_foreground), `icon-background.png` (=adaptive_background), `icon-only.png` (=icon_512) y correr `npx @capacitor/assets generate --android`.
- Eso llena `client/android/app/src/main/res/mipmap-*/ic_launcher*.png` y `mipmap-anydpi-v26/ic_launcher.xml`.
- Play Console → Ficha → Icono de la app: subir `icon_512.png`.
