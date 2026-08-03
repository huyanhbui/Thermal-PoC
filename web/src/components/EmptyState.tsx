export function EmptyState() {
  return (
    <section
      className="rounded-lg border border-dashed p-8"
      style={{ borderColor: "var(--color-rule)", background: "var(--color-panel)" }}
    >
      <h2 className="plate text-[length:var(--text-lede)]">No agents reporting</h2>
      <p className="mt-3 max-w-prose" style={{ color: "var(--color-ink-2)" }}>
        Start <span className="num">NodeAgent.exe</span> on a machine and accept the
        Administrator prompt — it needs that to read hardware sensors. It reports
        every 2 seconds and appears here on its own.
      </p>
      <p className="mt-2 max-w-prose text-[length:var(--text-micro)]" style={{ color: "var(--color-ink-3)" }}>
        A node needs roughly 30 seconds of history before the forecaster can
        predict anything for it.
      </p>
    </section>
  );
}
