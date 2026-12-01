import QRCode from "qrcode";
import { createGameClient, errorMessage } from "../shared/net.ts";
import { byId, el } from "../shared/dom.ts";
import { SavedSession } from "../shared/session.ts";
import { phaseLabel } from "../shared/phase.ts";
import { keepScreenOn } from "../shared/wakeLock.ts";
import { listenFloorPlan } from "../shared/floorPlan.ts";
import { FloorMap, colorFor } from "./floorMap.ts";
import type { MansionView, PlayerView } from "../shared/types.ts";

// Injected by vite.config.ts: the TV is often opened as localhost, which a phone can't reach.
declare const __LAN_HOST__: string;

const status = byId("status");
const floorMap = new FloorMap(byId<HTMLCanvasElement>("map"));

const session = new SavedSession("juego-miedo:tv");

async function start(): Promise<void> {
  try {
    const client = createGameClient();
    // Reloading the TV must NOT create a new room: phones would be stranded in the old one.
    const room = (await session.resume(client)) ?? (await client.create("mansion", { role: "tv" }));
    session.track(room);
    // The TV sits untouched for long stretches; without this it dims/sleeps mid-game.
    void keepScreenOn();
    byId("start").onclick = () => room.send("empezar");
    await showJoinInfo(room.roomId);
    room.onStateChange((state) => render(state.toJSON() as MansionView));
    room.onDrop(() => (status.textContent = "Conexión perdida. Reconectando…"));
    room.onReconnect(() => {
      status.textContent = "";
      room.send("listo");
    });
    room.onLeave(() => {
      session.clear();
      status.textContent = "Se perdió la sala. Recarga la página para crear una nueva.";
    });
    listenFloorPlan(room, (map) => floorMap.setMap(map));
    // Only now that every handler exists: the server answers with the floor plan.
    room.send("listo");
  } catch (err) {
    status.textContent = `Error: ${errorMessage(err)}`;
  }
}

async function showJoinInfo(code: string): Promise<void> {
  const joinUrl = `${location.protocol}//${__LAN_HOST__}:${location.port}/?sala=${code}`;
  byId("code").textContent = code;
  byId("join-url").textContent = joinUrl;
  await QRCode.toCanvas(byId<HTMLCanvasElement>("qr"), joinUrl, { width: 220, margin: 1 });
  status.textContent = "";
}

// State arrives ~20×/s while people walk (positions). The canvas animates on its own;
// the text lists are rebuilt only when their text actually changes.
let lastPlayersKey = "";
let lastLogKey = "";

function render(view: MansionView): void {
  floorMap.setView(view);
  byId("scenario").textContent = view.scenarioName;
  byId("phase").textContent = phaseLabel(view);
  byId("start").hidden = view.phase !== "espera";

  const players = Object.entries(view.players);
  const playersKey = players.map(([id, p]) => id + playerText(view, p)).join("|");
  if (playersKey !== lastPlayersKey) {
    lastPlayersKey = playersKey;
    byId("players").replaceChildren(...players.map(([id, p]) => playerLine(view, id, p)));
  }

  const logKey = view.log.join("\n");
  if (logKey !== lastLogKey) {
    lastLogKey = logKey;
    // Newest first: the narrator's latest line is what the room should look at.
    byId("log").replaceChildren(...[...view.log].reverse().map((line) => el("li", line)));
  }
}

function playerText(view: MansionView, p: PlayerView): string {
  const offline = p.connected ? "" : " (desconectado)";
  return `${p.name} — ${view.zones[p.zone]?.name ?? p.zone} — Cordura ${p.sanity}${offline}`;
}

/** Text line with a swatch of the player's dot color, so the table can match names to dots. */
function playerLine(view: MansionView, id: string, p: PlayerView): HTMLLIElement {
  const line = el("li", playerText(view, p), p.connected ? "" : "muted");
  const swatch = el("span", "", "swatch");
  swatch.style.background = colorFor(id);
  swatch.setAttribute("aria-hidden", "true");
  line.prepend(swatch);
  return line;
}

void start();
