import { defineConfig } from "vite";
import { networkInterfaces } from "node:os";
import { resolve } from "node:path";

/**
 * First private IPv4 of this machine. The TV page uses it to build the QR URL,
 * because the TV is usually opened as localhost, which phones can't reach.
 * Falls back to "localhost" (QR then only works on this PC) and warns.
 */
function lanHost(): string {
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === "IPv4" && !a.internal) return a.address;
    }
  }
  console.warn("[vite] Sin IP de red local: el QR apuntará a localhost.");
  return "localhost";
}

/**
 * Pages of each build. Mode "itch" (npm run build:itch) ships only the TV: itch.io hosts
 * the shared screen, and phones open the Vercel page from the QR (.env.itch).
 */
function pages(mode: string): Record<string, string> {
  if (mode === "itch") return { tv: resolve(__dirname, "tv.html") };
  return {
    phone: resolve(__dirname, "index.html"),
    tv: resolve(__dirname, "tv.html"),
    // Stores (itch, Play) ask for a public privacy page; same look as the game.
    privacidad: resolve(__dirname, "privacidad.html"),
  };
}

export default defineConfig(({ mode }) => ({
  define: { __LAN_HOST__: JSON.stringify(lanHost()) },
  // itch.io serves the game from a sub-folder of its CDN: every URL must be relative.
  base: mode === "itch" ? "./" : "/",
  // host: true = listen on the LAN so phones on the same Wi-Fi can open the page.
  server: { host: true, port: 5173 },
  build: {
    outDir: mode === "itch" ? "dist-itch" : "dist",
    rollupOptions: { input: pages(mode) },
  },
}));
