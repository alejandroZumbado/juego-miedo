# Diseño: juego-miedo

## Visión
- Rol de terror y misterio para grupo (5–10) en una sala.
- Celular = mano privada del jugador. TV = mesa pública.
- Lema de diseño: la TV muestra QUÉ hace cada uno, nunca el RESULTADO.
  - Ej: "Ana forcejea con algo en el ático" + barra de progreso; no dice qué encontró.

## Decisiones (2026-11-16)
- ~~Ritmo mixto (turnos)~~ → **2026-11-16: exploración libre en tiempo real, sin turnos** (Alejandro). El sistema de rondas ya hecho se reusa para votaciones y rituales (ver 2026-11-30).
- ~~Arte: mansiones 2D~~ → **2026-11-30: mansiones en 3D real** (ver abajo). Partes 3D dinámicas de AMBIENTE siguen igual. Ej.: 3 pasadizos, el central empuja las paredes y daña a quien esté en los laterales; pisadas audibles en el cuarto de al lado (audio direccional).
- **Remoto posible**: no depender de estar en la misma red (servidor accesible por internet a futuro; en prototipo, red local).
- **Narrador automático en la TV**: la TV organiza la partida (eventos, narración, votaciones). No hay jugador director.
- ~~Arte 2D~~ → ver "Estilo visual" 2026-11-30. **Minijuegos 3D** (Three.js dentro del cliente web).
- Stack: Capacitor (web TS) para celular, Colyseus para servidor.
- Repo GitHub privado.

## Decisiones (2026-11-30, tras simulación mini en `docs/VALIDACION.md`)
- **Mapa**: TV = mapa general grande (siluetas + niebla compartida); celular = cuarto actual + controles + lo privado. Por qué: que miren la TV y se hablen, no cada uno su celular.
- **Vista cenital** con visión limitada (radio de linterna). El miedo sale de luz, audio direccional y vibración más que del arte.
- **Cordura 0**: no elimina; el jugador pasa a "poseído/fantasma" con otro rol (asusta o sabotea) y sigue jugando.
- **Trampas**: las activan el traidor y el enemigo; el narrador solo en eventos de guion.
- **Rondas ya hechas**: se reusan para votaciones (acusar al traidor) y rituales en grupo.

## Estilo visual (2026-11-30, Alejandro)
- **Realista y detallado**, no "juego pequeño" ni "hecho con IA" (descartados: ilustrado oscuro 2D, pixel art, pintado 2D con IA).
- **Técnica: 3D real en Three.js con cámara cenital fija.** Por qué: sombras reales de la linterna, materiales PBR realistas y look parejo sin depender de generación por IA.
- Assets: modelos/texturas CC0 de Poly Haven + Blender (skill blender-3d-assets) → GLB.
- **TV** renderiza el mapa 3D completo (más potencia). **Celular** solo el cuarto actual, con calidad baja si hace falta (Android 7.0+ = gama baja: vigilar rendimiento).
- Riesgo a validar primero: rendimiento en celular gama baja y peso de los modelos (carga por red).

## Pantallas
- **TV**: mapa general grande de la mansión (siluetas de jugadores, zonas exploradas), cordura/miedo de cada jugador, enemigo común, eventos narrados, audio ambiente, temporizadores, votaciones (sin mostrar votos individuales).
- **Celular**: cuarto actual + controles, personaje y nivel, inventario, mapa propio de pistas, objetivo secreto, chat privado (alianzas/traición), minijuegos, acciones.

## Sistemas
- **Historias**: escenarios en JSON (mapa modular por habitaciones, pistas, eventos, finales). Variedad combinando piezas: misma mansión con otro misterio/culpable/objetivos secretos.
- **Enemigo común**: entidad recurrente en todas las historias, distintas formas; su propio misterio se revela a lo largo de partidas (meta-trama).
- **Alianzas/traición**: objetivos secretos, traidor oculto opcional, intercambio/robo de objetos, mensajes privados.
- **Progresión**: nivel, habilidades y personaje persistentes por jugador (BD).
- **Minijuegos** (celular, tiempo real):
  - Forzar cerradura: girar/deslizar con precisión.
  - Esconderse: no mover el teléfono mientras pasa el enemigo (giroscopio).
  - Ritual en grupo: secuencia sincronizada entre varios.
  - Descifrar: cada uno ve una parte de la pista, deben hablar.
  - Sabotaje: arruinar un ritual sin ser descubierto.

## Arquitectura técnica (propuesta)
- Servidor autoritativo (Node.js + TS + Colyseus). Clientes solo envían intenciones; servidor valida.
- Estado: público / privado por jugador / oculto (solo servidor).
- Celular: web TS + Capacitor → APK Android 7.0+ (API 24); vibración, sensores, pantalla siempre encendida.
- TV: web.

## Riesgos
- Fuga de secretos si el servidor no filtra por jugador.
- Latencia en minijuegos: servidor cercano / red local.
- Volumen de contenido: posible narrador con IA a futuro.
- Propiedad intelectual: todo original.

## Fases
1. Prototipo técnico: sala con código/QR, 2–10 celulares, TV en tiempo real, inventario privado.
2. Partida mínima: 1 mansión, 1 historia, movimiento, 1 minijuego.
3. Sistema de historias + objetivos secretos + traidor.
4. Progresión persistente.
5. Arte, sonido, pulido.
