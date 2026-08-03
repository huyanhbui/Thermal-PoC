/** Number formatting.
 *
 *  The old dashboard printed kWh to 3dp, USD to 4dp ($0.0612) and VND to 0dp.
 *  Inconsistent, and false precision reads as theatre rather than evidence.
 *  One rule replaces it: **two significant figures, in a unit chosen so the
 *  number lands in a readable range.** A demo that has run for four minutes
 *  really has saved 1.2 Wh, and saying so plainly is more credible than
 *  saying 0.0012 kWh. */

export interface Scaled {
  value: string;
  /** Rendered after the value, in the label colour. */
  unit: string;
}

/** Two significant figures, thousands-grouped above 9999. */
export function sig(value: number, figures = 2): string {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return "0";
  const magnitude = Math.floor(Math.log10(Math.abs(value)));
  const decimals = Math.min(Math.max(0, figures - 1 - magnitude), 20);
  const fixed = value.toFixed(decimals);
  if (Math.abs(value) < 10000) return fixed;
  const [whole = "", frac] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return frac ? `${grouped}.${frac}` : grouped;
}

/** Nothing saved yet is a real, common state (the demo has just started).
 *  It gets the unit the reader expects to see the number settle into, not
 *  the bottom of the ladder -- "0 mWh" reads like a rounding artefact. */
const zero = (unit: string): Scaled => ({ value: "0", unit });

export function duration(hours: number): Scaled {
  const seconds = hours * 3600;
  if (seconds === 0) return zero("min");
  if (seconds < 90) return { value: sig(seconds), unit: "s" };
  if (seconds < 5400) return { value: sig(seconds / 60), unit: "min" };
  return { value: sig(hours), unit: "h" };
}

export function energy(kwh: number): Scaled {
  const wh = kwh * 1000;
  if (wh === 0) return zero("Wh");
  if (wh < 1) return { value: sig(wh * 1000), unit: "mWh" };
  if (wh < 1000) return { value: sig(wh), unit: "Wh" };
  return { value: sig(kwh), unit: "kWh" };
}

export function mass(kg: number): Scaled {
  const grams = kg * 1000;
  if (grams === 0) return zero("g");
  if (grams < 1) return { value: sig(grams * 1000), unit: "mg" };
  if (grams < 1000) return { value: sig(grams), unit: "g" };
  return { value: sig(kg), unit: "kg" };
}

/** Below the smallest unit anyone transacts in, two significant figures is
 *  just theatre with extra steps -- "0.0020 ¢" is the same defect as the old
 *  "$0.0612", one decimal place further out. Say it's negligible instead. */
const FLOOR = 0.01;

export function usd(dollars: number): Scaled {
  const cents = dollars * 100;
  if (cents === 0) return zero("¢");
  if (Math.abs(cents) < FLOOR) return { value: "<0.01", unit: "¢" };
  return Math.abs(cents) < 100
    ? { value: sig(cents), unit: "¢" }
    : { value: sig(dollars), unit: "USD" };
}

export function vnd(dong: number): Scaled {
  if (dong === 0) return zero("₫");
  if (Math.abs(dong) < FLOOR) return { value: "<0.01", unit: "₫" };
  return { value: sig(dong), unit: "₫" };
}

/** Temperatures and other live readouts: one decimal, em dash when absent.
 *  Never NaN, never null, never a zero standing in for "unknown". */
export function reading(value: number | null | undefined, decimals = 1): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? "—"
    : value.toFixed(decimals);
}

/** Signed, for headroom: +8.4 reads differently from 8.4. */
export function signedReading(value: number | null, decimals = 1): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return (value > 0 ? "+" : "") + value.toFixed(decimals);
}

export function secondsAgo(fromMs: number, nowMs: number): string {
  const s = Math.max(0, Math.round((nowMs - fromMs) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${s % 60}s ago` : `${Math.floor(m / 60)}h ${m % 60}m ago`;
}
