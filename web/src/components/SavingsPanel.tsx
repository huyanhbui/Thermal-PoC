import { duration, energy, mass, usd, vnd, type Scaled } from "../format";
import type { EsgReport } from "../types";

interface Props {
  esg: EsgReport;
  live: boolean;
}

export function SavingsPanel({ esg, live }: Props) {
  const rows: { label: string; scaled: Scaled }[] = [
    { label: "Hot runtime avoided", scaled: duration(esg.hot_hours_avoided) },
    { label: "Cooling energy", scaled: energy(esg.kwh_saved) },
    { label: "CO₂ not emitted", scaled: mass(esg.co2_kg) },
    { label: "Cost, USD", scaled: usd(esg.usd_saved) },
    { label: "Cost, VND", scaled: vnd(esg.vnd_saved) },
  ];

  return (
    <section
      className="rounded-lg border p-5"
      style={{
        background: "var(--color-panel)",
        borderColor: "var(--color-rule)",
        opacity: live ? 1 : 0.55,
      }}
    >
      <h2 className="eyebrow">Saved by diverting work</h2>

      <dl className="mt-3 space-y-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3">
            <dt className="text-[length:var(--text-micro)]" style={{ color: "var(--color-ink-2)" }}>
              {row.label}
            </dt>
            <dd className="num shrink-0 text-[length:var(--text-lede)] leading-none">
              {row.scaled.value}
              <span className="unit ml-1">{row.scaled.unit}</span>
            </dd>
          </div>
        ))}
      </dl>

      {/* Says where the numbers come from instead of asserting them. The
          constants are in esg_config.json, so they are not repeated here --
          quoting a value the operator may have edited would be a lie. */}
      <p className="mt-3 text-[length:var(--text-micro)]" style={{ color: "var(--color-ink-3)" }}>
        Measured since the server started: time with work diverted, costed at
        the rates in <span className="num">esg_config.json</span>.
      </p>

      <a
        href="/api/esg.csv"
        className="plate mt-3 inline-block rounded border px-3 py-2 text-[length:var(--text-micro)] leading-none"
        style={{ borderColor: "var(--color-rule)", color: "var(--color-ink-2)" }}
      >
        Download CSV
      </a>
    </section>
  );
}
