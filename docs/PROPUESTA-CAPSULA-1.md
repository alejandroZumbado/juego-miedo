# Propuesta: primera cápsula + traidor (BORRADOR, 2026-11-30)

> Todo aquí es **propuesta por decidir** (Alejandro). Nada está implementado.
> Sigue `DISENO.md` → Fases: fase 2 = "partida mínima: 1 mansión, 1 historia, movimiento, 1 minijuego";
> fase 3 = objetivos secretos + traidor. Usa la mansión y los objetos que ya existen en `server/src/data/mansion-prueba.json`.

## 1. Cápsula 1: "La última vela" (fase 2)

**Premisa (original):** la dueña de la casa desapareció dejando una vela encendida en el vestíbulo.
Algo atado a un medallón vive en el sótano. Los jugadores deben hacer un ritual de destierro en el
ático antes de que la vela se consuma. Es la primera aparición del **enemigo común** (meta-trama).

**Duración:** 30 min o menos: la vela se consume en la TV, **sin números** (decidido 2026-12-03), y arde más rápido por el monstruo y algunos sustos. Mínimo 3 jugadores. Enseña jugando, sin manual.

**Cadena de objetivos** (el objetivo actual se ve SIEMPRE en el celular, como propone `VALIDACION.md` §3):

| # | Objetivo en el celular | Dónde / cómo | Enseña |
|---|---|---|---|
| 1 | "Busca algo que explique qué pasó" | Biblioteca: *Diario rasgado* (indica el ritual y que la llave está en el estudio) | Explorar y registrar |
| 2 | "Encuentra la llave del sótano" | Estudio: *Llave oxidada* | Seguir una pista |
| 3 | "Abre el sótano" | Puerta cocina↔sótano **cerrada con llave**; quien tiene la llave la abre | Usar objetos |
| 4 | "Recupera el medallón" | Sótano: *Medallón frío*. Al tomarlo: evento del narrador + primera aparición del enemigo (susto, baja cordura) | Tensión |
| 5 | "Reúnan sal, fósforos y la vela en el ático" | Cocina: *Sal*, *Fósforos*; Vestíbulo: *Vela gastada*; Ático: *Carta sellada* (lore) | Repartirse y cooperar |
| 6 | "Hagan el ritual juntos" | Ático, todos presentes: **minijuego ritual en grupo** (secuencia sincronizada) | El 1er minijuego |

**Finales:** ritual completo antes de que se apague la vela = victoria. Vela apagada = derrota
(narración del enemigo, que vuelve en la siguiente cápsula). *Muñeca sin ojos* y *Cuchillo de plata* = objetos de ambiente/pistas falsas.

**Ayuda a casuales:** si nadie avanza en 60 s, el narrador da una pista del objetivo actual (`VALIDACION.md` §3).

### Sistemas nuevos que pide esta cápsula
1. **Objetivos de historia:** pasos en el JSON de la cápsula, el servidor avanza el paso y lo manda al celular.
2. **Botín fijo por mueble** (hoy es al azar por cuarto): la pista tiene que estar donde la historia dice.
3. **Puertas con llave:** una puerta cerrada es pared hasta que alguien con la llave la abre (cambia colisión + plano).
4. **Usar/dar objetos:** abrir puerta con llave; pasarle un objeto a otro jugador cercano.
5. **Temporizador público (vela)** y **eventos del narrador** por guion (al tomar el medallón).
6. **Minijuego ritual en grupo** (usa las rondas ya hechas: todos confirman a tiempo).
7. **Cordura:** el susto del enemigo la baja (cordura 0 = poseído, ver `DISENO.md`; puede esperar a fase 3).

**Orden sugerido:** 2 → 1 → 3 → 4 → 5 → 6 (cada uno se prueba solo con `npm run probar` + navegador).

## 2. Traidor (fase 3, después del playtest de la cápsula 1)

Base ya decidida: traidor **opcional, desde 5 jugadores**; activa **trampas**; las **rondas** se reusan para **votar**; la TV dice QUÉ hace cada uno, nunca el resultado.

| Tema | Opción A | Opción B |
|---|---|---|
| Cómo gana | La vela se apaga (el ritual falla) | Además, sacar el medallón de la casa |
| Poderes | Sabotear el ritual (minijuego) + 2 trampas por partida | A + esconder un objeto clave en otro mueble |
| Cómo se le descubre | Narración pública ("Beto registra la alacena…") + objetos que faltan | A + el diario revela una pista sobre el traidor |
| Votación | 1 acusación por partida, en cualquier momento (la pide cualquiera desde el celular) | Votación fija al llegar al paso 5 |
| Si aciertan | El traidor queda inmovilizado 2 min | El traidor pasa a "poseído" (sigue jugando con otro rol) |

Técnico: aquí entra el **paso 8** pendiente de `PLAN-TIEMPO-REAL.md` (ocultar con `StateView` lo que el traidor no debe filtrar) y el rol secreto se manda por `privado`, nunca en el estado público.

## Decisiones (1–3 respondidas por Alejandro 2026-12-01)
- **Decidido:** cápsula tal cual, vela 30 min, botín fijo por mueble.

1. ¿Te sirve la cápsula "La última vela" como partida mínima (o cambiamos premisa/objetos)?
2. ¿30 min de vela está bien para la primera?
3. ¿Botín fijo por mueble desde ya (necesario para pistas)?
4. Traidor: ¿opción A o B en cada fila (o mezcla)?
