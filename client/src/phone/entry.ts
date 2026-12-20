import type { Client, Room } from "@colyseus/sdk";
import { byId } from "../shared/dom.ts";
import { joinErrorMessage, KICKED_MESSAGE, wasKicked } from "../shared/net.ts";
import { OpenHouses, type OpenHouse } from "../shared/openHouses.ts";
import { deviceId } from "./deviceId.ts";
import { byMostPlayers, HouseBoard } from "./houseBoard.ts";

/**
 * Entry screen: pick an open house, "jugar ya", or type the code from the TV.
 * Coming from the QR (?sala=CODE) there's nothing to pick, so it's only name + code, as always.
 */
export class Entry {
  private readonly form = byId<HTMLFormElement>("join");
  private readonly code = byId<HTMLInputElement>("code");
  private readonly name = byId<HTMLInputElement>("name");
  private readonly codeBox = byId<HTMLDetailsElement>("code-box");
  private readonly error = byId("join-error");
  private readonly houses: OpenHouses;
  private readonly board: HouseBoard;
  private readonly fromQr: boolean;
  private busy = false;

  constructor(
    private readonly client: Client,
    private readonly onJoined: (room: Room) => void,
  ) {
    const scanned = new URLSearchParams(location.search).get("sala")?.toUpperCase() ?? "";
    this.fromQr = scanned !== "";
    this.code.value = scanned;
    this.codeBox.open = this.fromQr;
    byId("open-houses").hidden = this.fromQr;
    byId("see-houses").hidden = !this.fromQr;

    this.houses = new OpenHouses(client, () => this.board.render());
    this.board = new HouseBoard(
      () => this.houses,
      (house) => void this.enterOpen([house]),
      () => void this.enterOpen(byMostPlayers(this.houses.houses)),
    );
    this.form.addEventListener("submit", (event) => {
      event.preventDefault();
      // "Enter" in the name field also submits, with the code still folded away: nothing to send yet.
      if (this.codeBox.open) void this.enterByCode();
      else this.name.blur();
    });
    this.codeBox.addEventListener("toggle", () => this.syncCodeRequired());
    this.syncCodeRequired();
    // A phone forgotten on this screen shouldn't hold a connection (and keep the free server awake).
    document.addEventListener("visibilitychange", () => this.syncList());
  }

  show(message = ""): void {
    this.form.hidden = false;
    this.say(message);
    this.syncList();
  }

  hide(): void {
    this.form.hidden = true;
    this.houses.stop();
  }

  say(message: string): void {
    this.error.textContent = message;
  }

  private syncList(): void {
    if (this.fromQr) return;
    if (document.hidden || this.form.hidden) this.houses.stop();
    else this.houses.start();
  }

  /** A required field inside a closed <details> blocks the form without showing why. */
  private syncCodeRequired(): void {
    this.code.required = this.codeBox.open;
  }

  private async enterByCode(): Promise<void> {
    await this.exclusively(async () => {
      try {
        this.onJoined(await this.join(this.code.value.trim().toUpperCase(), false));
      } catch (err) {
        this.say(await joinErrorMessage(err));
      }
    });
  }

  /** Tries each house in order: the first ones may fill up or start in the meantime. */
  private async enterOpen(houses: readonly OpenHouse[]): Promise<void> {
    if (!this.name.reportValidity()) return;
    await this.exclusively(async () => {
      let kicked = false;
      for (const { code } of houses) {
        try {
          return this.onJoined(await this.join(code, true));
        } catch (err) {
          kicked ||= wasKicked(err);
          console.warn(`No se pudo entrar en la casa ${code}:`, err);
        }
      }
      if (kicked) this.say(KICKED_MESSAGE);
      else this.say(navigator.onLine ? "Esa casa se llenó o cerró justo ahora. Elige otra." : "No tienes internet.");
      this.houses.refresh();
    });
  }

  private join(code: string, fromList: boolean): Promise<Room> {
    return this.client.joinById(code, { role: "player", name: this.name.value.trim(), fromList, device: deviceId() });
  }

  /** A double tap would send two joins = two seats for the same person. */
  private async exclusively(action: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.form.classList.add("entering");
    this.say("");
    try {
      await action();
    } finally {
      this.busy = false;
      this.form.classList.remove("entering");
    }
  }
}
