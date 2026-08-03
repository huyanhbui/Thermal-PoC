import { useEffect, useId, useRef, useState } from "react";

interface Props {
  thresholdC: number;
  live: boolean;
}

const MIN_C = 40;
const MAX_C = 100;

export function ThresholdControl({ thresholdC, live }: Props) {
  const fieldId = useId();
  const errorId = useId();
  const [draft, setDraft] = useState(String(thresholdC));
  const [edited, setEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const timer = useRef<number | null>(null);

  // Follow the server unless the field is being edited, so a live update
  // never overwrites something half-typed.
  useEffect(() => {
    if (!edited) setDraft(String(thresholdC));
  }, [thresholdC, edited]);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const value = Number(draft);
    setConfirmation(null);

    // The server is the authority on the range and answers 422; this check
    // just avoids a pointless round trip for an obviously bad value.
    if (!Number.isFinite(value)) {
      setError(`Enter a number between ${MIN_C} and ${MAX_C} °C.`);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threshold_c: value }),
      });

      if (response.status === 422) {
        setError(`Enter a number between ${MIN_C} and ${MAX_C} °C.`);
        return;
      }
      if (!response.ok) {
        setError(`The server refused the change (${response.status}). Threshold unchanged.`);
        return;
      }

      setError(null);
      setEdited(false);
      setConfirmation(`Threshold set to ${value} °C.`);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setConfirmation(null), 4000);
    } catch {
      setError("Can't reach the server. Threshold unchanged.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="rounded-lg border p-5"
      style={{ background: "var(--color-panel)", borderColor: "var(--color-rule)" }}
    >
      <h2 className="eyebrow">Divert work above</h2>

      {/* noValidate: min/max stay for the spinner and for assistive tech, but
          the browser's own constraint bubble would block submit and pre-empt
          the server's 422 with a native popup we don't control. The inline
          message below is the one the operator should see. */}
      <form onSubmit={save} noValidate className="mt-3 flex items-start gap-2">
        <div className="flex-1">
          <label htmlFor={fieldId} className="sr-only">
            Threshold in degrees Celsius
          </label>
          <div className="flex items-baseline gap-1.5">
            <input
              id={fieldId}
              type="number"
              inputMode="decimal"
              min={MIN_C}
              max={MAX_C}
              step={1}
              value={draft}
              disabled={!live}
              aria-invalid={error !== null}
              aria-describedby={error ? errorId : undefined}
              onChange={(e) => {
                setDraft(e.target.value);
                setEdited(true);
                setError(null);
              }}
              className="num w-24 rounded border px-2.5 py-1.5 text-[length:var(--text-metric)] leading-none disabled:opacity-50"
              style={{
                background: "var(--color-deck)",
                borderColor: error ? "var(--color-risk)" : "var(--color-rule)",
                color: "var(--color-ink)",
              }}
            />
            <span className="unit">°C</span>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || !live}
          className="plate rounded px-3 py-2 text-[length:var(--text-micro)] leading-none disabled:opacity-50"
          style={{ background: "var(--color-rule)", color: "var(--color-ink)" }}
        >
          {saving ? "Setting…" : "Set"}
        </button>
      </form>

      {error && (
        <p
          id={errorId}
          role="alert"
          className="mt-2 text-[length:var(--text-micro)]"
          style={{ color: "var(--color-risk)" }}
        >
          {error}
        </p>
      )}
      {confirmation && (
        <p role="status" className="mt-2 text-[length:var(--text-micro)]" style={{ color: "var(--color-ink-2)" }}>
          {confirmation}
        </p>
      )}

      <p className="mt-3 text-[length:var(--text-micro)]" style={{ color: "var(--color-ink-3)" }}>
        A node forecast to pass this within 3 minutes stops receiving new jobs
        until it cools.
      </p>
    </section>
  );
}
