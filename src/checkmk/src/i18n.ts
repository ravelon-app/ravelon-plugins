import { createI18n } from "@ravelon/plugin-sdk";
import { useI18n } from "@ravelon/plugin-sdk/react";
import { CheckmkError } from "./types";

/** Every language of `static/locales`, bundled: a plugin frame cannot fetch its own files. */
export const i18n = createI18n({
  catalogs: import.meta.glob("../static/locales/*.json", { eager: true, import: "default" }),
  defaultLocale: "en",
});

export function useT() {
  return useI18n(i18n);
}

/** The words for an error: a Checkmk problem in the person's language, else its message. */
export function errorText(error: unknown): string {
  if (error instanceof CheckmkError) {
    const text = i18n.t(error.problem);
    return error.detail && error.problem === "backend.theCheckmkSiteAnsweredWith" ? `${text} (${error.detail})` : text;
  }
  return error instanceof Error ? error.message : String(error);
}
