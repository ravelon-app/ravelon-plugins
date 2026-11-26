import { createI18n } from "@ravelon/plugin-sdk";
import { useI18n } from "@ravelon/plugin-sdk/react";
import type { Problem } from "./types";

/** Every language of `static/locales`, bundled: a plugin frame cannot fetch its own files. */
export const i18n = createI18n({
  catalogs: import.meta.glob("../static/locales/*.json", { eager: true, import: "default" }),
  defaultLocale: "en",
});

export function useT() {
  return useI18n(i18n);
}

export type Translate = (key: string, values?: Record<string, string | number | null | undefined>) => string;

/** The words for a problem, or the error's own message. */
export function problemText(t: Translate, problem: Problem | "nodeNotAllowed" | null | undefined, fallback?: string): string {
  if (problem) return t(`calagopus.problem.${problem}`);
  return fallback || t("calagopus.problem.panelError");
}

/** Bytes for people: 1024-based, with the language's digits. */
export function formatBytes(bytes: number, locale: string): string {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let value = Math.max(0, bytes);
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toLocaleString(locale, { maximumFractionDigits: index === 0 ? 0 : value < 10 ? 1 : 0 })} ${units[index]}`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m ${total % 60}s`;
}

export function formatDate(value: string, locale: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}
