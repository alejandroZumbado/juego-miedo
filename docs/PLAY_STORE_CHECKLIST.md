# Checklist Play Store: juego-miedo (nombre provisional)

Estado 2026-12-16. ✅ hecho · ❌ falta · ❓ por decidir. Hoy el juego es web (Vercel + server Colyseus en Render); el APK con Capacitor está pendiente (bloque 12 "Empaque" de `docs/PROPUESTA-JUEGO-COMPLETO.md`).

## Bloqueos propios de este juego (leer primero)
- ❌ **Depende del server**: el celular solo funciona conectado a la sala de Colyseus (`render.yaml`, Render gratis). Render gratis se duerme a los 15 min y tarda ~30-60 s en despertar: el revisor de Play puede ver "no conecta" y rechazar por funcionalidad. Antes de enviar: plan que no duerma (o despertarlo durante la revisión) y mensaje claro de "conectando…".
- ❌ **Depende de una TV/pantalla**: la partida se crea en `tv.html` y el celular entra con código/QR. El revisor solo tiene el teléfono. Hace falta: instrucciones de revisión en Play Console ("App access": abrir https://juego-miedo.vercel.app/tv.html en un PC, escanear el QR) y/o un modo demo jugable solo en el celular.
- ❓ **Mínimo de jugadores**: si el celular solo no puede jugar, el revisor no puede probar. Considerar sala de demo con bots (ya existe `scripts/partida-local.ts` local con bots) expuesta solo para revisión.
- ❓ **¿APK o solo web?** La propuesta dice "QR sin instalar gusta más". Play solo tiene sentido si se decide hacer la app (Capacitor).

## Ficha
- ✅ Icono 512 + adaptive: cerradura con ojo (elegido 2026-12-16), `docs/store/graphics/icon_512.png` y `adaptive_*_432.png`; ver README ahí.
- ❌ Feature graphic 1024x500.
- ❌ ≥2 capturas de teléfono (y conviene 1-2 de la TV, marcadas como "pantalla compartida").
- ❌ Descripción corta (≤80) y larga. Bloqueado por el nombre final (`docs/NOMBRES.md`).
- ❓ Nombre final del juego: provisional.

## Políticas
- ❌ Política de privacidad (URL pública): no existe. Datos que maneja: nombre de jugador, código de sala, conexión al server; sin cuentas. Puede vivir en Vercel (`/privacidad.html`).
- ❌ Data safety: sin rellenar (pocas respuestas: nombre visible en la sala, no se guarda; ver `docs/DATA_SAFETY.md` de Tinted Showdown como modelo).
- ❌ Clasificación IARC: cuestionario sin hacer; contenido de terror (sustos, monstruo, traidor) → probable PEGI 12/16. ❓ Intensidad "familiar" (pregunta abierta en INIT).

## Técnico (Android)
- ❌ Capacitor: no agregado (pendiente, decisión de Alejandro).
- ❌ Package id definitivo (p. ej. `com.drixwave.<nombre>`): depende del nombre.
- ❌ Keystore / upload key + backup fuera del repo (repo es PÚBLICO: nunca subir el keystore).
- ❌ AAB firmado, target SDK 36, versionCode (hoy `client/package.json` 1.0.0, sin versionCode).
- ❌ Icono en el proyecto Android: al crear Capacitor, copiar el elegido a
  `client/android/app/src/main/res/mipmap-*/ic_launcher.png` (48/72/96/144/192) y adaptive
  `mipmap-anydpi-v26/ic_launcher.xml` con `ic_launcher_foreground.png` / `ic_launcher_background.png`
  (o `npx @capacitor/assets generate` desde `client/assets/icon-foreground.png` + `icon-background.png`).
- ❓ Permisos: vibración y pantalla encendida (DISENO.md). Sin cámara si el QR se escanea con la app de cámara del sistema.

## Negocio y cuenta
- ✅ Anuncios / IAP: no tiene (progresión solo cosmética, propuesta). Declarar "sin anuncios".
- ❓ Cuenta Play: compartida con los otros juegos Drixwave (ver `PLAY_STORE_ESTADO.md` del coordinador).
- ❌ Prueba cerrada: 12 testers × 14 días si la cuenta es personal. Este juego necesita grupos reales (mín. 3 por partida); encaja con el playtest pendiente.

## Qué tan cerca está
Lejos: falta Capacitor, nombre, política, capturas y resolver cómo el revisor juega sin TV ni amigos. Lo primero útil: playtest con gente → nombre final → Capacitor.
