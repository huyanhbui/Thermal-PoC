import { useEffect, useRef, useState } from "react";
import { reading, secondsAgo, signedReading } from "../format";
import { seriesColor, verdictFor } from "../status";
import type { NodeState } from "../types";
import { HeadroomMeter, type MeterScale } from "./HeadroomMeter";

interface Props {
  node: NodeState;
  index: number;
  thresholdC: number;
  /** The node work goes to instead while this one is held, if there is one. */
  divertTo: string | null;
  /** False when the socket is down: values are frozen, not current. */
  live: boolean;
  /** Browser-clock time of this node's last actual reading, from the chart
   *  series. The websocket payload has no per-node sample timestamp, so the
   *  socket's own last-message time would say "0s ago" next to "no telemetry". */
  lastSeenAt: number | null;
  /** Shared across cards so the two nodes stay comparable. */
  scale: MeterScale;
}

export function NodeCard({ node, index, thresholdC, divertTo, live, lastSeenAt, scale }: Props) {
  const verdict = verdictFor(node, thresholdC);

  // The whole motion budget: one 900ms flash on the *transition* into at-risk.
  // After that the state stays loud but completely static -- nothing pulses in
  // the corner of the room for the rest of the demo.
  const wasFlagged = useRef(node.flagged);
  const [justFlagged, setJustFlagged] = useState(false);
  useEffect(() => {
    const before = wasFlagged.current;
    wasFlagged.current = node.flagged;
    if (!node.flagged || before) return;
    setJustFlagged(true);
    const id = window.setTimeout(() => setJustFlagged(false), 1000);
    return () => window.clearTimeout(id);
  }, [node.flagged]);

  // A short tint when a job lands, so "work is arriving here and not there"
  // is visible from across a room without staring at a counter.
  const lastCount = useRef(node.dispatched);
  const [received, setReceived] = useState(false);
  useEffect(() => {
    const before = lastCount.current;
    lastCount.current = node.dispatched;
    if (node.dispatched <= before) return;
    setReceived(true);
    const id = window.setTimeout(() => setReceived(false), 260);
    return () => window.clearTimeout(id);
  }, [node.dispatched]);

  const atRisk = verdict.status === "risk";
  const offline = verdict.status === "offline";

  return (
    <article
      className={`relative rounded-lg border p-6 ${justFlagged ? "animate-risk" : ""}`}
      style={{
        background: "var(--color-panel)",
        borderColor: atRisk ? "var(--color-risk)" : "var(--color-rule)",
        borderWidth: atRisk ? 2 : 1,
        opacity: live ? 1 : 0.55,
      }}
    >
      <header className="flex items-start justify-between gap-4">
        <h2 className="plate flex items-center gap-2.5 text-[length:var(--text-plate)] leading-none">
          {/* Identity is the dot; the name stays in ink so it never becomes
              unreadable at a light series hue. */}
          <span
            className="inline-block size-2.5 shrink-0 rounded-full"
            style={{ background: seriesColor(index), opacity: offline ? 0.4 : 1 }}
          />
          {node.name}
        </h2>

        <span
          className="plate shrink-0 rounded px-2.5 py-1 text-[length:var(--text-micro)] leading-none"
          style={{
            background: atRisk ? "var(--color-risk)" : "transparent",
            color: atRisk ? "var(--color-deck)" : verdict.tone,
            border: atRisk ? "none" : `1px solid ${verdict.tone}`,
          }}
        >
          {verdict.label}
        </span>
      </header>

      {/* The hero always measures the same thing -- headroom against the
          limit -- so it never means temperature on one card and margin on
          another. When there is no forecast to compare, the slot says so at a
          size that reads as "unknown" rather than as a broken bar. */}
      <p className="mt-5 flex items-baseline gap-2">
        <span
          className={`num font-semibold ${
            verdict.headroom === null
              ? "text-[length:var(--text-figure)] leading-none"
              : "text-[length:var(--text-hero)] leading-[0.85]"
          }`}
          style={{ color: verdict.tone }}
        >
          {signedReading(verdict.headroom)}
        </span>
        <span className="unit">{verdict.caption}</span>
      </p>

      <HeadroomMeter
        thresholdC={thresholdC}
        measuredC={node.cpu_temp}
        forecastC={node.predicted_max}
        verdict={verdict}
        scale={scale}
      />

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <dt className="eyebrow">now</dt>
          <dd className="num text-[length:var(--text-metric)] leading-none">
            {reading(node.cpu_temp)}
            <span className="unit ml-1">°C</span>
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <dt className="eyebrow">forecast 3 min</dt>
          <dd
            className="num text-[length:var(--text-metric)] leading-none"
            style={{ color: atRisk ? "var(--color-risk)" : undefined }}
          >
            {reading(node.predicted_max)}
            <span className="unit ml-1">°C</span>
          </dd>
        </div>
      </dl>

      <dl
        className="mt-4 grid grid-cols-3 gap-x-4 border-t pt-3"
        style={{ borderColor: "var(--color-rule)" }}
      >
        {[
          { label: "CPU load", value: reading(node.cpu_util, 0), unit: "%" },
          { label: "power", value: reading(node.power_w), unit: "W" },
          { label: "GPU", value: reading(node.gpu_temp), unit: "°C" },
        ].map((m) => (
          <div key={m.label}>
            <dt className="eyebrow">{m.label}</dt>
            <dd className="num mt-0.5" style={{ color: "var(--color-ink-2)" }}>
              {m.value}
              <span className="unit ml-1">{m.unit}</span>
            </dd>
          </div>
        ))}
      </dl>

      {/* Replaces the old flying dot: it says which node work is going to and
          that it stopped going here, which the dot never did. */}
      <p
        className="mt-3 -mx-2 rounded px-2 py-1.5 text-[length:var(--text-micro)] transition-colors duration-200"
        style={{
          background: received && !atRisk ? "var(--color-track)" : "transparent",
          color: atRisk ? "var(--color-risk)" : "var(--color-ink-2)",
        }}
      >
        {offline ? (
          <>
            No telemetry
            {lastSeenAt
              ? ` · last reading ${secondsAgo(lastSeenAt, Date.now())}`
              : " · nothing received yet"}
          </>
        ) : atRisk ? (
          <>Work held{divertTo ? ` · going to ${divertTo} instead` : " · no cooler node available"}</>
        ) : (
          <>
            Receiving work · <span className="num">{node.dispatched}</span> jobs
          </>
        )}
      </p>
    </article>
  );
}
