import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Saat `npm run dev`, request /api diteruskan ke stack docker-compose (port 8080).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": "http://localhost:8080" } },
});
