import pytest
from settings import Settings

def test_defaults_when_no_file(tmp_path):
    s = Settings(str(tmp_path / "settings.json"))
    assert s.get() == {"threshold_c": 75.0}

def test_set_persists_and_reloads(tmp_path):
    p = str(tmp_path / "settings.json")
    Settings(p).set_threshold(80.0)
    assert Settings(p).get()["threshold_c"] == 80.0

def test_rejects_out_of_range():
    s = Settings(":memory-not-used:.json")
    with pytest.raises(ValueError):
        s.set_threshold(30.0)
    with pytest.raises(ValueError):
        s.set_threshold(101.0)
