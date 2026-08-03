import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const SERVER = "http://localhost:8000";

// The built app is served by FastAPI, not by a node process: `npm run build`
// writes into server/static/dist/, which server.py mounts at /static and
// serves index.html from at /. Hence base:"/static/" -- asset URLs have to
// resolve against the mount, not the site root.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "/static/",
  build: {
    outDir: "../server/static/dist",
    emptyOutDir: true,
    sourcemap: false,
  },
  // `npm run dev` serves the UI on :5173 with hot reload and forwards
  // everything stateful to the real Python server on :8000.
  server: {
    port: 5173,
    proxy: {
      "/api": SERVER,
      "/ingest": SERVER,
      "/jobs": SERVER,
      "/ws": { target: SERVER, ws: true },
    },
  },
});
