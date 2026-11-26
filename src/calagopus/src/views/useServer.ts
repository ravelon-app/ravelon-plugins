import { useCallback, useEffect, useState } from "react";
import { client, setLive, store, useStore } from "../store";
import { type GameServer, type Problem, problemOf } from "../types";

export type ServerState =
  | { phase: "loading"; server?: GameServer }
  | { phase: "ready"; server: GameServer }
  | { phase: "gone" }
  | { phase: "error"; problem: Problem | null; message: string; server?: GameServer };

/**
 * The server as the list has it, read from the panel when the frame has no
 * list (a workspace pane) and again on `refresh`.
 */
export function useServer(panelId: string, uuid: string): { state: ServerState; refresh: () => void } {
  const listed = useStore(store, (state) => state.lists[panelId]?.servers.find((server) => server.uuid === uuid));
  const ready = useStore(store, (state) => state.phase === "ready");
  const [state, setState] = useState<ServerState>(listed ? { phase: "ready", server: listed } : { phase: "loading" });
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  // Runs when the server is asked for again or appears in or leaves the list, not for every list update.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `listed === undefined` on purpose
  useEffect(() => {
    if (listed && revision === 0) {
      setState({ phase: "ready", server: listed });
      return;
    }
    if (!ready) return;
    let active = true;
    setState((current) => ({ phase: "loading", server: "server" in current ? current.server : undefined }));
    let panel: ReturnType<typeof client>;
    try {
      panel = client(panelId);
    } catch (error) {
      setState({ phase: "error", problem: problemOf(error), message: String(error) });
      return;
    }
    panel
      .server(uuid)
      .then(async (server) => {
        if (!active) return;
        setState({ phase: "ready", server });
        if (!server.suspended && !server.status) {
          const usage = await panel.resources(uuid).catch(() => null);
          if (usage?.state) setLive(panelId, uuid, usage.state);
        }
      })
      .catch((error) => {
        if (!active) return;
        const problem = problemOf(error);
        if (problem === "notFound") setState({ phase: "gone" });
        else setState({ phase: "error", problem, message: error instanceof Error ? error.message : String(error) });
      });
    return () => {
      active = false;
    };
  }, [panelId, uuid, revision, ready, listed === undefined]);

  return { state: listed && state.phase === "loading" && revision === 0 ? { phase: "ready", server: listed } : state, refresh };
}
