// Mirrors build_state_payload() in server/server.py. Every field on a node
// except `name`, `flagged`, `dispatched` and `stale` is nullable: gpu_temp is
// null on machines with no readable GPU sensor, and predicted_max is null
// until the node has enough history for the forecaster (5 samples over 30s).

export interface EsgReport {
  hot_hours_avoided: number;
  kwh_saved: number;
  usd_saved: number;
  vnd_saved: number;
  co2_kg: number;
}

export interface NodeState {
  name: string;
  cpu_temp: number | null;
  gpu_temp: number | null;
  cpu_util: number | null;
  power_w: number | null;
  predicted_max: number | null;
  flagged: boolean;
  dispatched: number;
  stale: boolean;
}

export interface ServerState {
  threshold_c: number;
  model_loaded: boolean;
  queue_len: number;
  esg: EsgReport;
  nodes: NodeState[];
}

/** One stored telemetry row, as returned by GET /api/history. */
export interface HistorySample {
  ts: number;
  cpu_temp: number | null;
  gpu_temp: number | null;
  cpu_util: number | null;
  power_w: number | null;
}

export interface HistoryResponse {
  window_s: number;
  nodes: Record<string, HistorySample[]>;
}
