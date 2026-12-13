# Propuesta: qué falta para que el juego se sienta completo (2026-12-11, BORRADOR)

Base hoy: Cápsula 1 "La última vela" jugable de punta a punta (vela, llaves, dar objetos, ritual, monstruo IA/traidor manual, narrador con voz, sustos, TV 3D). Falta lo que convierte una demo en "un juego": identidad, consecuencias, tensión social, cierre y rejugabilidad.

Criterio de orden: primero lo que el playtest necesita y lo que ya está decidido en `DISENO.md`; al final lo caro o lo que depende del playtest.

## Bloques

| # | Bloque | Por qué importa | Estado de decisión | Tamaño |
|---|---|---|---|---|
| 1 | **Personajes con identidad** | Hoy cada jugador es una cápsula gris sin nombre visible. Sin "quién soy" no hay rol. | Default propuesto (abajo) | M |
| 2 | **Ocultar jugadores de otro cuarto** (celular) | Si te veo a través de paredes, no hay miedo ni sospecha. | El celular YA oculta cuerpos de otro cuarto (`world3d/avatars.ts`); falta confirmar si se refería a otra cosa (¿la luz de su linterna?) | S |
| 3 | **Cordura viva + poseído** | La barra existe y nada la mueve; el monstruo alcanza y no pasa nada al jugador. | Decidido 2026-11-30: cordura 0 = poseído (asusta/sabotea), no eliminado | M |
| 4 | **Final con revelación** | Pantalla final en TV: qué hizo cada uno, qué objetivo secreto tenía, quién era el monstruo. Es el "momento charla" que cierra la partida. | **HECHO 2026-12-12, sin commit** (detalle abajo) | S |
| 5 | **Minijuegos físicos** | Forzar cerradura (deslizar) y esconderse (no mover el teléfono, giroscopio). Los no gamers los entienden (VALIDACION). | Diseñados en DISENO, sin hacer | M |
| 6 | **Traidor + votación** | Tensión social, el gancho más pedido. Reusa rondas para votar. | Fase 3, A/B en PROPUESTA-CAPSULA-1; **tras playtest** | L |
| 7 | **Intensidad familiar / normal / extremo** | Grupos con niños; controla sustos/gore/voz. Se elige en la TV al crear partida. | Propuesto en VALIDACION, sin confirmar | S |
| 8 | **Inicio y tutorial jugando** | Pantalla de título, unirse, elegir personaje, primeros 60 s guiados ("mueve el joystick", "registra el sofá"). | Nuevo | S–M |
| 9 | **Audio de verdad** | Grabaciones CC0 (pasos, puertas, respiración) + música por tensión. Hoy todo sintetizado. | Abierto (INIT 7) | M |
| 10 | **Rejugabilidad** | Variación por piezas en la misma mansión: objetos en otros muebles, otro orden del ritual, otros objetivos secretos. Después, cápsula 2. | Diseñado (DISENO "Historias") | M–L |
| 11 | **Progresión cosmética** | Desbloquear aspectos/accesorios de personaje (no poder). Necesita guardar datos por jugador. | Propuesto en VALIDACION | L |
| 12 | **Empaque** | Nombre final, ícono, APK Capacitor (opcional: QR sin instalar gusta más), página de inicio. | Abierto | M |

S = horas, M = 1–2 sesiones, L = varias.

## Bloque 1 en detalle: personajes (HECHO base 2026-12-11, sin commit)
Hecho: 10 personajes (`server/src/game/characters.ts`, 1 por asiento), asignación al entrar, cambio en sala de espera (msg `personaje`), catálogo en el plano (`personajes`), figura 3D en código (`client/src/world3d/figure.ts`, color del personaje, brazos/piernas al caminar), TV "Ana · Pianista" con su color (lista, etiqueta 3D, mapa 2D), celular "Eres Pianista" + selector (`phone/cast.ts`). Probado en navegador con 2 celulares + TV.
Falta: retrato 2D en la ficha; modelos GLB realistas; narración con oficio.


**Default propuesto (cambiable sin tirar trabajo):**
- **10 personajes fijos originales (1 por asiento)**: oficio, color de acento y una frase; el jugador conserva su propio nombre. Al unirse, el celular asigna uno libre; se puede cambiar en la sala de espera.
  - Solo cosmético por ahora (sin habilidades): no toca el equilibrio antes del playtest.
- **Cuerpo 3D**: figura humana armada en código (cabeza, torso con abrigo, piernas que se mueven al caminar, sombra), con el color del personaje en una prenda. Se lee bien desde la cámara cenital y pesa 0 KB.
  - Después: cambiar a modelos GLB riggeados (Blender MCP / CC0) sin tocar el resto: la clase `Avatar` es el único punto de cambio.
- **TV**: el nombre del personaje junto al jugador; narración "Ana (la Médium) registra el sofá".
- **Celular**: ficha del personaje arriba (nombre, oficio, color).

**Por qué figura en código y no GLB ya:** los CC0 riggeados gratuitos que hay son low-poly/cartoon (choca con el estilo realista decidido) y uno realista implica modelar y riggear en Blender (varias sesiones). La figura en código da identidad hoy y no bloquea el modelo bueno después.

## Bloque 4: final con revelación (HECHO 2026-12-12, sin commit)
- Servidor `game/chronicle.ts`: anota en secreto qué hizo cada uno; al terminar manda `resumen` a todos (y otra vez al recargar).
- TV `tv/reveal.ts`: una placa por jugador (hallazgos, acciones, título) y quién manejó al monstruo. Caben 10 en 1280×720.
- Celular `phone/mySummary.ts`: solo tu noche.
- Falta: objetivos secretos por jugador (no existen aún; llegan con el traidor, bloque 6).

## Orden propuesto
1. Bloque 1 (personajes) → 2 (ocultar) → 4 (final con revelación) → 8 (inicio/tutorial). Con eso, **playtest**.
2. Tras playtest: 3 (cordura) → 5 (minijuegos) → 6 (traidor) → 7 (intensidad).
3. Luego: 9, 10, 11, 12.

## Preguntas para Alejandro
- ¿Personajes fijos con identidad (default) o "cada uno es él mismo" con color?
- ¿Figura en código ahora y modelos GLB realistas después (default), o invertir ya en modelos?
- ¿Final con revelación completa (objetivos secretos y quién fue el monstruo)?
- ¿Intensidad familiar/normal/extremo entra?
