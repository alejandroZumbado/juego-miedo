import QRCode from "qrcode";
import { createGameClient, errorMessage } from "../shared/net.ts";
import { byId, el } from "../shared/dom.ts";
import { SavedSession } from "../shared/session.ts";
import { phaseLabel } from "../shared/phase.ts";
import { keepScreenOn } from "../shared/wakeLock.ts";
import { listenFloorPlan } from "../shared/floorPlan.ts";
import type { MansionView, PlayerView } from "../shared/types.ts";

// Injected by vite.config.ts: the TV is often opened as localhost, which a phone can't reach.
declare const __LAN_HOST__: string;

const status = byId("status");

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
    // Stored for the 2D map (plan step 7).
    listenFloorPlan(room);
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

function render(view: MansionView): void {
  byId("scenario").textContent = view.scenarioName;
  byId("phase").textContent = phaseLabel(view);
  byId("start").hidden = view.phase !== "espera";

  byId("players").replaceChildren(...Object.values(view.players).map((p) => playerLine(view, p)));

  byId("zones").replaceChildren(
    ...Object.values(view.zones).map((z) => el("li", z.explored ? z.name : "???", z.explored ? "" : "muted")),
  );

  // Newest first: the narrator's latest line is what the room should look at.
  byId("log").replaceChildren(...[...view.log].reverse().map((line) => el("li", line)));
}

/** Text list until the 2D map lands (plan step 7). */
function playerLine(view: MansionView, p: PlayerView): HTMLLIElement {
  const offline = p.connected ? "" : " (desconectado)";
  const zone = view.zones[p.zone]?.name ?? p.zone;
  return el("li", `${p.name} — ${zone} — Cordura ${p.sanity}${offline}`, p.connected ? "" : "muted");
}

void start();
