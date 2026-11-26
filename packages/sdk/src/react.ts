/** React helpers for plugin frames. */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { InitEvent, RavelonEventName, RavelonEvents } from "../ravelon";
import type { I18n, MessageValues } from "./i18n";
import { earlyEvent, hasBridge, on, whenInit } from "./index";

/** The frame's `init` event, `null` until it is known. */
export function useInit(): InitEvent | null {
  const [init, setInit] = useState<InitEvent | null>(null);
  useEffect(() => {
    let active = true;
    void whenInit().then((value) => {
      if (active) setInit(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return init;
}

/** Calls `fn` for every `event`; the newest `fn` is used without resubscribing. */
export function useRavelonEvent<E extends RavelonEventName>(event: E, fn: (payload: RavelonEvents[E]) => void): void {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    if (!hasBridge()) return;
    return on(event, (payload) => latest.current(payload));
  }, [event]);
}

/**
 * Follows Ravelon's language: the `init` locale, early `locale` events and
 * every later one. Call once at the top of the app.
 */
export function bindLocale(i18n: I18n): () => void {
  void whenInit().then((init) => {
    const early = earlyEvent("locale");
    i18n.setLocale(early?.locale ?? init.locale);
  });
  if (!hasBridge()) return () => {};
  return on("locale", (payload) => i18n.setLocale(payload?.locale));
}

/** `t` and the language, re-rendering when the language changes. */
export function useI18n(i18n: I18n): { t: (key: string, values?: MessageValues) => string; locale: string } {
  const locale = useSyncExternalStore(
    useCallback((fn: () => void) => i18n.subscribe(fn), [i18n]),
    () => i18n.locale,
  );
  // A new `t` for every language, so components that memoize on it render again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `locale` is the point
  const t = useCallback((key: string, values?: MessageValues) => i18n.t(key, values), [i18n, locale]);
  return { t, locale };
}

/** Whether the frame is shown (`visibility` events); true until told otherwise. */
export function useVisible(): boolean {
  const [visible, setVisible] = useState(() => earlyEvent("visibility")?.visible ?? true);
  useRavelonEvent("visibility", (payload) => setVisible(Boolean(payload?.visible)));
  return visible;
}

/** Runs `fn` every `ms` while the frame is visible and the document is not hidden. */
export function useInterval(fn: () => void, ms: number | null): void {
  const latest = useRef(fn);
  latest.current = fn;
  const visible = useVisible();
  useEffect(() => {
    if (ms === null || !visible) return;
    const timer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState !== "hidden") latest.current();
    }, ms);
    return () => clearInterval(timer);
  }, [ms, visible]);
}
