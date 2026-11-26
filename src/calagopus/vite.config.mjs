// `npm run dev`: the plugin in a normal browser with the SDK's mock bridge
// (src/dev.tsx). The build is scripts/build.mjs.
import { pluginViteConfig } from "../../scripts/lib/vite.mjs";

export default pluginViteConfig(import.meta.dirname, { command: "serve", port: 5392 });
