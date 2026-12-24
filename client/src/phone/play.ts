import type { Room } from "@colyseus/sdk";
import { byId } from "../shared/dom.ts";
import { listenFloorPlan } from "../shared/floorPlan.ts";
import { World3D } from "../world3d/world.ts";
import { Input } from "../world3d/input.ts";
import { MoveSender } from "../world3d/moveSender.ts";
import { lockedDoorNearby, nearestFurniture, playersInReach } from "../world3d/nearby.ts";
import { pickQuality } from "../world3d/quality.ts";
import { Stats } from "../world3d/stats.ts";
import { AudioEngine } from "../audio/engine.ts";
import { Ambience } from "../audio/ambience.ts";
import { ScareSounds } from "../audio/scareSounds.ts";
import { bindMuteButton } from "./muteButton.ts";
import type { Receiver } from "./inventory.ts";
import type { AmbienceType, MansionView, MapPayload, PrivateUpdate, ScareEvent, ScareType } from "../shared/types.ts";

const PHONE_VOLUME = 0.9;
// Turning speed (rad/s) at full stick while steering the monster in first person.
const MONSTER_TURN = 2.2;
// Vibration per scare (ms on/off). Android only: iOS Safari has no Vibration API.
const VIBRATION: Record<ScareType, number[]> = {
  golpe: [60, 200, 60, 140, 90],
  susurro: [20],
  portazo: [180],
  apagon: [40, 60, 40],
  pasos: [25, 475, 25, 475, 25],
};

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
  /** This phone steers the monster: first-person view, stick = walk and turn. */
  private asMonster = false;
  /** Null until the monster's state arrives: the private notice gets here first. */
  private monsterFacing: number | null = null;
  // Search in progress: started locally when the server confirms it (privado.registrando).
  private searchStartedAt: number | null = null;
  /** What the action button does right now. */
  private action: "buscar" | "abrir" | "soltarMonstruo" = "buscar";
  private readonly searchButton = byId<HTMLButtonElement>("search");
  private readonly searchProgress = byId<HTMLProgressElement>("search-progress");
  private readonly stats: Stats | null;
  private readonly audio = new AudioEngine(PHONE_VOLUME);
  private readonly ambience = new Ambience(this.audio);
  private readonly scareSounds = new ScareSounds(this.audio);
  private ambienceByZone = new Map<string, AmbienceType>();

  /** @param onPlan also told when the plan arrives (the lobby state may not change after it). */
  constructor(
    private readonly room: Room,
    private readonly onPlan?: (map: MapPayload) => void,
  ) {
    const isTouch = matchMedia("(pointer: coarse)").matches;
    const quality = pickQuality(location.search, isTouch);
    this.world = new World3D(byId("world"), quality, room.sessionId);
    this.stats = this.createStats(quality.name);
    this.sender = new MoveSender((msg) => room.send("mover", msg));
    // Registered BEFORE the phone sends "listo" (main.ts), or the plan could be dropped.
    listenFloorPlan(room, (map) => this.onMap(map));
    room.onMessage("susto", (event: ScareEvent) => this.onScare(event));
    this.searchButton.addEventListener("click", () => room.send(this.action));
    bindMuteButton(byId<HTMLButtonElement>("mute"), this.audio);
    this.bindMouseAim();
    this.world.start((dt) => this.frame(dt));
  }

  setView(view: MansionView): void {
    // First state after a reload: keep pointing where we were instead of snapping south.
    const me = view.players[this.room.sessionId];
    if (!this.view && me) this.facing = me.facing;
    this.view = view;
    this.world.syncView(view);
  }

  setPrivate(payload: PrivateUpdate): void {
    this.setAsMonster(payload.monstruo ?? false);
    if (!payload.registrando) this.searchStartedAt = null;
    // Keep the original start on repeated updates of the same search (e.g. a reload re-sends it).
    else if (this.searchStartedAt === null) this.searchStartedAt = performance.now();
  }

  /** Players close enough to hand something to; nobody in the lobby (the server would refuse). */
  receivers(): Receiver[] {
    if (!this.map || this.view?.phase !== "explorando") return [];
    const { players } = this.view;
    return playersInReach(this.map, players, this.room.sessionId).map((id) => ({ id, name: players[id].name }));
  }

  private setAsMonster(on: boolean): void {
    if (this.asMonster === on) return;
    this.asMonster = on;
    this.monsterFacing = null;
    byId("game").classList.toggle("as-monster", on);
    this.world.setAsMonster(on);
    // The stick now means something else: make sure the next reading is sent.
    this.sender.reset();
  }

  /** After a reconnect the server dropped our stick input; resend it even if unchanged. */
  onReconnect(): void {
    this.sender.reset();
  }

  dispose(): void {
    this.world.dispose();
    this.audio.dispose();
  }

  /** Same scare for everyone in the room (server-picked): sound at its point, light, vibration. */
  private onScare(event: ScareEvent): void {
    this.scareSounds.play(event);
    this.world.scare(event);
    if (event.tipo === "apagon") this.ambience.duck(2.5);
    // Feature check, not try/catch: vibrate is simply absent on iOS.
    if ("vibrate" in navigator) navigator.vibrate(VIBRATION[event.tipo]);
  }

  private onMap(map: MapPayload): void {
    // Reconnects re-send the same plan; World3D ignores it, so don't flash "Cargando" again.
    if (this.map) return;
    this.map = map;
    this.onPlan?.(map);
    this.ambienceByZone = new Map(map.zonas.map((z) => [z.id, z.ambiente]));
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
    if (this.asMonster) this.steerMonster(dt);
    else this.walk(dt);
    this.updateSearchUi();
    this.updateAudio();
    this.stats?.tick(dt, this.world.renderer);
  }

  /** First person: up/down walks where it looks, left/right turns. */
  private steerMonster(dt: number): void {
    const monster = this.view?.monster;
    if (!monster?.active) return;
    const dir = this.input.direction();
    this.monsterFacing = (this.monsterFacing ?? monster.facing) - dir.x * MONSTER_TURN * dt;
    const forward = -dir.y;
    this.world.setMonsterFacing(this.monsterFacing);
    this.sender.update(dt, {
      dx: Math.sin(this.monsterFacing) * forward,
      dz: Math.cos(this.monsterFacing) * forward,
      facing: this.monsterFacing,
    });
  }

  private walk(dt: number): void {
    const dir = this.input.direction();
    const moving = dir.lengthSq() > 0.0001;
    // Touch: the flashlight follows the walking direction. Mouse: it follows the pointer.
    if (moving && !this.mouseAim) this.facing = Math.atan2(dir.x, dir.y);
    this.world.setOwnFacing(this.facing);
    this.sender.update(dt, { dx: dir.x, dz: dir.y, facing: this.facing });
  }

  /**
   * Ears follow your rendered avatar; the bed follows the room the SERVER says you're in.
   * Steering the monster changes nothing here: people play without headphones, and a phone that
   * sounds like another room than its neighbours' would give the traitor away.
   */
  private updateAudio(): void {
    const pos = this.world.ownPosition();
    if (pos) this.audio.setListener(pos.x, pos.z);
    const zone = this.view?.players[this.room.sessionId]?.zone;
    const ambience = zone ? this.ambienceByZone.get(zone) : undefined;
    if (ambience) this.ambience.set(ambience);
  }

  /** ?stats in the URL shows FPS/draw calls; off by default so players never see it. */
  private createStats(qualityName: string): Stats | null {
    if (!new URLSearchParams(location.search).has("stats")) return null;
    const el = byId("stats");
    el.hidden = false;
    return new Stats(el, qualityName);
  }

  private showAction(action: typeof this.action, label: string): void {
    this.action = action;
    this.searchButton.hidden = false;
    if (this.searchButton.textContent !== label) this.searchButton.textContent = label;
  }

  private updateSearchUi(): void {
    if (this.asMonster) {
      this.searchProgress.hidden = true;
      return this.showAction("soltarMonstruo", "Dejar el monstruo");
    }
    const me = this.view?.players[this.room.sessionId];
    const searching = this.searchStartedAt !== null && this.map !== null;
    this.searchProgress.hidden = !searching;
    if (searching) {
      const elapsed = (performance.now() - this.searchStartedAt!) / 1000;
      this.searchProgress.value = Math.min(1, elapsed / this.map!.segundosRegistro);
    }
    // Uses the SERVER position (not the interpolated one): the server is who accepts or refuses.
    this.searchButton.hidden = true;
    if (!this.map || !me || this.view?.phase !== "explorando" || searching) return;
    // Door first: you must be almost touching it, so that's what you came for.
    if (lockedDoorNearby(this.map, this.view.lockedDoors, me.zone, me.x, me.z)) return this.showAction("abrir", "Abrir la puerta");
    const near = nearestFurniture(this.map, me.zone, me.x, me.z);
    if (near) this.showAction("buscar", `Registrar ${near.nombre}`);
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
