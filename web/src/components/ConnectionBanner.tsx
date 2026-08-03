import { secondsAgo } from "../format";
import type { Connection } from "../useLiveState";

interface Props {
  connection: Connection;
  lastUpdate: number | null;
}

/** The failure mode this exists to prevent: the server dies and the screen
 *  keeps showing the last numbers as if they were current. */
export function ConnectionBanner({ connection, lastUpdate }: Props) {
  if (connection === "live") return null;

  const firstLoad = connection === "connecting";

  return (
    <div
      role="status"
      className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b px-6 py-2.5 text-[length:var(--text-body)]"
      style={{
        background: "var(--color-panel)",
        borderColor: firstLoad ? "var(--color-rule)" : "var(--color-risk)",
        color: firstLoad ? "var(--color-ink-2)" : "var(--color-risk)",
      }}
    >
      <span className="plate text-[length:var(--text-micro)]">
        {firstLoad ? "Connecting" : "Disconnected"}
      </span>
      <span style={{ color: "var(--color-ink-2)" }}>
        {firstLoad
          ? "Opening the live feed to the server."
          : "Lost the live feed — retrying every 2 seconds. Everything below is the last known state, not current."}
      </span>
      {!firstLoad && lastUpdate && (
        <span className="num text-[length:var(--text-micro)]" style={{ color: "var(--color-ink-3)" }}>
          last update {secondsAgo(lastUpdate, Date.now())}
        </span>
      )}
    </div>
  );
}
