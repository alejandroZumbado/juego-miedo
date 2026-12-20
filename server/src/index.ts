import { defineServer, defineRoom, listen, LobbyRoom } from "colyseus";
import { MansionRoom } from "./rooms/MansionRoom.ts";

const PORT = Number(process.env.PORT ?? 2567);

const server = defineServer({
  rooms: {
    // Tells the "lobby" whenever a room opens, closes or changes its listing (game/listing.ts).
    mansion: defineRoom(MansionRoom).enableRealtimeListing(),
    // Colyseus' own live list of rooms that aren't private; phones join it while choosing where to enter.
    lobby: defineRoom(LobbyRoom),
  },
});

listen(server, PORT).catch((err: unknown) => {
  // Fail loud: a server that silently didn't bind looks like a network problem on the phones.
  console.error("No se pudo iniciar el servidor:", err);
  process.exit(1);
});
