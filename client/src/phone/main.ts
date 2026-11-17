import type { Room } from "@colyseus/sdk";
import { createGameClient, errorMessage } from "../shared/net.ts";
import { byId, el } from "../shared/dom.ts";
import { SavedSession } from "../shared/session.ts";
import { keepScreenOn } from "../shared/wakeLock.ts";
import type { MansionView, PrivateUpdate } from "../shared/types.ts";

const joinForm = byId<HTMLFormElement>("join");
const codeInput = byId<HTMLInputElement>("code");
const nameInput = byId<HTMLInputElement>("name");
const joinError = byId("join-error");
const game = byId("game");
const connection = byId("conn");
const session = new SavedSession("juego-miedo:jugador");

// QR on the TV opens ?sala=CODE so the player only types their name.
codeInput.value = new URLSearchParams(location.search).get("sala")?.toUpperCase() ?? "";

joinForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  joinError.textContent = "";
  try {
    const room = await createGameClient().joinById(codeInput.value.trim().toUpperCase(), {
      role: "player",
      name: nameInput.value,
    });
    startGame(room);
  } catch (err) {
    joinError.textContent = errorMessage(err);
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

  room.onStateChange((state) => renderPublic(room, state.toJSON() as MansionView));
  room.onMessage("privado", (payload: PrivateUpdate) => renderPrivate(payload));
  byId("search").onclick = () => room.send("buscar");

  room.onDrop(() => (connection.textContent = "Conexión perdida. Reconectando…"));
  room.onReconnect(() => {
    connection.textContent = "";
    room.send("listo");
  });
  room.onLeave(() => {
    // Final leave (window expired or kicked): the token is useless now.
    session.clear();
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
  byId("me").textContent = `${me.name} · Cordura ${me.sanity}`;
  byId("zone").textContent = zone?.name ?? me.zone;

  byId("exits").replaceChildren(
    ...(zone?.neighbors ?? []).map((id) => {
      const button = el("button", view.zones[id]?.name ?? id);
      button.addEventListener("click", () => room.send("mover", { zona: id }));
      return button;
    }),
  );
}

function renderPrivate(payload: PrivateUpdate): void {
  byId("notice").textContent = payload.aviso ?? "";
  byId("inventory").replaceChildren(
    ...(payload.inventario.length ? payload.inventario.map((item) => el("li", item)) : [el("li", "(vacío)", "muted")]),
  );
}

void tryResume();
