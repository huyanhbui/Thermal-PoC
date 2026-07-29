from store import TelemetryStore

def test_insert_and_recent_orders_ascending_and_filters_window():
    s = TelemetryStore(":memory:")
    s.insert("Node-A", 100.0, 50.0, None, 10.0, 30.0)
    s.insert("Node-A", 104.0, 52.0, None, 20.0, 35.0)
    s.insert("Node-A", 10.0, 40.0, None, 5.0, 20.0)   # outside window
    s.insert("Node-B", 104.0, 60.0, 70.0, 90.0, 80.0)  # other node
    rows = s.recent("Node-A", seconds=60, now=105.0)
    assert [r["ts"] for r in rows] == [100.0, 104.0]
    assert rows[0]["cpu_temp"] == 50.0 and rows[0]["gpu_temp"] is None

def test_latest_and_nodes():
    s = TelemetryStore(":memory:")
    assert s.latest("Node-A") is None
    s.insert("Node-A", 1.0, 50.0, None, 10.0, 30.0)
    s.insert("Node-A", 2.0, 51.0, None, 11.0, 31.0)
    s.insert("Node-B", 2.0, 60.0, None, 12.0, 32.0)
    assert s.latest("Node-A")["cpu_temp"] == 51.0
    assert sorted(s.nodes()) == ["Node-A", "Node-B"]
