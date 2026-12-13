/**
 * Stress check of the real-time server (needs the server running: preview "server" or
 * `npm run dev` in server/). Run: `npm run probar` (from client/).
 *
 * 1. Three fake players tour every door of mansion-prueba, then walk randomly into walls.
 *    Every sampled position must be inside a room and never inside a wall/furniture box.
 * 2. One player's connection drops (code 4010) while walking; reconnecting must keep
 *    the same seat, room and position.
 * Exit code 0 = all good, 1 = something failed (details printed).
 *
 * The guided tours use mansion-prueba coordinates: update them if the plan changes.
 */
import { Client, type Room } from "@colyseus/sdk";

type Rect = { x: number; z: number; ancho: number; fondo: number };
type Point = [number, number];
/** A place to walk to, or an action to do there. */
type Step = Point | "buscar" | "abrir";

const URL = process.env.SERVIDOR ?? "http://localhost:2567";
const RANDOM_SECONDS = 20;
const TOUR_TIMEOUT_MS = 60_000;
const SEARCH_MS = 3_300;
// Waypoints from the start ring (vestíbulo) through all 7 doors, avoiding furniture.
const TOURS: Step[][] = [
  // biblioteca → estudio (basement key) → back → comedor → cocina → sótano (locked)
  // Swings east of the pulled-out dining chair (comedor 5.2, 4.15) added with the decor.
  [
    [12, 8], [12, 6], [12, 4.5], [10, 3], [8, 3], [6, 3], [4.2, 1.6], "buscar",
    [6, 3], [8, 3], [10, 3], [12, 4.5], [12, 6], [12, 8],
    [9.5, 9], [8, 9], [6, 9], [6.2, 10.8], [4, 11.4], [4, 12.6], [5, 14], [6.5, 15], [7.2, 15], "abrir", [8, 15], [10, 15],
  ],
  // vestíbulo → escalera → ático
  [[14.5, 9], [16, 9], [18, 9], [20, 7.5], [20, 6], [20, 4]],
  // vestíbulo → biblioteca → estudio
  [[12, 8], [12, 6], [12, 4.5], [10, 3], [8, 3], [6, 3]],
];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const failures: string[] = [];

/** Ignores messages this script doesn't care about (the SDK warns on unregistered types). */
function mute(room: Room): Room {
  room.onMessage("privado", () => {});
  room.onMessage("mapa", () => {});
  room.onMessage("objetivo", () => {});
  room.onMessage("resumen", () => {});
  return room;
}

const tv = await new Client(URL).create("mansion", { role: "tv" });
tv.onMessage("locucion", () => {});
const mapReady = new Promise<any>((resolve) => tv.onMessage("mapa", resolve));
tv.send("listo");
const map = await mapReady;
const phones: Room[] = [];
for (const name of ["Ana", "Beto", "Caro"]) phones.push(mute(await new Client(URL).joinById(tv.roomId, { name })));
const players = () => (tv.state.toJSON() as any).players;
await wait(300);
tv.send("empezar");
await wait(200);

// ---------- continuous collision check ----------
const solids: Rect[] = [...map.paredes, ...map.muebles.map((f: any) => f.rect)];
const R = map.jugadorRadio;
const inRoom = (x: number, z: number) =>
  map.zonas.some(({ rect: r }: any) => x >= r.x && x <= r.x + r.ancho && z >= r.z && z <= r.z + r.fondo);
// Same strict test as the server: touching is allowed, overlapping (beyond float noise) is not.
const insideSolid = (x: number, z: number) =>
  solids.some((b) => x > b.x - R + 1e-3 && x < b.x + b.ancho + R - 1e-3 && z > b.z - R + 1e-3 && z < b.z + b.fondo + R - 1e-3);
let samples = 0;
const visited = new Set<string>();
const sampler = setInterval(() => {
  for (const p of Object.values<any>(players())) {
    samples++;
    visited.add(p.zone);
    const where = `${p.name} (${Number(p.x).toFixed(2)}, ${Number(p.z).toFixed(2)})`;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) failures.push(`${p.name}: posición NaN`);
    else if (!inRoom(p.x, p.z)) failures.push(`${where} fuera de los cuartos`);
    else if (insideSolid(p.x, p.z)) failures.push(`${where} dentro de una pared o mueble`);
  }
}, 50);

// ---------- 1a. guided tours through every door ----------
async function tour(room: Room, steps: Step[]): Promise<void> {
  const deadline = Date.now() + TOUR_TIMEOUT_MS;
  for (const step of steps) {
    if (typeof step === "string") {
      room.send("mover", { dx: 0, dz: 0, facing: 0 });
      room.send(step);
      await wait(step === "buscar" ? SEARCH_MS : 200);
      continue;
    }
    const [wx, wz] = step;
    for (;;) {
      const me = players()[room.sessionId];
      const dx = wx - me.x;
      const dz = wz - me.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25) break;
      if (Date.now() > deadline) {
        failures.push(`${me.name} atascado yendo a (${wx}, ${wz}) desde ${me.zone}`);
        room.send("mover", { dx: 0, dz: 0, facing: 0 });
        return;
      }
      room.send("mover", { dx: dx / d, dz: dz / d, facing: Math.atan2(dx, dz) });
      await wait(100);
    }
  }
  room.send("mover", { dx: 0, dz: 0, facing: 0 });
}
await Promise.all(phones.map((room, i) => tour(room, TOURS[i])));

// ---------- 1b. random walking (pushes into walls and furniture) ----------
const end = Date.now() + RANDOM_SECONDS * 1000;
await Promise.all(
  phones.map(async (room) => {
    while (Date.now() < end) {
      const angle = Math.random() * Math.PI * 2;
      const tilt = Math.random() < 0.15 ? 0 : 0.4 + Math.random() * 0.6;
      room.send("mover", { dx: Math.cos(angle) * tilt, dz: Math.sin(angle) * tilt, facing: angle });
      if (Math.random() < 0.05) room.send("buscar");
      await wait(200 + Math.random() * 600);
    }
    room.send("mover", { dx: 0, dz: 0, facing: 0 });
  }),
);
clearInterval(sampler);
const allRooms = map.zonas.map((z: any) => z.id);
const missing = allRooms.filter((id: string) => !visited.has(id));
if (missing.length) failures.push(`cuartos nunca visitados: ${missing.join(", ")}`);
console.log(`Colisiones: ${samples} muestras, cuartos visitados ${visited.size}/${allRooms.length}`);

// ---------- 2. dropped connection keeps the seat ----------
const ana = phones[0];
ana.reconnection.maxRetries = 0; // Reconnect by hand to control timing.
const token = ana.reconnectionToken;
ana.send("mover", { dx: 1, dz: 0, facing: Math.PI / 2 });
await wait(300);
// 4010 = MAY_TRY_RECONNECT (unplanned drop). NOT 4000: that's CONSENTED = leaving for good.
ana.connection.close(4010, "prueba de caída");
await wait(1500);
const whileAway = { ...players()[ana.sessionId] };
await wait(500);
const stillAway = players()[ana.sessionId];
if (whileAway.connected) failures.push("reconexión: el servidor no marcó a Ana como desconectada");
if (Math.hypot(stillAway.x - whileAway.x, stillAway.z - whileAway.z) > 1e-3) failures.push("reconexión: Ana siguió caminando estando caída");
let back: Room | null = null;
try {
  back = mute(await new Client(URL).reconnect(token));
  await wait(500);
  const after = players()[back.sessionId];
  if (back.sessionId !== ana.sessionId) failures.push("reconexión: cambió el sessionId (perdió el asiento)");
  if (!after?.connected) failures.push("reconexión: Ana no figura conectada");
  if (after && (after.zone !== whileAway.zone || Math.hypot(after.x - whileAway.x, after.z - whileAway.z) > 1e-3)) {
    failures.push("reconexión: cambió la posición o el cuarto");
  }
  console.log(`Reconexión: ${after?.zone} (${after?.x.toFixed(2)}, ${after?.z.toFixed(2)})`);
} catch (err) {
  failures.push(`reconexión falló: ${err instanceof Error ? err.message : String(err)}`);
}

for (const room of [back, phones[1], phones[2], tv]) await room?.leave();
if (failures.length) {
  console.error(`FALLÓ (${failures.length}):\n- ${[...new Set(failures)].slice(0, 15).join("\n- ")}`);
  process.exit(1);
}
console.log("OK: nadie atravesó paredes ni muebles, todas las puertas se cruzaron y la reconexión conserva el asiento.");
process.exit(0);
