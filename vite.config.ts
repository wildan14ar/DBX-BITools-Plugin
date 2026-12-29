import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const watching = process.argv.includes("--watch");
// Build output and dev data must never trigger another build.
const ignored = ["**/ui/**", "**/dist/**", "**/.dbx-dev/**", "**/node_modules/**"];

export default defineConfig({
  // Relative asset URLs are required for the sandbox's dbx-plugin:// scheme.
  base: "./",
  // echarts-gl imports files of ECharts without their extension, which the exports of ECharts 6 do not have.
  resolve: { alias: [{ find: /^echarts\/lib\/(.+?)(\.js)?$/, replacement: `${import.meta.dirname}/node_modules/echarts/lib/$1.js` }] },
  server: { watch: { ignored } },
  plugins: [
    tailwindcss(),
    react(),
    {
      name: "dbx-no-preload",
      // After Vite has written its lists of files to preload into the code.
      writeBundle(_options, bundle) {
        for (const file of Object.values(bundle)) {
          if (file.type === "chunk" && /__vite__mapDeps\(\[\d/.test(file.code)) this.error(`${file.fileName} preloads files, which DBX refuses.`);
        }
      },
    },
    { name: "dbx-build-signal", closeBundle() { console.log("DBX_UI_BUILD_SUCCESS"); } },
  ],
  build: {
    outDir: "ui",
    // DBX refuses the link elements with which lazy parts would load the stylesheet
    // again ("Unable to preload CSS"). One stylesheet and no preloads avoids them.
    cssCodeSplit: false,
    modulePreload: false,
    // Emptying ui/ on every watch rebuild deletes the directory the watcher
    // is scanning, which crashes with ENOENT.
    emptyOutDir: !watching,
    // Only enable Rolldown's watcher for `vite build --watch`. Setting this
    // unconditionally turns every plain `vite build` into a watch process.
    ...(watching ? { watch: { exclude: ignored } } : {}),
  },
});
