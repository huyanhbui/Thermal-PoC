"""Savings & ESG accounting. 'Hot runtime avoided' = total time nodes spent
flagged (load diverted) that they would otherwise have spent above threshold.
Formulas are deliberately simple and driven by esg_config.json constants."""
import json
import os

DEFAULTS = {"node_power_kw": 0.065, "cooling_overhead_factor": 0.5,
            "price_usd_per_kwh": 0.10, "price_vnd_per_kwh": 2500,
            "co2_kg_per_kwh": 0.72}

def kwh_saved(hot_hours, node_power_kw, cooling_overhead_factor):
    return hot_hours * node_power_kw * cooling_overhead_factor

def money_saved(kwh, price_per_kwh):
    return kwh * price_per_kwh

def co2_avoided_kg(kwh, grid_emission_factor):
    return kwh * grid_emission_factor

def load_esg_config(path):
    cfg = dict(DEFAULTS)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            cfg.update(json.load(f))
    return cfg

class EsgTracker:
    def __init__(self, config):
        self.config = config
        self._flagged_since = {}   # node -> ts when flag started
        self._accumulated_s = 0.0  # closed flag intervals

    def node_flagged(self, node, now):
        self._flagged_since.setdefault(node, now)

    def node_cleared(self, node, now):
        start = self._flagged_since.pop(node, None)
        if start is not None:
            self._accumulated_s += now - start

    def report(self, now):
        open_s = sum(now - start for start in self._flagged_since.values())
        hot_hours = (self._accumulated_s + open_s) / 3600.0
        kwh = kwh_saved(hot_hours, self.config["node_power_kw"],
                        self.config["cooling_overhead_factor"])
        return {"hot_hours_avoided": hot_hours, "kwh_saved": kwh,
                "usd_saved": money_saved(kwh, self.config["price_usd_per_kwh"]),
                "vnd_saved": money_saved(kwh, self.config["price_vnd_per_kwh"]),
                "co2_kg": co2_avoided_kg(kwh, self.config["co2_kg_per_kwh"])}
