"""Builds a supervised dataset from recorded telemetry and trains the
Random Forest forecaster. Label = actual max CPU temp over the next 3 minutes.
Usage: python train_model.py  (after a calibration run)"""
import numpy as np

from features import build_features
from store import TelemetryStore

def build_dataset(store, horizon_s=180.0, window_s=180.0):
    X, y = [], []
    for node in store.nodes():
        rows = store.recent(node, seconds=10**12, now=10**12)  # all rows, ascending
        rows = [r for r in rows if r["cpu_temp"] is not None]
        for i, row in enumerate(rows):
            t = row["ts"]
            window = [r for r in rows if t - window_s <= r["ts"] <= t]
            future = [r["cpu_temp"] for r in rows if t < r["ts"] <= t + horizon_s]
            if not future or rows[-1]["ts"] < t + horizon_s:
                continue   # need the full horizon ahead
            feats = build_features(window)
            if feats is None:
                continue
            X.append(feats)
            y.append(max(future))
    return X, y

if __name__ == "__main__":
    from sklearn.ensemble import RandomForestRegressor
    from sklearn.model_selection import train_test_split
    from sklearn.metrics import mean_absolute_error
    import joblib

    store = TelemetryStore("telemetry.db")
    X, y = build_dataset(store)
    print(f"[TRAIN] dataset: {len(X)} samples from nodes {store.nodes()}")
    if len(X) < 100:
        raise SystemExit("[TRAIN] Not enough data (<100 rows). "
                         "Run 'python server.py --calibrate' first (~20 min).")
    X, y = np.array(X), np.array(y)
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, shuffle=False)
    model = RandomForestRegressor(n_estimators=200, random_state=42)
    model.fit(X_tr, y_tr)
    mae = mean_absolute_error(y_te, model.predict(X_te))
    print(f"[TRAIN] validation MAE: {mae:.2f}°C "
          f"(average error of the 3-minute max-temp prediction)")
    joblib.dump(model, "model.pkl")
    print("[TRAIN] saved model.pkl - restart server.py to use it")
