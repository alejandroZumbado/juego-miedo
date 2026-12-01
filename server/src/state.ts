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
  connected: t.boolean(),
  // Public on purpose: the TV shows WHO already chose, never WHAT (choice lives server-side).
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
 * Round flow (mixed pace): "espera" (lobby) → "eligiendo" (secret choices, timed)
 * → "resolviendo" (all actions applied at once, narrated) → next "eligiendo".
 * Real-time minigames will interrupt this loop in a later phase.
 */
export type Phase = "espera" | "eligiendo" | "resolviendo";

export const MansionState = schema({
  scenarioName: t.string(),
  phase: t.string(),
  round: t.uint16(),
  secondsLeft: t.uint8(),
  players: t.map(PlayerState),
  zones: t.map(ZoneState),
  // Narration feed for the TV: describes WHAT people do, never the outcome.
  log: t.array("string"),
}, "MansionState");
export type MansionState = SchemaType<typeof MansionState>;
