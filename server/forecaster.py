"""Predicts each node's max CPU temperature over the next 3 minutes.
Uses model.pkl (Random Forest, trained by train_model.py) when present,
otherwise a conservative linear-trend fallback so the loop works pre-calibration."""
import logging
import os

import joblib
import numpy as np

from features import build_features

log = logging.getLogger("forecaster")
HORIZON_MIN = 3.0
FALLBACK_CAP_C = 20.0

class Forecaster:
    def __init__(self, model_path="model.pkl"):
        self.model = None
        if os.path.exists(model_path):
            self.model = joblib.load(model_path)
            log.info("[FORECAST] Loaded trained model from %s", model_path)
        else:
            log.warning("[FORECAST] No model at %s - using linear-trend fallback. "
                        "Run calibration + train_model.py for real forecasts.", model_path)

    @property
    def model_loaded(self):
        return self.model is not None

    def predict_max_temp(self, samples):
        feats = build_features(samples)
        if feats is None:
            return None
        if self.model is not None:
            return float(self.model.predict(np.array([feats]))[0])
        current, slope = feats[0], feats[2]
        rise = min(max(slope, 0.0) * HORIZON_MIN, FALLBACK_CAP_C)
        return current + rise
