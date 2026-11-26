/** The SDK's components with this plugin's words filled in. */
import { Confirm as BaseConfirm, Loading as BaseLoading } from "@ravelon/plugin-sdk/ui";
import type { ComponentProps } from "react";
import { useT } from "./i18n";

export { Badge, Banner, Button, Dialog, Dot, Empty, Field, Icon, Meter, SearchField, Segmented, type Tone } from "@ravelon/plugin-sdk/ui";

export function Loading({ text }: { text?: string }) {
  const { t } = useT();
  return <BaseLoading text={text ?? t("checkmkPage.loading")} />;
}

export function Confirm(props: Omit<ComponentProps<typeof BaseConfirm>, "cancel">) {
  const { t } = useT();
  return <BaseConfirm {...props} cancel={t("checkmk.cancel")} />;
}

/** Checkmk's tones onto the kit's. */
export function tone(value: "success" | "warning" | "danger" | "info" | "idle"): "ok" | "warn" | "err" | "info" | "idle" {
  return value === "success" ? "ok" : value === "warning" ? "warn" : value === "danger" ? "err" : value;
}
