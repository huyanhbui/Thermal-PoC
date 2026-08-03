import { useMemo } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { reading } from "../format";
import { seriesHex } from "../status";
import { HEX } from "../tokens";
import type { NodeState } from "../types";
import { HISTORY_WINDOW_S, type NodeSeries } from "../useHistory";

/** forecaster.py predicts the maximum over the next HORIZON_MIN = 3 minutes. */
const HORIZON_S = 180;
const BUCKET_MS = 2000;

interface Props {
  series: NodeSeries[];
  nodes: NodeState[];
  thresholdC: number;
  live: boolean;
}

interface Row {
  t: number;
  [key: `s${number}`]: number | null | undefined;
}

export function TemperatureChart({ series, nodes, thresholdC, live }: Props) {
  const now = Date.now();
  const xMin = now - HISTORY_WINDOW_S * 1000;
  const xMax = now + HORIZON_S * 1000;

  const data = useMemo<Row[]>(() => {
    const rows = new Map<number, Row>();
    series.forEach((s, i) => {
      for (const point of s.points) {
        const bucket = Math.round(point.t / BUCKET_MS) * BUCKET_MS;
        const row = rows.get(bucket) ?? { t: bucket };
        row[`s${i}`] = point.temp;
        rows.set(bucket, row);
      }
    });
    return [...rows.values()].sort((a, b) => a.t - b.t);
  }, [series]);

  const measured = data.flatMap((r) =>
    series.map((_, i) => r[`s${i}`]).filter((v): v is number => typeof v === "number"),
  );
  const forecasts = nodes
    .map((n) => n.predicted_max)
    .filter((v): v is number => typeof v === "number");

  // One shared °C axis. Two nodes on very different ranges share it rather
  // than getting an axis each -- a second y-scale would invent a relationship
  // between them that isn't in the data.
  // Extra headroom at the top is not cosmetic: the "forecast horizon" caption
  // is pinned inside the top of the band, and a forecast running high will
  // collide with it unless the domain keeps a clear strip up there.
  const span = [...measured, ...forecasts, thresholdC];
  const yMin = Math.floor((Math.min(...span) - 3) / 5) * 5;
  const yMax = Math.ceil((Math.max(...span) + 9) / 5) * 5;

  // Ticks on clean multiples. Left to itself Recharts divides the domain into
  // equal parts and produces 45 / 54 / 63 / 72, which nobody reads a
  // temperature off.
  const yStep = [5, 10, 20, 25].find((s) => (yMax - yMin) / s <= 6) ?? 50;
  const yTicks: number[] = [];
  for (let v = yMin; v <= yMax; v += yStep) yTicks.push(v);

  const ticks = [-300, -240, -180, -120, -60, 0, 180].map((s) => now + s * 1000);
  const tickLabel = (v: number) => {
    const minutes = Math.round((v - now) / 60000);
    if (minutes === 0) return "now";
    return `${minutes > 0 ? "+" : "−"}${Math.abs(minutes)}m`;
  };

  const hasMeasured = measured.length > 0;

  return (
    <div className="flex h-full flex-col" style={{ opacity: live ? 1 : 0.55 }}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className="eyebrow">CPU temperature · last 5 minutes · °C</h2>
        <Legend nodes={nodes} />
      </div>

      <div className="relative mt-3 min-h-[13rem] flex-1">
        {!hasMeasured && (
          <p
            className="absolute inset-0 z-10 grid place-content-center text-center text-[length:var(--text-body)]"
            style={{ color: "var(--color-ink-3)" }}
          >
            No measurements yet. The line starts as soon as an agent reports.
          </p>
        )}
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={HEX.grid} strokeWidth={1} vertical={false} />

            {/* Over the limit is a *place* on the chart, not a hairline to
                squint at. A forecast marker landing in this band is the whole
                demo, and it has to read from the back of a room. */}
            <ReferenceArea
              y1={thresholdC}
              y2={yMax}
              fill={HEX.risk}
              fillOpacity={0.07}
              ifOverflow="hidden"
            />

            {/* The signature: the plot continues 3 minutes past `now`, and that
                region is marked as forecast rather than measurement. */}
            <ReferenceArea
              x1={now}
              x2={xMax}
              fill={HEX.ink3}
              fillOpacity={0.07}
              stroke={HEX.rule}
              strokeOpacity={0.5}
              label={{
                value: "forecast horizon · not measured",
                position: "insideTop",
                fill: HEX.ink3,
                fontSize: 11,
                dy: 6,
              }}
            />

            <XAxis
              dataKey="t"
              type="number"
              domain={[xMin, xMax]}
              ticks={ticks}
              tickFormatter={tickLabel}
              stroke={HEX.rule}
              tick={{ fill: HEX.ink3, fontSize: 11 }}
              tickLine={false}
            />
            <YAxis
              type="number"
              domain={[yMin, yMax]}
              ticks={yTicks}
              width={38}
              stroke={HEX.rule}
              tick={{ fill: HEX.ink3, fontSize: 11 }}
              tickLine={false}
            />

            <Tooltip
              cursor={{ stroke: HEX.ink3, strokeWidth: 1 }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <div
                    className="rounded border px-3 py-2 text-[length:var(--text-micro)]"
                    style={{ background: HEX.panel, borderColor: HEX.rule, color: HEX.ink }}
                  >
                    <div className="eyebrow mb-1">{tickLabel(Number(label))}</div>
                    {payload.map((entry) => {
                      const key = String(entry.dataKey);
                      const i = Number(key.slice(1));
                      return (
                        <div key={key} className="flex items-center gap-2">
                          <span
                            className="inline-block size-2 rounded-full"
                            style={{ background: seriesHex(i) }}
                          />
                          <span>{series[i]?.name}</span>
                          <span className="num ml-auto">
                            {reading(entry.value as number)} °C
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : null
              }
            />

            <ReferenceLine
              y={thresholdC}
              stroke={HEX.ink2}
              strokeWidth={2}
              label={{
                // Match the control's own precision -- rounding to 57 here
                // while the field reads 56.8 makes the chart look like it is
                // plotting something else.
                value: `threshold ${Number.isInteger(thresholdC) ? thresholdC : thresholdC.toFixed(1)} °C`,
                position: "insideBottomLeft",
                fill: HEX.ink2,
                fontSize: 11,
                dy: -4,
              }}
            />
            <ReferenceLine x={now} stroke={HEX.rule} strokeWidth={1} />

            {series.map((s, i) => (
              <Line
                key={s.name}
                type="linear"
                dataKey={`s${i}`}
                name={s.name}
                stroke={seriesHex(i)}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: HEX.panel }}
                isAnimationActive={false}
                connectNulls={false}
              />
            ))}

            {/* predicted_max is a single scalar -- the maximum over the next
                three minutes -- not a curve. It is drawn as a level held
                across the horizon, which is exactly the claim the model
                makes, and dashed so it never reads as measurement. */}
            {nodes.map((node, i) =>
              node.predicted_max === null || node.stale ? null : (
                <ReferenceLine
                  key={`f-${node.name}`}
                  segment={[
                    { x: now, y: node.predicted_max },
                    { x: xMax, y: node.predicted_max },
                  ]}
                  stroke={seriesHex(i)}
                  strokeWidth={2}
                  strokeDasharray="5 5"
                  strokeOpacity={0.9}
                />
              ),
            )}
            {nodes.map((node, i) =>
              node.predicted_max === null || node.stale ? null : (
                <ReferenceDot
                  key={`d-${node.name}`}
                  x={xMax}
                  y={node.predicted_max}
                  r={5}
                  fill={seriesHex(i)}
                  stroke={HEX.panel}
                  strokeWidth={2}
                  // Labelled only when this node is the story. Two nodes
                  // forecasting the same peak put their labels in the same
                  // place, and stacked end-labels read as noise -- the exact
                  // values are already large on the cards above.
                  label={
                    node.flagged
                      ? {
                          value: `${node.predicted_max.toFixed(1)} °C forecast`,
                          position: "left",
                          fill: HEX.risk,
                          fontSize: 12,
                          dx: -8,
                          dy: -12, // clear of its own dashed line
                        }
                      : undefined
                  }
                />
              ),
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Names every mark on the plot, so "what is that line?" is answered before
 *  it is asked. Identity is never left to colour alone. */
function Legend({ nodes }: { nodes: NodeState[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[length:var(--text-micro)]">
      {nodes.map((node, i) => (
        <li key={node.name} className="flex items-center gap-2">
          <span className="h-0.5 w-5 rounded-full" style={{ background: seriesHex(i) }} />
          <span style={{ color: "var(--color-ink-2)" }}>{node.name} measured</span>
        </li>
      ))}
      <li className="flex items-center gap-2">
        <span
          className="h-0.5 w-5 rounded-full"
          style={{
            backgroundImage: `repeating-linear-gradient(90deg, ${HEX.ink2} 0 5px, transparent 5px 10px)`,
          }}
        />
        <span style={{ color: "var(--color-ink-2)" }}>forecast peak, next 3 min</span>
      </li>
      <li className="flex items-center gap-2">
        <span className="h-0.5 w-5" style={{ background: HEX.ink2 }} />
        <span style={{ color: "var(--color-ink-2)" }}>threshold</span>
      </li>
    </ul>
  );
}
