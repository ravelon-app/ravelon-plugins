/**
 * `npm run dev`: the plugin in a normal browser. The SDK's mock bridge
 * stands in for Ravelon and `mock.ts` for a Calagopus panel and Wings.
 * Try `?surface=pane&params={"panelId":…}` or `?surface=panel`.
 */
import { installMockBridge } from "@ravelon/plugin-sdk/mock";
import { mockHosts, mockRoutes, mockSockets, seedMockPanels } from "./mock";

seedMockPanels();
installMockBridge({
  pluginId: "app.ravelon.calagopus",
  routes: mockRoutes(),
  sockets: mockSockets(),
  hosts: mockHosts,
});
await import("./main");
