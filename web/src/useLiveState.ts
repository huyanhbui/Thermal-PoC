import { useEffect, useRef, useState } from "react";
import type { ServerState } from "./types";

/** "connecting" only before the first successful open; after that a dropped
 *  socket reports "down" so the UI can stop presenting frozen numbers as live. */
export type Connection = "connecting" | "live" | "down";

const RETRY_MS = 2000;

export interface LiveState {
  state: ServerState | null;
  connection: Connection;
  /** Date.now() of the last payload received, for "last seen" reporting. */
  lastUpdate: number | null;
}

export function useLiveState(): LiveState {
  const [state, setState] = useState<ServerState | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [lastUpdate, setLastUpdate] = useState<number | null>(null);

  const unmounted = useRef(false);
  const socket = useRef<WebSocket | null>(null);
  const retry = useRef<number | null>(null);

  useEffect(() => {
    unmounted.current = false;

    const connect = () => {
      if (unmounted.current) return;
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const sock = new WebSocket(`${proto}//${location.host}/ws`);
      socket.current = sock;

      sock.onopen = () => {
        if (!unmounted.current) setConnection("live");
      };
      sock.onmessage = (event) => {
        if (unmounted.current) return;
        setState(JSON.parse(event.data as string) as ServerState);
        setLastUpdate(Date.now());
        setConnection("live");
      };
      sock.onerror = () => sock.close();
      sock.onclose = () => {
        if (unmounted.current) return;
        setConnection("down");
        retry.current = window.setTimeout(connect, RETRY_MS);
      };
    };

    connect();

    return () => {
      unmounted.current = true;
      if (retry.current !== null) window.clearTimeout(retry.current);
      socket.current?.close();
    };
  }, []);

  return { state, connection, lastUpdate };
}
