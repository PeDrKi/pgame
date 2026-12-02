import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// `npm run dev:ui` chạy Vite (HMR) và chuyển /api, /ws sang Worker đang chạy ở cổng 8787.
export default defineConfig({
  plugins: [preact()], // Preact (cùng cách viết với React) nhỏ hơn nhiều, giúp tải nhanh trên mạng yếu
  build: { outDir: "dist" },
  server: {
    proxy: {
      "/api": "http://localhost:8787",
      "/ws": { target: "ws://localhost:8787", ws: true },
    },
  },
});
