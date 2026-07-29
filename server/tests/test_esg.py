from esg import kwh_saved, money_saved, co2_avoided_kg, EsgTracker, load_esg_config

CFG = {"node_power_kw": 0.1, "cooling_overhead_factor": 0.5,
       "price_usd_per_kwh": 0.10, "price_vnd_per_kwh": 2500,
       "co2_kg_per_kwh": 0.72}

def test_formulas():
    assert kwh_saved(2.0, 0.1, 0.5) == 0.1          # 2h * 0.1kW * 0.5
    assert money_saved(10.0, 0.10) == 1.0
    assert abs(co2_avoided_kg(10.0, 0.72) - 7.2) < 1e-9

def test_tracker_accumulates_flagged_time():
    t = EsgTracker(CFG)
    t.node_flagged("Node-A", now=0.0)
    t.node_cleared("Node-A", now=3600.0)             # 1 hour flagged
    r = t.report(now=3600.0)
    assert abs(r["hot_hours_avoided"] - 1.0) < 1e-9
    assert abs(r["kwh_saved"] - 0.05) < 1e-9         # 1h * 0.1kW * 0.5
    assert abs(r["usd_saved"] - 0.005) < 1e-9
    assert abs(r["co2_kg"] - 0.036) < 1e-9

def test_tracker_counts_open_flag_up_to_now_and_ignores_double_flag():
    t = EsgTracker(CFG)
    t.node_flagged("Node-A", now=0.0)
    t.node_flagged("Node-A", now=100.0)              # duplicate, ignored
    r = t.report(now=1800.0)                          # still flagged
    assert abs(r["hot_hours_avoided"] - 0.5) < 1e-9

def test_load_config_reads_defaults(tmp_path):
    p = tmp_path / "esg_config.json"
    p.write_text('{"node_power_kw": 0.2}')
    cfg = load_esg_config(str(p))
    assert cfg["node_power_kw"] == 0.2
    assert cfg["co2_kg_per_kwh"] == 0.72              # default filled in
