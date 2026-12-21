"""Unit tests for DEAM benchmark harness and AcousticBrainz/double-time cleanup rules."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

ENGINE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE_ROOT / "emotion"))
sys.path.insert(0, str(ENGINE_ROOT / "scripts"))

import benchmark  # noqa: E402
import fetch_acousticbrainz_catalogue as fab  # noqa: E402


class TestMusicEngine(unittest.TestCase):
    def test_load_and_evaluate_deam_annotations(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_path = Path(tmp) / "static.csv"
            preds_path = Path(tmp) / "preds.json"
            # DEAM uses 1..9 scale with optional leading space on headers
            csv_path.write_text(
                "song_id, valence_mean, valence_std, arousal_mean, arousal_std\n"
                "1, 1.0, 0.2, 1.0, 0.3\n"
                "2, 5.0, 0.4, 5.0, 0.4\n"
                "3, 9.0, 0.2, 9.0, 0.2\n",
                encoding="utf-8",
            )
            preds_path.write_text(
                json.dumps(
                    {
                        "1": {"valence": 0.05, "arousal": 0.1},
                        "2": {"valence": 0.5, "arousal": 0.5},
                        "3": {"valence": 0.95, "arousal": 0.9},
                    }
                ),
                encoding="utf-8",
            )
            report = benchmark.evaluate_deam_predictions(csv_path, preds_path)
            self.assertEqual(report["matched_songs"], 3)
            self.assertLess(report["valence"]["mae"], 0.06)
            self.assertGreater(report["valence"]["pearson_r"], 0.99)
            self.assertLess(report["arousal"]["rmse"], 0.1)

    def test_double_time_bpm_and_tag_cleanup(self) -> None:
        hl = {
            "mood_acoustic": {"all": {"acoustic": 0.98}},
            "mood_aggressive": {"all": {"aggressive": 0.02}},
            "mood_electronic": {"all": {"electronic": 0.68}},
            "mood_happy": {"all": {"happy": 0.3}},
            "mood_party": {"all": {"party": 0.05}},
            "mood_relaxed": {"all": {"relaxed": 0.9}},
            "mood_sad": {"all": {"sad": 0.55}},
            "voice_instrumental": {"all": {"instrumental": 0.95}},
            "danceability": {"all": {"danceable": 0.2}},
            "genre_rosamerica": {"value": "rhy", "probability": 0.58},
        }
        ll = {
            "lowlevel": {
                "average_loudness": {"mean": 0.3},
                "dynamic_complexity": {"mean": 4.0},
                "spectral_centroid": {"mean": 900.0},
                "spectral_complexity": {"mean": 2.5},
            },
            "rhythm": {
                "bpm": 184.6,
                "onset_rate": {"mean": 1.2},
                "bpm_histogram_first_peak_spread": {"mean": 0.2},
            },
        }
        rec = fab.map_acousticbrainz_record(
            {"mbid": "m1", "title": "Quiet Piano", "artist": "Pianist", "seed_genre": "piano"},
            {"highlevel": hl},
            ll,
        )
        self.assertIsNotNone(rec)
        assert rec is not None
        self.assertAlmostEqual(rec["features"]["tempo_bpm"], 92.3, places=1)
        tag_names = {(t["tag"], t["category"]) for t in rec["tags"]}
        self.assertNotIn(("r&b", "genre"), tag_names)
        self.assertNotIn(("electronic", "mood"), tag_names)


if __name__ == "__main__":
    unittest.main()
