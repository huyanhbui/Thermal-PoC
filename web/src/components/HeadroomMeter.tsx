import type { Verdict } from "../status";

import type { NodeState } from "../types";

/** A bounded track, replacing the old full-card background wash. Position on
 *  the track is proportional to temperature, the limit sits at the same place
 *  on every card, and the fill length is the *forecast* -- the quantity that
 *  actually decides whether work goes here.
 *
 *  The scale is anchored to the threshold rather than to absolute degrees, so
 *  a node at 70 °C looks calm when the limit is 90. */
const BELOW_C = 25;
const ABOVE_C = 8;
const PAD_C = 2;

export interface MeterScale {
  lo: number;
  hi: number;
}

/** One scale shared by every card, so the two nodes stay directly comparable
 *  and the limit rule lines up across them. It widens when a reading falls
 *  outside the default span -- a node idling 28 °C under a high threshold
 *  must still land on the track rather than clamping to the end of it. */
export function meterScale(nodes: NodeState[], thresholdC: number): MeterScale {
  const readings = nodes
    .flatMap((n) => [n.cpu_temp, n.predicted_max])
    .filter((v): v is number => v !== null);
  return {
    lo: Math.min(thresholdC - BELOW_C, ...readings) - PAD_C,
    hi: Math.max(thresholdC + ABOVE_C, ...readings) + PAD_C,
  };
}

interface Props {
  thresholdC: number;
  measuredC: number | null;
  forecastC: number | null;
  verdict: Verdict;
  scale: MeterScale;
}

export function HeadroomMeter({ thresholdC, measuredC, forecastC, verdict, scale }: Props) {
  const { lo, hi } = scale;
  const place = (c: number) => Math.min(100, Math.max(0, ((c - lo) / (hi - lo)) * 100));

  const limitAt = place(thresholdC);
  const dim = verdict.status === "offline";

  return (
    // Every value drawn here is also printed as text directly below, so the
    // meter carries no information on its own and can be hidden from readers.
    <div aria-hidden="true" className="mt-5">
      <div
        className="relative h-3 rounded-full"
        style={{ background: "var(--color-track)", opacity: dim ? 0.4 : 1 }}
      >
        {forecastC !== null && (
          <div
            className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out"
            style={{ width: `${place(forecastC)}%`, background: verdict.tone, opacity: 0.85 }}
          />
        )}

        {/* Where the node is right now, inside the forecast fill. */}
        {measuredC !== null && (
          <div
            className="absolute top-1/2 h-5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-[left] duration-700 ease-out"
            style={{ left: `${place(measuredC)}%`, background: "var(--color-ink)" }}
          />
        )}

        {/* The limit. Fixed position, so it reads as the same line on both cards. */}
        <div
          className="absolute -top-1 -bottom-1 w-[2px] -translate-x-1/2"
          style={{ left: `${limitAt}%`, background: "var(--color-ink-2)" }}
        />
      </div>

      <div className="relative mt-1.5 h-4">
        <span
          className="eyebrow absolute -translate-x-1/2 whitespace-nowrap"
          style={{ left: `${limitAt}%` }}
        >
          limit
        </span>
      </div>
    </div>
  );
}
