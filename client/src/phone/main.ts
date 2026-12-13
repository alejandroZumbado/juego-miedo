import type { Room } from "@colyseus/sdk";
import { createGameClient, joinErrorMessage } from "../shared/net.ts";
import { byId } from "../shared/dom.ts";
import { SavedSession } from "../shared/session.ts";
import { keepScreenOn } from "../shared/wakeLock.ts";
import { phaseLabel } from "../shared/phase.ts";
import { setSanity } from "../shared/sanity.ts";
import { InventoryPanel } from "./inventory.ts";
import { RitualPanel } from "./ritual.ts";
import { PhonePlay } from "./play.ts";
import { CastPanel } from "./cast.ts";
import { MySummary } from "./mySummary.ts";
import type { GameSummary, MansionView, PrivateUpdate } from "../shared/types.ts";

const joinForm = byId<HTMLFormElement>("join");
const codeInput = byId<HTMLInputElement>("code");
const nameInput = byId<HTMLInputElement>("name");
const joinError = byId("join-error");
const joinSubmit = byId<HTMLButtonElement>("join-submit");
const game = byId("game");
const connection = byId("conn");
const session = new SavedSession("juego-miedo:jugador");
let play: PhonePlay | null = null;

// QR on the TV opens ?sala=CODE so the player only types their name.
codeInput.value = new URLSearchParams(location.search).get("sala")?.toUpperCase() ?? "";

joinForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  // A double tap would send two joins = two seats for the same person.
  // Check the flag too: a disabled button doesn't stop every submit path (e.g. requestSubmit).
  if (joinSubmit.disabled) return;
  joinError.textContent = "";
  joinSubmit.disabled = true;
  try {
    const room = await createGameClient().joinById(codeInput.value.trim().toUpperCase(), {
      role: "player",
      name: nameInput.value.trim(),
    });
    startGame(room);
  } catch (err) {
    joinError.textContent = await joinErrorMessage(err);
  } finally {
    joinSubmit.disabled = false;
  }
});

/** On page load: rejoin the previous seat if the page was reloaded or discarded. */
async function tryResume(): Promise<void> {
  if (!session.load()) return;
  joinError.textContent = "Volviendo a tu partida…";
  const room = await session.resume(createGameClient());
  joinError.textContent = room ? "" : "Tu partida anterior ya terminó. Entra de nuevo.";
  if (room) startGame(room);
}

function startGame(room: Room): void {
  joinForm.hidden = true;
  game.hidden = false;
  session.track(room);
  void keepScreenOn();

  // After un-hiding #game: the 3D view sizes itself from its container.
  play?.dispose();
  const cast = new CastPanel((id) => room.send("personaje", id));
  const night = new MySummary(room.sessionId);
  let lastView: MansionView | null = null;
  const current = new PhonePlay(room, (map) => {
    cast.setCatalog(map.personajes ?? []);
    if (lastView) cast.setView(lastView, room.sessionId);
  });
  play = current;
  const ritual = new RitualPanel((symbol) => room.send("simbolo", symbol));
  const inventory = new InventoryPanel((objeto, a) => room.send("dar", { objeto, a }));
  room.onStateChange((state) => {
    const view = state.toJSON() as MansionView;
    current.setView(view);
    renderPublic(room, view);
    inventory.setReceivers(current.receivers());
    ritual.setView(view);
    if (lastView?.phase === "espera" && view.phase === "explorando") showNotice(CONTROLS_HELP, CONTROLS_HELP_MS);
    lastView = view;
    cast.setView(view, room.sessionId);
    night.sync(view.phase);
  });
  room.onMessage("resumen", (summary: GameSummary) => {
    night.show(summary);
    if (lastView) night.sync(lastView.phase);
  });
  room.onMessage("privado", (payload: PrivateUpdate) => {
    current.setPrivate(payload);
    inventory.setItems(payload.inventario);
    ritual.setSymbols(payload.simbolos);
    // Updates without a notice leave the current one alone: it clears itself.
    if (payload.aviso) showNotice(payload.aviso);
  });
  // A new seat may be in another game: don't keep showing the old one's objective.
  setText("objective", "");
  room.onMessage("objetivo", (text: string) => setText("objective", text));

  room.onDrop(() => (connection.textContent = "Conexión perdida. Reconectando…"));
  room.onReconnect(() => {
    connection.textContent = "";
    current.onReconnect();
    room.send("listo");
  });
  room.onLeave(() => {
    // Final leave (window expired or kicked): the token is useless now.
    session.clear();
    current.dispose();
    if (play === current) play = null;
    game.hidden = true;
    joinForm.hidden = false;
    joinError.textContent = "Saliste de la sala.";
  });

  // Ask for our private data only now that the handler above exists.
  room.send("listo");
}

function renderPublic(room: Room, view: MansionView): void {
  const me = view.players[room.sessionId];
  if (!me) return;
  const zone = view.zones[me.zone];
  // State arrives ~20×/s while people walk: only touch the DOM when the text really changes.
  setSanity(byId("sanity"), me.sanity);
  setText("zone", zone?.name ?? me.zone);
  setText("phase", phaseLabel(view));
}

// Notices float over the 3D view: an old one left there would cover the room.
const NOTICE_MS = 5000;
// Friends play without anyone explaining it: said once, when the night begins.
const CONTROLS_HELP = "Camina con el joystick. Acércate a un mueble y toca Registrar.";
const CONTROLS_HELP_MS = 10000;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

function showNotice(text: string, ms = NOTICE_MS): void {
  clearTimeout(noticeTimer);
  byId("notice").textContent = text;
  if (text) noticeTimer = setTimeout(() => (byId("notice").textContent = ""), ms);
}

function setText(id: string, text: string): void {
  const node = byId(id);
  if (node.textContent !== text) node.textContent = text;
}

void tryResume();
