"""User-editable runtime settings (alert threshold), persisted to settings.json."""
import json
import os

class Settings:
    def __init__(self, path="settings.json"):
        self.path = path
        self._data = {"threshold_c": 75.0}
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                self._data.update(json.load(f))

    def get(self):
        return dict(self._data)

    def set_threshold(self, value):
        value = float(value)
        if not 40.0 <= value <= 100.0:
            raise ValueError(f"threshold_c must be 40-100, got {value}")
        self._data["threshold_c"] = value
        with open(self.path, "w", encoding="utf-8") as f:
            json.dump(self._data, f)
