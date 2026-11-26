import { copyAddress } from "../../actions";
import { useT } from "../../i18n";
import type { ServerTarget } from "../../nav";
import { connectAddress } from "../../people";
import type { GameServer } from "../../types";
import { Badge, Button, Loading } from "../../ui";
import { usePorts } from "./Overview";

/** The server's ports: address, alias and notes, the primary one first. */
export function NetworkSection({ target, server }: { target: ServerTarget; server: GameServer }) {
  const { t } = useT();
  const ports = usePorts(target, server);
  if (ports === null) return <Loading />;
  if (ports === "denied") return <p className="rv-muted">{t("calagopus.overview.portsDenied")}</p>;
  if (ports === "failed") return <p className="rv-error">{t("calagopus.problem.panelError")}</p>;
  return (
    <section className="rv-section" aria-label={t("calagopus.overview.ports")}>
      <h2 className="rv-heading">{t("calagopus.overview.ports")}</h2>
      {ports.allocations.length ? (
        <table className="rv-table">
          <tbody>
            {ports.allocations.map((allocation) => {
              const address = connectAddress(allocation);
              return (
                <tr key={allocation.uuid || `${allocation.ip}:${allocation.port}`}>
                  <td className="rv-mono">{address ?? "–"}</td>
                  <td className="rv-muted rv-mono">{allocation.ipAlias ? `${allocation.ip}:${allocation.port}` : ""}</td>
                  <td className="rv-muted">{allocation.notes ?? ""}</td>
                  <td>{allocation.primary ? <Badge tone="accent">{t("calagopus.overview.primary")}</Badge> : null}</td>
                  <td>
                    {address ? (
                      <Button
                        small
                        kind="ghost"
                        icon="copy"
                        label={t("calagopus.address.copy", { address })}
                        onClick={() => void copyAddress(address).catch(() => {})}
                      />
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="rv-muted">{t("calagopus.overview.noAddress")}</p>
      )}
    </section>
  );
}
