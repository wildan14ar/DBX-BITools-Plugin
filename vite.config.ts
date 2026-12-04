import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const watching = process.argv.includes("--watch");
// Build output and dev data must never trigger another build.
const ignored = ["**/ui/**", "**/dist/**", "**/.dbx-dev/**", "**/node_modules/**"];

export default defineConfig({
  // Relative asset URLs are required for the sandbox's dbx-plugin:// scheme.
  base: "./",
  server: { watch: { ignored } },
  plugins: [
    tailwindcss(),
    react(),
    { name: "dbx-build-signal", closeBundle() { console.log("DBX_UI_BUILD_SUCCESS"); } },
  ],
  build: {
    outDir: "ui",
    // Emptying ui/ on every watch rebuild deletes the directory the watcher
    // is scanning, which crashes with ENOENT.
    emptyOutDir: !watching,
    // Only enable Rolldown's watcher for `vite build --watch`. Setting this
    // unconditionally turns every plain `vite build` into a watch process.
    ...(watching ? { watch: { exclude: ignored } } : {}),
  },
});
