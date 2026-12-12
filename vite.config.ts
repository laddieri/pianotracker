import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// BASE_PATH lets the same build be hosted at a sub-path, e.g. GitHub Pages:
//   BASE_PATH=/pianotracker/ npm run build
const base = process.env.BASE_PATH ?? "/";

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false, // registered in main.tsx
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "My Piano Book",
        short_name: "Piano",
        description: "Practice pages, backing tracks and checklist for piano.",
        theme_color: "#1E3A8A",
        background_color: "#FFFFFF",
        display: "standalone",
        orientation: "any",
        start_url: base,
        scope: base,
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // App shell + pdf.js worker/fonts/cmaps. Book files live in IndexedDB, never here.
        globPatterns: ["**/*.{js,mjs,css,html,svg,png,woff2,pfb,ttf,bcmap,wasm,icc,json}"],
        // Only the Latin font subsets are needed offline.
        globIgnores: ["**/*-{cyrillic,cyrillic-ext,greek,greek-ext,hebrew,vietnamese,math,symbols}-*.woff2"],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: "index.html",
        // We register the worker ourselves (injectRegister: false), so the plugin doesn't
        // turn these on for us. Without them a new deploy installs but sits "waiting"
        // behind the old version on every device that already has the app.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
