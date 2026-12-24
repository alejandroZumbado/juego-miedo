/**
 * One isolated house for `cortes-tv.py`: game server + page + bots, with a proxy between the TV and the
 * server that can cut the network. Bots skip the proxy: only the TV loses its connection.
 * Orders arrive on stdin, one per line; every answer is one JSON line.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, connect, type Socket } from "node:net";
import { createInterface } from "node:readline";
import { Client, type Room } from "@colyseus/sdk";

const base = Number(process.argv[2]);
const [GAME, PROXY, PAGE] = [base, base + 1, base + 2];
const say = (data: object) => console.log(JSON.stringify(data));

/** `ok`; `cortada` = every connection fails at once; `muda` = router without internet: nothing fails, nothing arrives. */
type Net = "ok" | "cortada" | "muda";
let net: Net = "ok";
/** Render's proxy swaps Colyseus' 522/524 for its own page without CORS. */
let likeRender = false;
/** Where a WebSocket close frame ends the chunk, or -1. Render never delivers the close code: the page only sees a drop. */
function closeFrameAt(chunk: Buffer): number {
  for (let i = Math.max(0, chunk.length - 127); i < chunk.length - 1; i++) {
    if (chunk[i] === 0x88 && i + 2 + chunk[i + 1] === chunk.length) return i;
  }
  return -1;
}
const links = new Set<{ tv: Socket; server?: Socket }>();
const waiting = new Set<() => void>();

createServer((tv) => {
  if (net === "cortada") return void tv.destroy();
  const link: { tv: Socket; server?: Socket } = { tv };
  links.add(link);
  tv.on("error", () => {});
  tv.on("close", () => { link.server?.destroy(); links.delete(link); });
  const open = () => {
    if (tv.destroyed) return;
    const server = (link.server = connect(GAME, "127.0.0.1"));
    server.on("error", () => tv.destroy());
    server.on("close", () => { if (link.server === server && net !== "muda") tv.destroy(); });
    server.on("data", (chunk) => {
      const refused = likeRender && /^HTTP\/1\.1 52\d/.test(chunk.toString("latin1", 0, 14));
      if (refused) return void tv.end("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
      const close = likeRender ? closeFrameAt(chunk) : -1;
      if (close < 0) return void tv.write(chunk);
      tv.write(chunk.subarray(0, close), () => tv.destroy());
    });
    tv.on("data", (chunk) => server.write(chunk));
  };
  if (net === "muda") waiting.add(open);
  else open();
}).listen(PROXY);

function setNet(next: Net): void {
  net = next;
  for (const link of links) {
    if (next === "cortada") link.tv.destroy();
    if (next !== "muda" || !link.server) continue;
    // The server gives this TV up; the TV isn't told. Its next byte after the network is back gets the reset.
    link.server.destroy();
    link.server = undefined;
    link.tv.removeAllListeners("data");
    link.tv.on("data", () => { if (net === "ok") link.tv.destroy(); });
  }
  if (next === "ok") for (const open of waiting) { waiting.delete(open); open(); }
}

let game: ChildProcess;
function startGame(): void {
  game = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: "../server", env: { ...process.env, PORT: String(GAME) }, stdio: "ignore" });
}
async function ready(port: number): Promise<void> {
  for (let i = 0; i < 300; i++) {
    const up = await new Promise<boolean>((r) => { const s = connect(port, "127.0.0.1", () => { s.destroy(); r(true); }); s.on("error", () => r(false)); });
    if (up) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Nada escucha en el puerto ${port}`);
}

startGame();
const page = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PAGE), "--strictPort", "--host", "127.0.0.1"], {
  env: { ...process.env, VITE_SERVER_URL: `http://127.0.0.1:${PROXY}` }, stdio: "ignore",
});
await Promise.all([ready(GAME), ready(PAGE)]);

const bots: Room[] = [];
let tv: Room | null = null;
const orders: Record<string, (...args: string[]) => unknown> = {
  red: (next) => setNet(next as Net),
  render: () => (likeRender = true),
  bot: async (code, name) => {
    const bot = await new Client(`http://127.0.0.1:${GAME}`).joinById(code, { name });
    bot.onMessage("*", () => {});
    bot.reconnection.enabled = false;
    bots.push(bot);
  },
  // A bot as the TV, for tests about the phone page.
  sala: async () => {
    tv = await new Client(`http://127.0.0.1:${GAME}`).create("mansion", { role: "tv", open: false });
    tv.onMessage("*", () => {});
    return tv.roomId;
  },
  tv: (type, payload) => tv?.send(type, payload),
  cuartos: () => { const s = tv?.state.toJSON() as any; return { monstruo: s.monster.zone, activo: s.monster.active, jugadores: Object.values(s.players).map((p: any) => p.zone) }; },
  reinicia: async () => { game.kill(); await new Promise((r) => game.once("exit", r)); startGame(); await ready(GAME); },
  estado: () => { const s = bots[0]?.state.toJSON() as any; return { fase: s?.phase, jugadores: Object.keys(s?.players ?? {}).length }; },
};
process.on("exit", () => { game.kill(); page.kill(); });
const input = createInterface({ input: process.stdin });
input.on("close", () => process.exit(0));
say({ listo: true });
for await (const line of input) {
  const [order, ...args] = line.trim().split(" ");
  try { say({ ok: true, valor: (await orders[order](...args)) ?? null }); }
  catch (err) { say({ ok: false, error: String(err) }); }
}
