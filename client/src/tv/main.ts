import QRCode from "qrcode";
import { createGameClient, errorMessage } from "../shared/net.ts";
import { byId, el } from "../shared/dom.ts";
import type { MansionView } from "../shared/types.ts";

// Injected by vite.config.ts: the TV is often opened as localhost, which a phone can't reach.
declare const __LAN_HOST__: string;

const status = byId("status");

async function start(): Promise<void> {
  try {
    const room = await createGameClient().create("mansion", { role: "tv" });
    await showJoinInfo(room.roomId);
    room.onStateChange((state) => render(state.toJSON() as MansionView));
    room.onLeave(() => (status.textContent = "Conexión con el servidor perdida. Recarga la página."));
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

  byId("players").replaceChildren(
    ...Object.values(view.players).map((p) =>
      el("li", `${p.name} — ${view.zones[p.zone]?.name ?? p.zone} — Cordura ${p.sanity}`),
    ),
  );

  byId("zones").replaceChildren(
    ...Object.values(view.zones).map((z) => el("li", z.explored ? z.name : "???", z.explored ? "" : "muted")),
  );

  // Newest first: the narrator's latest line is what the room should look at.
  byId("log").replaceChildren(...[...view.log].reverse().map((line) => el("li", line)));
}

void start();
