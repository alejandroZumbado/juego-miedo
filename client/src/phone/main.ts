import type { Room } from "@colyseus/sdk";
import { createGameClient, errorMessage } from "../shared/net.ts";
import { byId, el } from "../shared/dom.ts";
import type { MansionView, PrivateUpdate } from "../shared/types.ts";

const joinForm = byId<HTMLFormElement>("join");
const codeInput = byId<HTMLInputElement>("code");
const nameInput = byId<HTMLInputElement>("name");
const joinError = byId("join-error");
const game = byId("game");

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

function startGame(room: Room): void {
  joinForm.hidden = true;
  game.hidden = false;

  room.onStateChange((state) => renderPublic(room, state.toJSON() as MansionView));
  room.onMessage("privado", (payload: PrivateUpdate) => renderPrivate(payload));
  // Ask for our private data only now that the handler above exists.
  room.send("listo");
  byId("search").addEventListener("click", () => room.send("buscar"));
  room.onLeave(() => {
    game.hidden = true;
    joinForm.hidden = false;
    joinError.textContent = "Te desconectaste de la sala.";
  });
}

function renderPublic(room: Room, view: MansionView): void {
  const me = view.players[room.sessionId];
  if (!me) return;
  const zone = view.zones[me.zone];
  byId("me").textContent = `${me.name} · Cordura ${me.sanity}`;
  byId("zone").textContent = zone?.name ?? me.zone;

  const exits = byId("exits");
  exits.replaceChildren(
    ...(zone?.neighbors ?? []).map((id) => {
      const button = el("button", view.zones[id]?.name ?? id);
      button.addEventListener("click", () => room.send("mover", { zona: id }));
      return button;
    }),
  );
}

function renderPrivate(payload: PrivateUpdate): void {
  byId("notice").textContent = payload.aviso ?? "";
  const list = byId("inventory");
  list.replaceChildren(
    ...(payload.inventario.length ? payload.inventario.map((item) => el("li", item)) : [el("li", "(vacío)", "muted")]),
  );
}
