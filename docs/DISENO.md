# Diseño: juego-miedo

## Visión
- Rol de terror y misterio para grupo (5–10) en una sala.
- Celular = mano privada del jugador. TV = mesa pública.
- Lema de diseño: la TV muestra QUÉ hace cada uno, nunca el RESULTADO.
  - Ej: "Ana forcejea con algo en el ático" + barra de progreso; no dice qué encontró.

## Decisiones (2026-11-16)
- ~~Ritmo mixto (turnos)~~ → **2026-11-16: exploración libre en tiempo real, sin turnos** (Alejandro). El sistema de rondas ya hecho queda por decidir (¿borrar o reusar para votaciones/eventos?).
- Arte: mansiones/casas 2D explorables (vista cenital) + partes 3D dinámicas de AMBIENTE (no personas). Ej.: 3 pasadizos, el central empuja las paredes y daña a quien esté en los laterales; pisadas audibles en el cuarto de al lado (audio direccional).
- **Remoto posible**: no depender de estar en la misma red (servidor accesible por internet a futuro; en prototipo, red local).
- **Narrador automático en la TV**: la TV organiza la partida (turnos, eventos, narración). No hay jugador director.
- **Arte 2D** ilustrado; **minijuegos 3D** (Three.js dentro del cliente web).
- Stack: Capacitor (web TS) para celular, Colyseus para servidor.
- Repo GitHub privado.

## Pantallas
- **TV**: mapa general de la mansión (zonas exploradas), cordura/miedo de cada jugador, enemigo común, eventos narrados, audio ambiente, temporizadores, votaciones (sin mostrar votos individuales).
- **Celular**: personaje y nivel, inventario, mapa propio (niebla de guerra), objetivo secreto, chat privado (alianzas/traición), minijuegos, acciones.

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
