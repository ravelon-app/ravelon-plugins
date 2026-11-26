/** `npm run dev`: the plugin in a normal browser with the SDK's mock bridge and a fake Checkmk site (`mock.ts`). */
import { installMockBridge } from "@ravelon/plugin-sdk/mock";
import { mockHosts, mockRoutes, seedMockSites } from "./mock";

seedMockSites();
installMockBridge({ pluginId: "app.ravelon.checkmk", routes: mockRoutes(), hosts: mockHosts });
await import("./main");
