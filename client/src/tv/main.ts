import QRCode from "qrcode";
import { createGameClient, errorMessage } from "../shared/net.ts";
import { byId, el } from "../shared/dom.ts";
import { SavedSession } from "../shared/session.ts";
import { setSanity } from "../shared/sanity.ts";
import { keepScreenOn } from "../shared/wakeLock.ts";
import { listenFloorPlan } from "../shared/floorPlan.ts";
import { FloorMap, colorFor } from "./floorMap.ts";
import { BellBoard } from "./bells.ts";
import { AudioEngine } from "../audio/engine.ts";
import { Ambience } from "../audio/ambience.ts";
import type { MansionView, PlayerView } from "../shared/types.ts";

// Injected by vite.config.ts: the TV is often opened as localhost, which a phone can't reach.
declare const __LAN_HOST__: string;

const status = byId("status");
const floorMap = new FloorMap(byId<HTMLCanvasElement>("map"));

const bells = new BellBoard(byId("bells"), byId<HTMLTemplateElement>("bell-icon"));
// Older lines are history nobody reads from the sofa, and they'd steal height from the plan.
const VISIBLE_LOG_LINES = 3;

const session = new SavedSession("juego-miedo:tv");

// Soft house-wide bed on the TV (decided 2026-12-02); room sounds and scares stay on phones,
// where they're private. Created now; it starts sounding on the first click/key (autoplay rule).
const TV_VOLUME = 0.5;
new Ambience(new AudioEngine(TV_VOLUME)).set("mansion");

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
    room.onMessage("campana", (zoneId: string) => bells.ring(zoneId));
    listenFloorPlan(room, (map) => floorMap.setMap(map));
    // Only now that every handler exists: the server answers with the floor plan.
    room.send("listo");
  } catch (err) {
    status.textContent = `Error: ${errorMessage(err)}`;
  }
}

async function showJoinInfo(code: string): Promise<void> {
  // Published page: phones use the same public address as the TV. Only local dev needs the LAN IP.
  const base = import.meta.env.DEV ? `${location.protocol}//${__LAN_HOST__}:${location.port}` : location.origin;
  const joinUrl = `${base}/?sala=${code}`;
  byId("code").textContent = code;
  byId("join-url").textContent = joinUrl;
  await QRCode.toCanvas(byId<HTMLCanvasElement>("qr"), joinUrl, {
    width: 380,
    margin: 2,
    color: { dark: "#1f1a16", light: "#efe6d0" },
  });
  status.textContent = "";
}

// State arrives ~20×/s while people walk (positions). The canvas animates on its own;
// the text lists are rebuilt only when their text actually changes.
let lastPlayersKey = "";
let lastLogKey = "";

function render(view: MansionView): void {
  floorMap.setView(view);
  byId("scenario").textContent = view.scenarioName;
  byId("tv").dataset.phase = view.phase;
  bells.sync(view.zones);
  byId("start").hidden = view.phase !== "espera";

  const players = Object.entries(view.players);
  byId<HTMLButtonElement>("start").disabled = players.length === 0;
  byId("nobody").hidden = players.length > 0;
  const playersKey = players.map(([id, p]) => id + playerText(view, p)).join("|");
  if (playersKey !== lastPlayersKey) {
    lastPlayersKey = playersKey;
    byId("players").replaceChildren(...players.map(([id, p]) => playerLine(view, id, p)));
  }

  const logKey = view.log.join("\n");
  if (logKey !== lastLogKey) {
    lastLogKey = logKey;
    // Newest first: the narrator's latest line is what the room should look at.
    byId("log").replaceChildren(...[...view.log].reverse().slice(0, VISIBLE_LOG_LINES).map((line) => el("li", line)));
  }
}

/** Everything a player line shows; also the key that decides when to rebuild the list. */
function playerText(view: MansionView, p: PlayerView): string {
  return [p.name, roomText(view, p), p.sanity].join("|");
}

function roomText(view: MansionView, p: PlayerView): string {
  return p.connected ? (view.zones[p.zone]?.name ?? p.zone) : "Sin conexión";
}

/** Text line with a swatch of the player's dot color, so the table can match names to dots. */
function playerLine(view: MansionView, id: string, p: PlayerView): HTMLLIElement {
  const line = el("li", "", p.connected ? "" : "muted");
  const swatch = el("span", "", "swatch");
  swatch.style.background = colorFor(id);
  swatch.setAttribute("aria-hidden", "true");
  const sanity = el("div", "", "sanity");
  setSanity(sanity, p.sanity);
  line.append(swatch, el("span", p.name, "name"), el("span", roomText(view, p), "room"), sanity);
  return line;
}

void start();
