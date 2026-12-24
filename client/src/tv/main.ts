import type { Room } from "@colyseus/sdk";
import QRCode from "qrcode";
import { createGameClient, errorMessage } from "../shared/net.ts";
import { byId, el } from "../shared/dom.ts";
import { SavedSession } from "../shared/session.ts";
import { setSanity } from "../shared/sanity.ts";
import { keepScreenOn } from "../shared/wakeLock.ts";
import { listenFloorPlan } from "../shared/floorPlan.ts";
import { pickQuality } from "../world3d/quality.ts";
import { FloorMap } from "./floorMap.ts";
import { Reveal } from "./reveal.ts";
import { characterColor, nameWithTrade } from "../shared/characters.ts";
import { TvStage } from "./stage.ts";
import { BellBoard } from "./bells.ts";
import { NarratorVoice } from "./voice.ts";
import { OpenDoor } from "./openDoor.ts";
import { HouseLink } from "./houseLink.ts";
import { KickDialog } from "./kick.ts";
import { setUpTools } from "./tools.ts";
import { InviteDialog, inviteLink, phoneBase } from "../shared/invite.ts";
import { AudioEngine } from "../audio/engine.ts";
import { Ambience } from "../audio/ambience.ts";
import type { GameSummary, MansionView, MapPayload, PlayerView } from "../shared/types.ts";

// Injected by vite.config.ts: the TV is often opened as localhost, which a phone can't reach.
declare const __LAN_HOST__: string;

const status = byId("status");
const bells = new BellBoard(byId("bells"), byId<HTMLTemplateElement>("bell-icon"));
// Older lines are history nobody reads from the sofa, and they'd steal height from the house.
const VISIBLE_LOG_LINES = 4;

const session = new SavedSession("juego-miedo:tv");

// Soft house-wide bed on the TV (decided 2026-12-02); room sounds and scares stay on phones,
// where they're private. Created now; it starts sounding on the first click/key (autoplay rule).
const TV_VOLUME = 0.5;
const ambience = new Ambience(new AudioEngine(TV_VOLUME));
ambience.set("mansion");
const narrator = new NarratorVoice({
  line: byId("spoken"),
  toggle: byId<HTMLButtonElement>("voice"),
  duck: (seconds) => ambience.duck(seconds),
});

const door = new OpenDoor();
const kick = new KickDialog();
const invite = new InviteDialog();
const stage = createStage();
const house: { setMap(map: MapPayload): unknown; setView(view: MansionView): void } = stage ?? flatPlan();

/** The 3D house, or null if this browser can't draw it (some smart TVs) or `?mapa=2d` asks for the flat plan. */
function createStage(): TvStage | null {
  if (new URLSearchParams(location.search).get("mapa") === "2d") return null;
  try {
    return new TvStage(byId("stage"), byId("house-area"), byId("eyes-area"), pickQuality(location.search, false));
  } catch (err) {
    console.warn("Sin 3D en este navegador; se usa el plano:", err);
    return null;
  }
}

function flatPlan(): FloorMap {
  byId("stage").hidden = true;
  const canvas = byId<HTMLCanvasElement>("map");
  canvas.hidden = false;
  return new FloorMap(canvas);
}

const link = new HouseLink(createGameClient(), session, {
  onRoom: enterHouse,
  onLost: () => (status.textContent = "Sin conexión. Esta pantalla volverá sola a la casa cuando haya internet."),
  onBack: (room) => {
    status.textContent = "";
    room.send("listo");
  },
  onGone: () => offerNewHouse("Esta casa ya no existe. Abre otra y vuelvan a entrar con el código nuevo.", "Abrir otra casa"),
});

async function start(): Promise<void> {
  door.onToggle = (open) => link.send("abierta", open);
  kick.onKick = (sessionId) => link.send("sacar", sessionId);
  byId("start").onclick = () => link.send("empezar");
  byId("again").onclick = () => link.send("otraVez");
  setUpTools(byId("tools"), (order) => link.send("monstruo", order));
  // The TV sits untouched for long stretches; without this it dims/sleeps mid-game.
  void keepScreenOn();
  try {
    await link.open({ open: OpenDoor.remembered() });
  } catch (err) {
    offerNewHouse(`No se pudo abrir la casa: ${errorMessage(err)}`, "Intentar otra vez");
  }
}

/** Runs again with each new connection to the house, so everything here belongs to `room`. */
function enterHouse(room: Room): void {
  status.textContent = "";
  room.onStateChange((state) => render(state.toJSON() as MansionView));
  room.onMessage("campana", (zoneId: string) => {
    bells.ring(zoneId);
    stage?.scare(zoneId);
  });
  room.onMessage("locucion", (line: string) => narrator.say(line));
  room.onMessage("resumen", (summary: GameSummary) => {
    reveal.show(summary);
    if (lastView) reveal.sync(lastView.phase);
  });
  listenFloorPlan(room, (map) => {
    // The catalog (character names/colors) comes with the plan; a resumed TV may already
    // have drawn the list without it, and a quiet game sends no new state to redraw it.
    lastPlayersKey = "";
    if (lastView) render(lastView);
    void showHouse(map);
  });
  // Only now that every handler exists: the server answers with the floor plan.
  room.send("listo");
  showJoinInfo(room.roomId).catch((err: unknown) => (status.textContent = `Error: ${errorMessage(err)}`));
}

/** Way out when this screen has no house. Reloading starts clean: nothing of the old house stays drawn. */
function offerNewHouse(message: string, label: string): void {
  status.textContent = message;
  const button = byId<HTMLButtonElement>("new-house");
  button.textContent = label;
  button.hidden = false;
  button.onclick = () => location.reload();
  // A TV remote starts from the focused element.
  button.focus();
}

async function showHouse(map: MapPayload): Promise<void> {
  try {
    await house.setMap(map);
  } catch (err) {
    // The game still works without furniture models; say so instead of failing silently.
    console.error(err);
    status.textContent = `No se pudo cargar toda la mansión: ${errorMessage(err)}`;
  }
}

async function showJoinInfo(code: string): Promise<void> {
  // Published page: phones use the same public address as the TV. Only local dev needs the LAN IP.
  // VITE_PHONE_URL (.env.itch): the TV runs on itch.io, which only hosts the TV page, so phones go to Vercel.
  const base = phoneBase(`${location.protocol}//${__LAN_HOST__}:${location.port}`);
  const joinUrl = inviteLink(base, code);
  byId("code").textContent = code;
  // For friends who aren't in the room: the same link, big, to copy or send (shared/invite.ts).
  byId("invite").onclick = () => void invite.open(base, code);
  byId("join-url").textContent = joinUrl;
  await QRCode.toCanvas(byId<HTMLCanvasElement>("qr"), joinUrl, {
    width: 380,
    margin: 2,
    color: { dark: "#1f1a16", light: "#efe6d0" },
  });
}

byId("eyes-big").addEventListener("click", (event) => {
  if (!stage) return;
  stage.eyesBig = !stage.eyesBig;
  (event.currentTarget as HTMLElement).setAttribute("aria-pressed", String(stage.eyesBig));
});

// State arrives ~20×/s while people walk (positions). The 3D view animates on its own;
// the text lists are rebuilt only when their text actually changes.
let lastPlayersKey = "";
let lastView: MansionView | null = null;
const reveal = new Reveal();
let lastLogKey = "";
let lastRitualKey = "";

function render(view: MansionView): void {
  lastView = view;
  reveal.sync(view.phase);
  house.setView(view);
  setText("scenario", view.scenarioName);
  door.sync(view.open);
  byId("tv").dataset.phase = view.phase;
  bells.sync(view.zones);
  renderFacts(view);
  renderCandle(view);
  renderRitual(view);
  renderMonster(view);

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
    byId("log").replaceChildren(...[...view.log].reverse().slice(0, VISIBLE_LOG_LINES).map((line) => el("li", line)));
  }
}

function renderFacts(view: MansionView): void {
  const zones = Object.values(view.zones);
  setText("explored", `${zones.filter((z) => z.explored).length} de ${zones.length}`);
}

function renderCandle(view: MansionView): void {
  const candle = byId("candle");
  candle.classList.toggle("fast", view.candleFast);
  const height = String(view.candle);
  if (candle.getAttribute("aria-valuenow") === height) return;
  candle.setAttribute("aria-valuenow", height);
  candle.style.setProperty("--level", String(view.candle / 100));
  candle.classList.toggle("out", view.candle === 0);
}

/** Rebuilt on each symbol: that restarts the bar that shows its time running out. */
function renderRitual({ ritual }: MansionView): void {
  const key = [...ritual.order, ritual.done].join();
  if (key === lastRitualKey) return;
  lastRitualKey = key;
  const list = byId("ritual");
  list.hidden = !ritual.active;
  list.style.setProperty("--seconds", `${ritual.seconds}s`);
  list.replaceChildren(
    ...ritual.order.map((symbol, i) => {
      const item = el("li", symbol, i < ritual.done ? "done" : "");
      if (i === ritual.done) item.setAttribute("aria-current", "step");
      return item;
    }),
  );
}

function renderMonster(view: MansionView): void {
  // Without 3D there are no "eyes" to show; once it ends, the panel is for playing again.
  byId("eyes").hidden = !stage || !view.monster.active || view.phase !== "explorando";
  const zone = view.zones[view.monster.zone];
  setText("eyes-place", zone?.explored ? `Algo camina: ${zone.name}` : "Algo camina donde nadie ha entrado");
}

function setText(id: string, text: string): void {
  const node = byId(id);
  if (node.textContent !== text) node.textContent = text;
}

/** Everything a player line shows; also the key that decides when to rebuild the list. */
function playerText(view: MansionView, p: PlayerView): string {
  return [nameWithTrade(p), characterColor(p), roomText(view, p), p.sanity, p.doing, inDanger(view, p)].join("|");
}

function inDanger(view: MansionView, p: PlayerView): boolean {
  return p.connected && view.monster.active && view.monster.zone === p.zone;
}

function roomText(view: MansionView, p: PlayerView): string {
  return p.connected ? (view.zones[p.zone]?.name ?? p.zone) : "Sin conexión";
}

/** Text line with a swatch of the player's color in the house, so the table can match names to figures. */
function playerLine(view: MansionView, id: string, p: PlayerView): HTMLLIElement {
  const line = el("li", "", p.connected ? "" : "muted");
  line.classList.toggle("in-danger", inDanger(view, p));
  const swatch = el("span", "", "swatch");
  swatch.style.background = characterColor(p);
  swatch.setAttribute("aria-hidden", "true");
  const sanity = el("div", "", "sanity");
  setSanity(sanity, p.sanity);
  line.append(swatch, el("span", nameWithTrade(p), "name"), kick.button(id, p.name), el("span", roomText(view, p), "room"), el("span", p.doing, "doing"), sanity);
  return line;
}

void start();
