/**
 * Bump when old pages can't play with the new server (public state or messages changed).
 * Keep equal to GAME_VERSION in client/src/shared/openHouses.ts: phones only list rooms with their own number.
 */
export const GAME_VERSION = 1;

/**
 * What strangers see of an open room before entering. PUBLIC like the state: anyone can read
 * it without joining, so only what's already said on the TV's lobby goes here.
 */
export interface OpenHouse {
  version: number;
  /** First player inside; "" while nobody has arrived (the TV itself has no name). */
  anfitrion: string;
  jugadores: number;
  maximo: number;
}

export interface ListingFacts {
  /** The TV's choice. */
  open: boolean;
  /** Without its TV connected, nobody can start the game: a listed room would be a ghost. */
  tvConnected: boolean;
  inLobby: boolean;
  names: readonly string[];
  maxPlayers: number;
}

/** Whether strangers may see and enter the room right now. Joining by code never depends on this. */
export function isListed(facts: ListingFacts): boolean {
  return facts.open && facts.tvConnected && facts.inLobby && facts.names.length < facts.maxPlayers;
}

export function describeHouse(facts: ListingFacts): OpenHouse {
  return { version: GAME_VERSION, anfitrion: facts.names[0] ?? "", jugadores: facts.names.length, maximo: facts.maxPlayers };
}
