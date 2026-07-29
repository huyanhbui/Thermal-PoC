from store import TelemetryStore
from train_model import build_dataset

def test_build_dataset_labels_are_future_max_temp():
    s = TelemetryStore(":memory:")
    # 20 min of samples every 10s: temp ramps 40→80 linearly (+2°C/min)
    for i in range(121):
        ts = i * 10.0
        s.insert("Node-A", ts, 40.0 + 2.0 * ts / 60.0, None, 50.0, 30.0)
    X, y = build_dataset(s, horizon_s=180.0, window_s=180.0)
    assert len(X) == len(y) > 0
    assert len(X[0]) == 6
    # on a rising ramp the label (future max) is current temp + 6°C (2°C/min * 3min)
    assert abs(y[0] - (X[0][0] + 6.0)) < 0.5

def test_build_dataset_empty_store():
    X, y = build_dataset(TelemetryStore(":memory:"))
    assert X == [] and y == []
