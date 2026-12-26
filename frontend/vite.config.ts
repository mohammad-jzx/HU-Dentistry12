import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig(({ mode }) => ({
  build: { outDir: mode === "staff" ? "dist/staff" : "dist/public" },
  root: "frontend",
  plugins: [react(), tailwind()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    fs: {
      allow: [".", "../shared", "../node_modules"],
      deny: [".env*", "**/.env*", "**/private/**", "**/.local/**"],
    },
    proxy: { "/api": { target: "http://127.0.0.1:3000", changeOrigin: false } },
  },
}));
