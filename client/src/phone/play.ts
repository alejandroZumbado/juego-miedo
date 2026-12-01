import type { Room } from "@colyseus/sdk";
import { byId } from "../shared/dom.ts";
import { listenFloorPlan } from "../shared/floorPlan.ts";
import { World3D } from "../world3d/world.ts";
import { Input } from "../world3d/input.ts";
import { MoveSender } from "../world3d/moveSender.ts";
import { nearestFurniture } from "../world3d/nearby.ts";
import { pickQuality } from "../world3d/quality.ts";
import { Stats } from "../world3d/stats.ts";
import type { MansionView, MapPayload, PrivateUpdate } from "../shared/types.ts";

/**
 * The in-game phone screen: 3D view + joystick + "Registrar". Sends only intent
 * ("mover", "buscar"); everything it draws comes from the server.
 */
export class PhonePlay {
  private readonly world: World3D;
  private readonly input = new Input(byId("stick"), byId("knob"));
  private readonly sender: MoveSender;
  private map: MapPayload | null = null;
  private view: MansionView | null = null;
  private facing = 0;
  private mouseAim = false;
  // Search in progress: started locally when the server confirms it (privado.registrando).
  private searchStartedAt: number | null = null;
  private readonly searchButton = byId<HTMLButtonElement>("search");
  private readonly searchProgress = byId<HTMLProgressElement>("search-progress");
  private readonly stats: Stats | null;

  constructor(private readonly room: Room) {
    const isTouch = matchMedia("(pointer: coarse)").matches;
    const quality = pickQuality(location.search, isTouch);
    this.world = new World3D(byId("world"), quality, room.sessionId);
    this.stats = this.createStats(quality.name);
    this.sender = new MoveSender((msg) => room.send("mover", msg));
    // Registered BEFORE the phone sends "listo" (main.ts), or the plan could be dropped.
    listenFloorPlan(room, (map) => this.onMap(map));
    this.searchButton.addEventListener("click", () => room.send("buscar"));
    this.bindMouseAim();
    this.world.start((dt) => this.frame(dt));
  }

  setView(view: MansionView): void {
    // First state after a reload: keep pointing where we were instead of snapping south.
    const me = view.players[this.room.sessionId];
    if (!this.view && me) this.facing = me.facing;
    this.view = view;
    this.world.syncPlayers(view.players);
  }

  setPrivate(payload: PrivateUpdate): void {
    if (!payload.registrando) this.searchStartedAt = null;
    // Keep the original start on repeated updates of the same search (e.g. a reload re-sends it).
    else if (this.searchStartedAt === null) this.searchStartedAt = performance.now();
  }

  /** After a reconnect the server dropped our stick input; resend it even if unchanged. */
  onReconnect(): void {
    this.sender.reset();
  }

  dispose(): void {
    this.world.dispose();
  }

  private onMap(map: MapPayload): void {
    // Reconnects re-send the same plan; World3D ignores it, so don't flash "Cargando" again.
    if (this.map) return;
    this.map = map;
    const loading = byId("loading");
    loading.hidden = false;
    this.world
      .setMap(map)
      .then(() => (loading.hidden = true))
      .catch((err: unknown) => {
        // The house still works without furniture models; say so instead of failing silently.
        loading.textContent = `No se pudieron cargar los muebles: ${err instanceof Error ? err.message : String(err)}`;
        console.error(err);
      });
  }

  private frame(dt: number): void {
    const dir = this.input.direction();
    const moving = dir.lengthSq() > 0.0001;
    // Touch: the flashlight follows the walking direction. Mouse: it follows the pointer.
    if (moving && !this.mouseAim) this.facing = Math.atan2(dir.x, dir.y);
    this.world.setOwnFacing(this.facing);
    this.sender.update(dt, { dx: dir.x, dz: dir.y, facing: this.facing });
    this.updateSearchUi();
    this.stats?.tick(dt, this.world.renderer);
  }

  /** ?stats in the URL shows FPS/draw calls; off by default so players never see it. */
  private createStats(qualityName: string): Stats | null {
    if (!new URLSearchParams(location.search).has("stats")) return null;
    const el = byId("stats");
    el.hidden = false;
    return new Stats(el, qualityName);
  }

  private updateSearchUi(): void {
    const me = this.view?.players[this.room.sessionId];
    const searching = this.searchStartedAt !== null && this.map !== null;
    this.searchProgress.hidden = !searching;
    if (searching) {
      const elapsed = (performance.now() - this.searchStartedAt!) / 1000;
      this.searchProgress.value = Math.min(1, elapsed / this.map!.segundosRegistro);
    }
    // Uses the SERVER position (not the interpolated one): the server is who accepts or refuses.
    const near =
      this.map && me && this.view?.phase === "explorando" && !searching ? nearestFurniture(this.map, me.zone, me.x, me.z) : null;
    this.searchButton.hidden = !near;
    if (near) {
      const label = `Registrar ${near.nombre}`;
      if (this.searchButton.textContent !== label) this.searchButton.textContent = label;
    }
  }

  private bindMouseAim(): void {
    this.world.renderer.domElement.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const hit = this.world.floorPointAt(e.clientX, e.clientY);
      const me = this.world.ownPosition();
      if (!hit || !me) return;
      this.facing = Math.atan2(hit.x - me.x, hit.z - me.z);
      this.mouseAim = true;
    });
  }
}
