import { schema, t, type SchemaType } from "@colyseus/schema";

// PUBLIC state only: everything here is synced to EVERY client (TV and phones).
// Never put inventories, secret goals or search results here: they would leak
// to all phones even if the UI hides them. Private data goes via client.send().

export const PlayerState = schema({
  name: t.string(),
  zone: t.string(),
  sanity: t.uint8(),
  connected: t.boolean(),
}, "PlayerState");
export type PlayerState = SchemaType<typeof PlayerState>;

export const ZoneState = schema({
  name: t.string(),
  explored: t.boolean(),
  // Map layout is public (TV draws it); what's INSIDE each zone stays hidden.
  neighbors: t.array("string"),
}, "ZoneState");
export type ZoneState = SchemaType<typeof ZoneState>;

export const MansionState = schema({
  scenarioName: t.string(),
  players: t.map(PlayerState),
  zones: t.map(ZoneState),
  // Narration feed for the TV: describes WHAT people do, never the outcome.
  log: t.array("string"),
}, "MansionState");
export type MansionState = SchemaType<typeof MansionState>;
