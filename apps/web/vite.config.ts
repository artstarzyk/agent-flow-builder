import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const serverTarget = "http://localhost:3001";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/flows": { target: serverTarget, changeOrigin: true },
      "/faq": { target: serverTarget, changeOrigin: true },
      "/conversations": { target: serverTarget, changeOrigin: true, ws: true },
    },
  },
});
