import { schema, t, type SchemaType } from "@colyseus/schema";

// PUBLIC state only: everything here is synced to EVERY client (TV and phones).
// Never put inventories, secret goals or search results here: they would leak
// to all phones even if the UI hides them. Private data goes via client.send().

export const PlayerState = schema({
  name: t.string(),
  // Character id (game/characters.ts). Public: a costume, not a secret. "" only if none is free.
  character: t.string(),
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
 * "perdida" = the candle went out, "ganada" = story completed; from both the TV can take everyone back to "espera".
 */
export type Phase = "espera" | "explorando" | "perdida" | "ganada";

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

/** The group ritual, as drawn by the TV. Who holds which symbol is secret (game/ritual.ts). */
export const RitualState = schema({
  active: t.boolean(),
  // Symbols in the order they must be touched; the first `done` already were.
  order: t.array("string"),
  done: t.uint8(),
  round: t.uint8(),
  // Time for the current symbol, so the TV can draw it running out.
  seconds: t.uint8(),
}, "RitualState");
export type RitualState = SchemaType<typeof RitualState>;

export const MansionState = schema({
  scenarioName: t.string(),
  phase: t.string(),
  round: t.uint16(),
  secondsLeft: t.uint8(),
  // Height left, 0–100. Never the seconds: the candle is the only clock, and its speed is secret.
  candle: t.uint8(),
  // Burning faster than normal right now (the TV stretches the flame).
  candleFast: t.boolean(),
  monster: t.ref(MonsterState),
  ritual: t.ref(RitualState),
  players: t.map(PlayerState),
  zones: t.map(ZoneState),
  // Narration feed for the TV: describes WHAT people do, never the outcome.
  log: t.array("string"),
  // Ids of doors still closed with a key (which key opens them is secret).
  lockedDoors: t.array("string"),
  // The TV's choice: true = strangers can find this room in the list (while there's room and it hasn't started).
  open: t.boolean(),
}, "MansionState");
export type MansionState = SchemaType<typeof MansionState>;
