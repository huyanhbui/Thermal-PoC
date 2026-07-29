"""SQLite time-series store for node telemetry. One table, thread-safe via a lock."""
import sqlite3
import threading

COLUMNS = ["node", "ts", "cpu_temp", "gpu_temp", "cpu_util", "power_w"]

class TelemetryStore:
    def __init__(self, path=":memory:"):
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._lock = threading.Lock()
        with self._lock:
            self._conn.execute(
                "CREATE TABLE IF NOT EXISTS telemetry ("
                "node TEXT NOT NULL, ts REAL NOT NULL, cpu_temp REAL, "
                "gpu_temp REAL, cpu_util REAL, power_w REAL)")
            self._conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_node_ts ON telemetry(node, ts)")
            self._conn.commit()

    def insert(self, node, ts, cpu_temp, gpu_temp, cpu_util, power_w):
        with self._lock:
            self._conn.execute(
                "INSERT INTO telemetry VALUES (?, ?, ?, ?, ?, ?)",
                (node, ts, cpu_temp, gpu_temp, cpu_util, power_w))
            self._conn.commit()

    def recent(self, node, seconds, now):
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM telemetry WHERE node = ? AND ts >= ? AND ts <= ? "
                "ORDER BY ts ASC", (node, now - seconds, now)).fetchall()
        return [dict(r) for r in rows]

    def latest(self, node):
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM telemetry WHERE node = ? ORDER BY ts DESC LIMIT 1",
                (node,)).fetchone()
        return dict(row) if row else None

    def nodes(self):
        with self._lock:
            rows = self._conn.execute("SELECT DISTINCT node FROM telemetry").fetchall()
        return [r["node"] for r in rows]
