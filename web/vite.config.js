import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// dev: `npm install && npm run dev` → http://localhost:5173
// the app renders honest mock data with no backend; when server/app.py is up on :8000,
// point VITE_API at it and swap the mock fetches for the real SSE endpoints.
//
// The stage uses DialogLab's actual TalkingHead library (libs/talkinghead.mjs), which imports
// `three/addons/*` — Vite needs that mapped to three's examples/jsm. Optional real lip-sync:
// set VITE_TTS_ENDPOINT and a TTS_API_KEY in localStorage; otherwise heads render + gesture.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "three/addons": "three/examples/jsm" } },
  // Trailing slash so `/api.js` (the frontend bridge module) is not proxied away.
  server: { port: 5173, proxy: { "/api/": { target: "http://localhost:8000", rewrite: (p) => p.replace(/^\/api/, "") } } },
});
