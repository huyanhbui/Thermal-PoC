import { useEffect, useMemo, useRef, useState } from "react";
import type { HistoryResponse, ServerState } from "./types";
import type { Connection } from "./useLiveState";

/** How much measured history the chart shows. Matches the ~5 minutes the
 *  brief asks for, and is what we request from /api/history. */
export const HISTORY_WINDOW_S = 300;

export interface Point {
  /** Browser-clock milliseconds (see the clock normalisation below). */
  t: number;
  temp: number | null;
}

export interface NodeSeries {
  name: string;
  points: Point[];
}

interface Tracks {
  [node: string]: Point[];
}

export function useHistory(state: ServerState | null, connection: Connection): NodeSeries[] {
  const [tracks, setTracks] = useState<Tracks>({});
  const offsetS = useRef(0);
  const lastApplied = useRef<ServerState | null>(null);
  const loadToken = useRef(0);

  // Backfill whenever the socket becomes live: once at page load, and once
  // more after a reconnection, which leaves a real hole in the series. This
  // fires on an edge, not a timer -- it is not polling.
  useEffect(() => {
    if (connection !== "live") return;
    const token = ++loadToken.current;

    void (async () => {
      try {
        const response = await fetch(`/api/history?window_s=${HISTORY_WINDOW_S}`);
        if (!response.ok) return;
        const body = (await response.json()) as HistoryResponse;
        if (token !== loadToken.current) return;

        // History carries *server* timestamps. The browser is often on the
        // other machine, whose clock can differ by minutes -- enough to push
        // the whole backfill off the visible window. Normalise using the
        // response's Date header, which is the server's own clock at the
        // moment it answered.
        //
        // Deliberately NOT derived from the newest sample: that assumes the
        // newest sample is "now", which is exactly false when an agent has
        // died -- the case where "last reading 4m ago" matters most.
        const serverDate = Date.parse(response.headers.get("date") ?? "");
        offsetS.current = Number.isNaN(serverDate) ? 0 : (serverDate - Date.now()) / 1000;

        const restored: Tracks = {};
        for (const [name, samples] of Object.entries(body.nodes)) {
          restored[name] = samples.map((s) => ({
            t: (s.ts - offsetS.current) * 1000,
            temp: s.cpu_temp,
          }));
        }
        setTracks(restored);
      } catch {
        // No backfill: the chart starts empty and fills from the live feed.
        // Nothing is fabricated to cover the gap.
      }
    })();
  }, [connection]);

  // Append each websocket tick. A stale node appends an explicit null rather
  // than repeating its last reading, so the line breaks where the data did.
  useEffect(() => {
    if (!state || state === lastApplied.current) return;
    lastApplied.current = state;

    const now = Date.now();
    const cutoff = now - HISTORY_WINDOW_S * 1000;
    setTracks((prev) => {
      const next: Tracks = {};
      for (const node of state.nodes) {
        const existing = prev[node.name] ?? [];
        next[node.name] = [
          ...existing,
          { t: now, temp: node.stale ? null : node.cpu_temp },
        ].filter((p) => p.t >= cutoff);
      }
      return next; // nodes absent from the payload drop out entirely
    });
  }, [state]);

  return useMemo(
    () => (state?.nodes ?? []).map((n) => ({ name: n.name, points: tracks[n.name] ?? [] })),
    [state, tracks],
  );
}
