import { defineServer, defineRoom, listen } from "colyseus";
import { MansionRoom } from "./rooms/MansionRoom.ts";

const PORT = Number(process.env.PORT ?? 2567);

const server = defineServer({
  rooms: {
    mansion: defineRoom(MansionRoom),
  },
});

listen(server, PORT).catch((err: unknown) => {
  // Fail loud: a server that silently didn't bind looks like a network problem on the phones.
  console.error("No se pudo iniciar el servidor:", err);
  process.exit(1);
});
