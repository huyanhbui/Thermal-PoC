import { ConnectionBanner } from "./components/ConnectionBanner";
import { EmptyState } from "./components/EmptyState";
import { meterScale } from "./components/HeadroomMeter";
import { Masthead } from "./components/Masthead";
import { NodeCard } from "./components/NodeCard";
import { SavingsPanel } from "./components/SavingsPanel";
import { TemperatureChart } from "./components/TemperatureChart";
import { ThresholdControl } from "./components/ThresholdControl";
import { useHistory } from "./useHistory";
import { useLiveState } from "./useLiveState";
import type { NodeState } from "./types";

/** Where work goes while `node` is held: the first other node that is neither
 *  flagged nor stale. Null when there is nowhere cooler to send it. */
function divertTarget(nodes: NodeState[], node: NodeState): string | null {
  return nodes.find((n) => n.name !== node.name && !n.flagged && !n.stale)?.name ?? null;
}

export function App() {
  const { state, connection, lastUpdate } = useLiveState();
  const series = useHistory(state, connection);
  const live = connection === "live";

  // When a node last actually reported, taken from its own series rather than
  // from the socket, so a stale card can say how long it has been quiet.
  const lastSeen = new Map(
    series.map((s) => {
      for (let i = s.points.length - 1; i >= 0; i--) {
        const point = s.points[i];
        if (point && point.temp !== null) return [s.name, point.t] as const;
      }
      return [s.name, null] as const;
    }),
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <Masthead
        connection={connection}
        modelLoaded={state?.model_loaded ?? null}
        queueLen={state?.queue_len ?? null}
      />
      <ConnectionBanner connection={connection} lastUpdate={lastUpdate} />

      <main className="grid flex-1 gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:p-6">
        {/* Reading order answers the three questions in priority: is anything
            about to overheat, what is the evidence, what did we save. */}
        <div className="flex min-w-0 flex-col gap-5">
          {state === null ? (
            <LoadingPanel />
          ) : state.nodes.length === 0 ? (
            <EmptyState />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2">
              {state.nodes.map((node, index) => (
                <NodeCard
                  key={node.name}
                  node={node}
                  index={index}
                  thresholdC={state.threshold_c}
                  divertTo={divertTarget(state.nodes, node)}
                  live={live}
                  lastSeenAt={lastSeen.get(node.name) ?? null}
                  scale={meterScale(state.nodes, state.threshold_c)}
                />
              ))}
            </div>
          )}

          {state !== null && state.nodes.length > 0 && (
            <section
              // 16rem keeps masthead + cards + chart inside a 1280x720
              // projector without scrolling; flex-1 lets it take the slack on
              // taller screens.
              className="flex min-h-[16rem] flex-1 flex-col rounded-lg border p-5"
              style={{ background: "var(--color-panel)", borderColor: "var(--color-rule)" }}
            >
              <TemperatureChart
                series={series}
                nodes={state.nodes}
                thresholdC={state.threshold_c}
                live={live}
              />
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-5">
          <ThresholdControl thresholdC={state?.threshold_c ?? 75} live={live} />
          {state !== null && <SavingsPanel esg={state.esg} live={live} />}
        </aside>
      </main>
    </div>
  );
}

function LoadingPanel() {
  return (
    <section
      className="rounded-lg border p-8"
      style={{ borderColor: "var(--color-rule)", background: "var(--color-panel)" }}
    >
      <p style={{ color: "var(--color-ink-2)" }}>Waiting for the first reading from the server.</p>
    </section>
  );
}
