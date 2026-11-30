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

export default defineConfig({
  define: { __LAN_HOST__: JSON.stringify(lanHost()) },
  // host: true = listen on the LAN so phones on the same Wi-Fi can open the page.
  server: { host: true, port: 5173 },
  build: {
    rollupOptions: {
      input: {
        phone: resolve(__dirname, "index.html"),
        tv: resolve(__dirname, "tv.html"),
        // 3D room prototype (2026-11-30): visual/perf test, remove once the real map exists.
        proto: resolve(__dirname, "proto.html"),
      },
    },
  },
});
