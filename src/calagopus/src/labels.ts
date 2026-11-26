import { formatBytes, type Translate } from "./i18n";
import type { ServerPhase } from "./model";
import type { GameServer } from "./types";

/** What each server phase is called, beside its status dot. */
export const PHASE_LABEL: Record<ServerPhase, string> = {
  running: "calagopus.phase.running",
  starting: "calagopus.phase.starting",
  stopping: "calagopus.phase.stopping",
  offline: "calagopus.phase.offline",
  installing: "calagopus.phase.installing",
  installFailed: "calagopus.phase.installFailed",
  restoring: "calagopus.phase.restoring",
  restoreFailed: "calagopus.phase.restoreFailed",
  transferring: "calagopus.phase.transferring",
  suspended: "calagopus.phase.suspended",
  unknown: "calagopus.phase.unknown",
};

/** CPU in cores (the panel counts percent of one core), with up to two decimals. */
export function cores(cpu: number, locale: string): string {
  return (cpu / 100).toLocaleString(locale, { maximumFractionDigits: 2 });
}

/** A limit in MiB as bytes for people, or "Unlimited" for 0. */
export function limitBytes(megabytes: number, t: Translate, locale: string): string {
  return megabytes > 0 ? formatBytes(megabytes * 1024 * 1024, locale) : t("calagopus.limits.unlimited");
}

/** `4 CPU · 16 GB RAM · 60 GB disk`, the row's short summary of the limits. */
export function limitsText(limits: GameServer["limits"], t: Translate, locale: string): string {
  return t("calagopus.limits.short", {
    cpu: limits.cpu > 0 ? cores(limits.cpu, locale) : "∞",
    memory: limits.memory > 0 ? formatBytes(limits.memory * 1024 * 1024, locale) : "∞",
    disk: limits.disk > 0 ? formatBytes(limits.disk * 1024 * 1024, locale) : "∞",
  });
}

export function toneOf(tone: "success" | "warning" | "danger" | "info" | "idle"): "ok" | "warn" | "err" | "info" | "idle" {
  return tone === "success" ? "ok" : tone === "warning" ? "warn" : tone === "danger" ? "err" : tone;
}
