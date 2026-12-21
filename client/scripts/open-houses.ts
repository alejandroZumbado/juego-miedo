/**
 * Check of the list of open rooms (needs the server running: preview "server" or `npm run dev` in server/).
 * Run: `npm run probar:lista` (from client/). Exit code 0 = all good.
 */
import blocked from "../../server/src/data/nombres-bloqueados.json" with { type: "json" };
import { cleanPlayerName } from "../../server/src/game/playerName.ts";
import { Client, type Room, type RoomAvailable } from "@colyseus/sdk";

const URL = process.env.SERVIDOR ?? "http://localhost:2567";
const VERSION = 1;
const TIMEOUT_MS = 15000; // online, the host proxy takes ~10 s to notice a dropped connection
let failures = 0;

function check(ok: boolean, what: string): void {
  if (!ok) failures++;
  console.log(ok ? "OK " : "MAL", what);
}

/** Waits for the condition instead of a fixed time; the list arrives a moment after each change. */
async function until(what: string, condition: () => boolean): Promise<void> {
  const limit = Date.now() + TIMEOUT_MS;
  while (!condition() && Date.now() < limit) await new Promise((r) => setTimeout(r, 25));
  check(condition(), what);
}

async function watch(version: number): Promise<Map<string, RoomAvailable>> {
  const seen = new Map<string, RoomAvailable>();
  const lobby = await new Client(URL).joinOrCreate("lobby");
  lobby.onMessage("rooms", (rooms: RoomAvailable[]) => {
    seen.clear();
    for (const room of rooms) seen.set(room.roomId, room);
  });
  lobby.onMessage("+", ([id, room]: [string, RoomAvailable]) => seen.set(id, room));
  lobby.onMessage("-", (id: string) => seen.delete(id));
  lobby.send("filter", { name: "mansion", metadata: { version } });
  return seen;
}

function mute(room: Room): Room {
  room.onMessage("*", () => {});
  return room;
}

const createTv = async (options: object = {}) => mute(await new Client(URL).create("mansion", { role: "tv", ...options }));
const enter = async (code: string, name: string, fromList = false, device?: string) =>
  mute(await new Client(URL).joinById(code, { name, fromList, device }));
const refusal = async (code: string, name: string, fromList = false, device?: string): Promise<string | null> => {
  try {
    await (await enter(code, name, fromList, device)).leave();
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
};

const list = await watch(VERSION);
const otherVersion = await watch(VERSION + 1);
const tv = await createTv({ open: true });
const code = tv.roomId;
const house = () => list.get(code)?.metadata;

await until("una sala abierta sale en la lista", () => list.has(code));
check(JSON.stringify(Object.keys(house()).sort()) === '["anfitrion","jugadores","maximo","version"]', "los metadatos solo llevan lo público");
const hidden = await createTv();
const ana = await enter(code, "  Ana\u202E\u200B<b>  ", true);
await until("muestra anfitrión limpio y 1 jugador", () => house()?.anfitrion === "Anab" && house()?.jugadores === 1);
check(!list.has(hidden.roomId), "una sala creada sin pedir 'abierta' no sale");
check(!otherVersion.has(code), "otra versión del juego no la ve");
check((await refusal(code, "\u200B\u202E")) !== null, "un nombre sin letras se rechaza");

tv.send("abierta", false);
await until("al cerrarla desaparece", () => !list.has(code));
check((await refusal(code, "Beto", true)) !== null, "cerrada: desde una lista vieja no se entra");
check((await refusal(code, "Beto")) === null, "cerrada: con el código sí se entra");
ana.send("abierta", true);
check((await refusal(code, "Beto", true)) !== null, "un celular no puede abrir la casa");
tv.send("abierta", true);
await until("al reabrirla vuelve", () => list.has(code));

const crowd = await Promise.all(Array.from({ length: 9 }, (_, i) => enter(code, `Bot${i}`, true)));
await until("llena (10) desaparece", () => !list.has(code));
check((await refusal(code, "Once", true)) !== null, "llena: el 11 no entra");
await crowd[0].leave();
await until("al irse uno vuelve con 9", () => house()?.jugadores === 9);

const token = tv.reconnectionToken;
tv.reconnection.enabled = false;
(tv.connection as unknown as { close(code: number): void }).close(4010);
await until("sin la TV desaparece", () => !list.has(code));
const tvAgain = mute(await new Client(URL).reconnect(token));
await until("la TV vuelve y reaparece", () => list.has(code));

tvAgain.send("empezar");
await until("empezada desaparece", () => !list.has(code));
check((await refusal(code, "Tarde", true)) !== null, "empezada: desde una lista vieja no se entra");
check((await refusal(code, "Tarde")) === null, "empezada: con el código sí, como siempre");

const second = await createTv({ open: true });
await until("otra sala abierta sale", () => list.has(second.roomId));
await second.leave();
await until("si la TV se va, no queda fantasma", () => !list.has(second.roomId));

// ---------- names ----------
const passes = blocked._casos_que_deben_pasar.filter((name) => cleanPlayerName(name) !== name);
check(passes.length === 0, `nombres normales pasan sin cambios ${passes}`);
const slips = [...blocked._casos_que_deben_bloquearse, "p\u200Buta", "$hit", "ＰＵＴＡ", "Coño"].filter((name) => cleanPlayerName(name) !== "Huésped");
check(slips.length === 0, `nombres ofensivos quedan en "Huésped" ${slips}`);

// ---------- putting a player out ----------
const DEVICE = { eva: "e".repeat(32), leo: "1".repeat(32), mia: "a".repeat(32) };
const inn = await createTv({ open: true });
const names = () => Object.values((inn.state.toJSON() as { players: Record<string, { name: string }> }).players).map((p) => p.name).join();
const eva = await enter(inn.roomId, "puta", true, DEVICE.eva);
const leo = await enter(inn.roomId, "m1erda", true, DEVICE.leo);
await until("dos nombres bloqueados se distinguen, también en la lista", () => names() === "Huésped,Huésped 2" && list.get(inn.roomId)?.metadata.anfitrion === "Huésped");
check(!JSON.stringify(inn.state.toJSON()).includes(DEVICE.eva), "el id del celular no está en el estado público");
leo.send("sacar", eva.sessionId);
inn.send("sacar", null);
await new Promise((r) => setTimeout(r, 500));
check(names() === "Huésped,Huésped 2", "un celular no puede sacar a nadie");
// The message, not the close code: that one gets lost behind Render's proxy.
let told = false;
eva.onMessage("sacado", () => (told = true));
const evaToken = eva.reconnectionToken;
inn.send("sacar", eva.sessionId);
await until("la TV saca a un jugador y su celular lo sabe", () => names() === "Huésped 2" && told);
const reconnected = await new Client(URL).reconnect(evaToken).then(() => true, () => false);
check(!reconnected, "sacada: recargar no devuelve su asiento");
check((await refusal(inn.roomId, "Eva", true, DEVICE.eva))?.includes("Te sacaron") === true, "sacada: no vuelve por la lista");
check((await refusal(inn.roomId, "Eva", false, DEVICE.eva))?.includes("Te sacaron") === true, "sacada: no vuelve con el código");
check((await refusal(inn.roomId, "Eva")) !== null, "sacada: tampoco escondiendo el id");
check((await refusal(code, "Eva", false, DEVICE.eva)) === null, "sacada: sí entra en otra casa");
check((await refusal(inn.roomId, "Mia", true, DEVICE.mia)) === null, "los demás siguen entrando");
leo.reconnection.enabled = false;
const leoToken = leo.reconnectionToken;
(leo.connection as unknown as { close(code: number): void }).close(4010);
await new Promise((r) => setTimeout(r, 1000));
inn.send("sacar", leo.sessionId);
await until("saca también a quien está sin conexión", () => names() === "");
check(!(await new Client(URL).reconnect(leoToken).then(() => true, () => false)), "y ya no recupera su asiento");
const mia = await enter(inn.roomId, "Mia", false, DEVICE.mia);
inn.send("empezar");
await until("empieza", () => (inn.state.toJSON() as { phase: string }).phase === "explorando");
inn.send("sacar", mia.sessionId);
await new Promise((r) => setTimeout(r, 500));
check(names() === "Mia", "con la partida empezada no se puede sacar");

console.log(failures === 0 ? "TODO OK" : `${failures} fallos`);
process.exit(failures === 0 ? 0 : 1);
