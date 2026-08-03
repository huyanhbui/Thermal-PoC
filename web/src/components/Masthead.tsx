import type { Connection } from "../useLiveState";

interface Props {
  connection: Connection;
  modelLoaded: boolean | null;
  queueLen: number | null;
}

export function Masthead({ connection, modelLoaded, queueLen }: Props) {
  const live = connection === "live";

  return (
    <header
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b px-6 py-3"
      style={{ borderColor: "var(--color-rule)", background: "var(--color-panel)" }}
    >
      <h1 className="plate text-[length:var(--text-lede)] leading-none">
        Thermal auto-balancer
      </h1>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[length:var(--text-micro)]">
        {queueLen !== null && (
          <span style={{ color: "var(--color-ink-3)" }}>
            queue <span className="num" style={{ color: "var(--color-ink-2)" }}>{queueLen}</span>
          </span>
        )}

        {/* The demo tells the truth about whether the model is trained. */}
        {modelLoaded !== null && (
          <span
            className="rounded border px-2 py-1 leading-none"
            style={{
              borderColor: modelLoaded ? "var(--color-rule)" : "var(--color-closing)",
              color: modelLoaded ? "var(--color-ink-2)" : "var(--color-closing)",
            }}
          >
            {modelLoaded ? "Random Forest" : "Linear-trend fallback — model not trained"}
          </span>
        )}

        <span className="flex items-center gap-2" style={{ color: "var(--color-ink-2)" }}>
          <span
            className="inline-block size-2 rounded-full"
            style={{ background: live ? "var(--color-node-b)" : "var(--color-risk)" }}
          />
          {live ? "Live" : connection === "connecting" ? "Connecting" : "Disconnected"}
        </span>
      </div>
    </header>
  );
}
