"""Turns a window of raw telemetry samples into the model's feature vector."""
import numpy as np

FEATURE_NAMES = ["cpu_temp", "mean_temp", "slope_c_per_min",
                 "cpu_util", "mean_util", "power_w"]

MIN_SAMPLES = 5
MIN_SPAN_S = 30.0

def build_features(samples):
    usable = [s for s in samples if s.get("cpu_temp") is not None]
    if len(usable) < MIN_SAMPLES:
        return None
    ts = np.array([s["ts"] for s in usable], dtype=float)
    if ts[-1] - ts[0] < MIN_SPAN_S:
        return None
    temps = np.array([s["cpu_temp"] for s in usable], dtype=float)
    utils = np.array([s["cpu_util"] if s["cpu_util"] is not None else 0.0
                      for s in usable], dtype=float)
    powers = np.array([s["power_w"] if s["power_w"] is not None else 0.0
                       for s in usable], dtype=float)
    minutes = (ts - ts[0]) / 60.0
    slope = float(np.polyfit(minutes, temps, 1)[0])  # °C per minute
    return [float(temps[-1]), float(temps.mean()), slope,
            float(utils[-1]), float(utils.mean()), float(powers[-1])]
