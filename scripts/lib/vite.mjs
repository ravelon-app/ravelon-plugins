// The Vite configuration every built plugin shares, for `npm run dev` in a
// plugin folder and for scripts/build.mjs.
//
// The build is one classic IIFE script (`app.js`) and one stylesheet
// (`app.css`) with fixed names, so the output is reproducible and needs no
// module loading: plugin frames have an opaque origin and the panel CSP
// allows only the plugin's own scripts. No source maps, no module preload
// polyfill (it would fetch), no assets inlined from URLs.
import { resolve } from "node:path";

export function pluginViteConfig(dir, { outDir, command = "build", port } = {}) {
  const shared = {
    root: dir,
    publicDir: false,
    logLevel: "warn",
    clearScreen: false,
    esbuild: { jsx: "automatic", legalComments: "none" },
  };
  if (command === "serve") {
    return {
      ...shared,
      logLevel: "info",
      server: { port: port ?? 5392, strictPort: true, host: "127.0.0.1" },
    };
  }
  return {
    ...shared,
    configFile: false,
    mode: "production",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      outDir,
      emptyOutDir: false,
      sourcemap: false,
      minify: "esbuild",
      target: "es2022",
      modulePreload: false,
      reportCompressedSize: false,
      copyPublicDir: false,
      assetsInlineLimit: 0,
      cssCodeSplit: false,
      lib: {
        entry: resolve(dir, "src/main.tsx"),
        formats: ["iife"],
        name: "RavelonPlugin",
        fileName: () => "app.js",
        cssFileName: "app",
      },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  };
}
