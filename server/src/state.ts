import { schema, t, type SchemaType } from "@colyseus/schema";

// PUBLIC state only: everything here is synced to EVERY client (TV and phones).
// Never put inventories, secret goals or search results here: they would leak
// to all phones even if the UI hides them. Private data goes via client.send().

export const PlayerState = schema({
  name: t.string(),
  // Derived from (x, z) by the server; never set it directly (see MansionRoom.placePlayer).
  zone: t.string(),
  // World position in meters + heading in radians (atan2(dx, dz), 0 = facing +Z / south,
  // same as Three.js rotation.y). Public for now: the TV draws everyone (plan step 8 hides secret roles).
  x: t.float32(),
  z: t.float32(),
  facing: t.float32(),
  sanity: t.uint8(),
  // What the TV says this player is doing ("Registra el sofá"), never the outcome. "" = nothing special.
  doing: t.string(),
  connected: t.boolean(),
  // Public on purpose: the TV shows WHO already chose, never WHAT (choice lives server-side).
  // Unused since turns were removed; kept for the upcoming timed votes.
  hasChosen: t.boolean(),
}, "PlayerState");
export type PlayerState = SchemaType<typeof PlayerState>;

export const ZoneState = schema({
  name: t.string(),
  explored: t.boolean(),
  // Map layout is public (TV draws it); what's INSIDE each zone stays hidden.
  neighbors: t.array("string"),
}, "ZoneState");
export type ZoneState = SchemaType<typeof ZoneState>;

/**
 * Game flow (real time since 2026-11-16): "espera" (lobby, nobody moves) → "explorando"
 * (free movement, simulated by the server). Timed votes will add their own phase later
 * (they'll reuse `round`, `secondsLeft` and `hasChosen`).
 */
export type Phase = "espera" | "explorando";

/**
 * Public position of the monster: the TV shows where it walks and phones in its room see it.
 * Who steers it (AI or a traitor) is NOT here on purpose: see game/monster.ts.
 */
export const MonsterState = schema({
  active: t.boolean(),
  x: t.float32(),
  z: t.float32(),
  facing: t.float32(),
  zone: t.string(),
}, "MonsterState");
export type MonsterState = SchemaType<typeof MonsterState>;

export const MansionState = schema({
  scenarioName: t.string(),
  phase: t.string(),
  round: t.uint16(),
  secondsLeft: t.uint8(),
  // Seconds since the game started (the TV's clock).
  elapsed: t.uint16(),
  monster: t.ref(MonsterState),
  players: t.map(PlayerState),
  zones: t.map(ZoneState),
  // Narration feed for the TV: describes WHAT people do, never the outcome.
  log: t.array("string"),
}, "MansionState");
export type MansionState = SchemaType<typeof MansionState>;
