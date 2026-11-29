import type { Room } from "@colyseus/sdk";
import { createGameClient, errorMessage } from "../shared/net.ts";
import { byId, el } from "../shared/dom.ts";
import { SavedSession } from "../shared/session.ts";
import { keepScreenOn } from "../shared/wakeLock.ts";
import { phaseLabel } from "../shared/phase.ts";
import type { ChoiceMessage, MansionView, PrivateUpdate } from "../shared/types.ts";

const joinForm = byId<HTMLFormElement>("join");
const codeInput = byId<HTMLInputElement>("code");
const nameInput = byId<HTMLInputElement>("name");
const joinError = byId("join-error");
const joinSubmit = byId<HTMLButtonElement>("join-submit");
const game = byId("game");
const connection = byId("conn");
const session = new SavedSession("juego-miedo:jugador");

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
    joinError.textContent = errorMessage(err);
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

  room.onStateChange((state) => renderPublic(room, state.toJSON() as MansionView));
  room.onMessage("privado", (payload: PrivateUpdate) => renderPrivate(payload));
  const choose = (choice: ChoiceMessage) => room.send("elegir", choice);
  byId("search").onclick = () => choose({ tipo: "buscar" });
  byId("wait").onclick = () => choose({ tipo: "esperar" });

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
  byId("phase").textContent = phaseLabel(view);

  byId("exits").replaceChildren(
    ...(zone?.neighbors ?? []).map((id) => {
      const button = el("button", view.zones[id]?.name ?? id);
      button.addEventListener("click", () => room.send("elegir", { tipo: "mover", zona: id } satisfies ChoiceMessage));
      return button;
    }),
  );
  // Buttons only work while choosing; the server rejects anything else anyway.
  const canChoose = view.phase === "eligiendo";
  for (const button of byId("actions").querySelectorAll("button")) button.disabled = !canChoose;
}

function renderPrivate(payload: PrivateUpdate): void {
  byId("notice").textContent = payload.aviso ?? "";
  byId("choice").textContent = payload.eleccion ? `Tu plan: ${payload.eleccion} (puedes cambiarlo)` : "";
  byId("inventory").replaceChildren(
    ...(payload.inventario.length ? payload.inventario.map((item) => el("li", item)) : [el("li", "(vacío)", "muted")]),
  );
}

void tryResume();
