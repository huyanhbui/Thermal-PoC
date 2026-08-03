import type { NodeState } from "./types";

/** How close the forecast gets to the threshold before the card starts
 *  showing amber. This is a display lead-in, not a server behaviour: the
 *  balancer's own decision is binary at the threshold. It exists so a judge
 *  reads the crossing as a *sequence* -- nominal, closing, at risk -- rather
 *  than as a value that silently changed. */
export const CLOSING_C = 5.0;

export type Status = "nominal" | "closing" | "risk" | "warming" | "offline";

export interface Verdict {
  status: Status;
  /** threshold - predicted_max. Positive means room to spare. */
  headroom: number | null;
  /** The word on the plate. Status is never carried by colour alone. */
  label: string;
  /** What the hero figure is measuring, said in full. */
  caption: string;
  /** CSS custom property carrying this status's colour. */
  tone: string;
  loud: boolean;
}

export function verdictFor(node: NodeState, thresholdC: number): Verdict {
  if (node.stale) {
    return {
      status: "offline",
      headroom: null,
      label: "No signal",
      caption: "no sample in over 10 s",
      tone: "var(--color-ink-3)",
      loud: false,
    };
  }

  if (node.flagged) {
    const headroom = node.predicted_max === null ? null : thresholdC - node.predicted_max;
    return {
      status: "risk",
      headroom,
      label: "At risk",
      caption: headroom === null ? "forecast over threshold" : "°C over the threshold",
      tone: "var(--color-risk)",
      loud: true,
    };
  }

  if (node.predicted_max === null) {
    return {
      status: "warming",
      headroom: null,
      label: "Warming up",
      caption: "building history for the forecaster",
      tone: "var(--color-ink-3)",
      loud: false,
    };
  }

  const headroom = thresholdC - node.predicted_max;
  // The caption follows the sign of the number, not the status. The forecast
  // loop runs every 5s, so a node can sit at negative headroom for a tick
  // before the server flags it -- and "-0.1 °C to spare" is nonsense.
  const caption = headroom > 0 ? "°C to spare" : "°C over the threshold";

  return headroom <= CLOSING_C
    ? {
        status: "closing",
        headroom,
        label: "Closing",
        caption,
        tone: "var(--color-closing)",
        loud: false,
      }
    : {
        status: "nominal",
        headroom,
        label: "Nominal",
        caption,
        tone: "var(--color-ink-2)",
        loud: false,
      };
}

/** Fixed hue order, assigned by position and never cycled -- Node-A keeps its
 *  colour when Node-B drops off the screen (dataviz: "colour follows the
 *  entity, never its rank").
 *
 *  Validated as a set with validate_palette.js, --mode dark, adjacent
 *  pairlist, surface #182430: all four inside the lightness band, all above
 *  the chroma floor, all >= 3:1, worst adjacent CVD ΔE 17.2 and normal-vision
 *  ΔE 19.2. The PoC has two nodes; slots 3-4 exist so that a third agent
 *  joining can never be drawn in a colour another node already owns.
 *
 *  Past slot 4 there is deliberately no generated hue: a fifth would be
 *  indistinguishable under CVD. It falls back to muted ink, and the node name
 *  in the legend carries identity instead. */
const SERIES_HEX = ["#438AE1", "#00A17A", "#7D5BE6", "#687C02"] as const;
const OVERFLOW_HEX = "#A7BACE"; // --color-ink-2

export function seriesHex(index: number): string {
  return SERIES_HEX[index] ?? OVERFLOW_HEX;
}

export function seriesColor(index: number): string {
  return seriesHex(index);
}
