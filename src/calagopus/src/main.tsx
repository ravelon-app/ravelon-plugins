import "@ravelon/plugin-sdk/ravelon.css";
import { whenInit } from "@ravelon/plugin-sdk";
import { bindLocale } from "@ravelon/plugin-sdk/react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { i18n } from "./i18n";

/** Waits for `init` (which surface this frame is), follows Ravelon's language and renders. */
async function start() {
  bindLocale(i18n);
  const init = await whenInit();
  i18n.setLocale(init.locale);
  document.documentElement.lang = i18n.locale;
  i18n.subscribe(() => {
    document.documentElement.lang = i18n.locale;
  });
  const root = document.getElementById("root");
  if (root) createRoot(root).render(<App init={init} />);
}

void start();
