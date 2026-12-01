# Plan: migrar el servidor a movimiento libre en tiempo real (2026-11-30)

Decidido con Alejandro: TV fase 1 = **plano 2D simple**; **todo en un piso**; se hace en **sesión nueva**.

## Por qué
El servidor actual es por rondas y por zonas (`PlayerState.zone`, `RoundController`: eligiendo → resolviendo).
El prototipo 3D (`client/proto.html`) es de un solo jugador. Hay que unirlos: posiciones continuas, servidor autoritativo y filtrado de secretos.

## Qué se conserva
Sala con código/QR, reconexión, inventario privado (`hiddenState.ts`), `client.send("privado")`, narración en el log.
`RoundController` se deja para votaciones/rituales (no se borra).

## Pasos
1. **Geometría en el escenario** (`server/src/data/mansion-prueba.json` + `game/scenario.ts`): cada zona gana un rectángulo en metros (x, z, ancho, fondo), puertas entre vecinas y obstáculos (muebles: caja + modelo GLB). Los 8 cuartos quedan en un solo plano. Se valida al cargar (error claro si hay solapes o puertas rotas).
2. **Estado público**: `PlayerState` suma `x`, `z`, `facing` (float32). `zone` pasa a calcularse según la posición. La fase "explorando" reemplaza a "eligiendo/resolviendo" durante la exploración.
3. **Entrada y simulación**: el celular manda `mover {dx, dz, facing}` (la intención, nunca la posición) unas 15 veces por segundo. El servidor simula a 20 Hz con `setSimulationInterval`: velocidad máxima, colisión con paredes/puertas/obstáculos (misma lógica que `client/src/proto/player.ts`, movida a un módulo compartido o duplicada con test). Subir `maxMessagesPerSecond` para soportar esa entrada.
4. **Acciones al instante**: `buscar` funciona estando cerca de un mueble (distancia en el servidor), con unos segundos de duración. La TV narra "Ana registra el ropero…" y el resultado va solo al celular.
5. **Layout al cliente**: el plano (público) se manda al entrar con el mensaje `mapa`, para que celular y TV dibujen lo mismo que el servidor usa para colisionar.
6. **Celular**: reemplazar la UI de botones por la vista 3D del cuarto actual (reusar `src/proto`: room, input, quality), joystick → `mover`, otros jugadores del mismo cuarto interpolados, botón "Registrar" cuando hay un mueble cerca.
7. **TV**: plano 2D (canvas) con los rectángulos, las puertas, un punto por jugador y la narración. El 3D completo en la TV queda para después.
8. **Secretos**: fase 1 = posiciones públicas (la TV las necesita). Después: ocultar posiciones del traidor/fantasma con `StateView` de Colyseus 0.18.
9. **Verificar**: typecheck server + client; 2–3 pestañas de celular + TV en el navegador (playwright vía parallax) moviéndose a la vez; sin atravesar paredes; reconexión mantiene la posición.

## Fuera de alcance (fases siguientes)
Pisos reales (escaleras), TV en 3D, predicción en el cliente, enemigo con IA, minijuegos.
