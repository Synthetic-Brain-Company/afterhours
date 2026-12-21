"""Offline DEAM benchmarking harness (NON-COMMERCIAL research use only).

Reads DEAM static_annotations_averaged_songs_*.csv (valence/arousal on 1..9 scale),
normalizes scores to 0..1, and computes RMSE/MAE against candidate predictions.
"""

from __future__ import annotations

import csv
from pathlib import Path
from typing import Iterable

import numpy as np


def load_deam_annotations(csv_path: Path) -> list[dict[str, float]]:
    rows: list[dict[str, float]] = []
    with csv_path.open("r", encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            song_id = row.get("song_id", "").strip()
            valence_raw = row.get(" valence_mean") or row.get("valence_mean")
            arousal_raw = row.get(" arousal_mean") or row.get("arousal_mean")
            if not song_id or valence_raw is None or arousal_raw is None:
                continue
            rows.append(
                {
                    "song_id": float(song_id),
                    "valence": float(np.clip((float(valence_raw) - 1.0) / 8.0, 0.0, 1.0)),
                    "arousal": float(np.clip((float(arousal_raw) - 1.0) / 8.0, 0.0, 1.0)),
                }
            )
    return rows


def evaluate_predictions(
    truth: Iterable[float], pred: Iterable[float]
) -> dict[str, float]:
    y_true = np.asarray(list(truth), dtype=float)
    y_pred = np.asarray(list(pred), dtype=float)
    if y_true.size == 0 or y_true.size != y_pred.size:
        raise ValueError("Truth and prediction arrays must be non-empty and equal length.")
    diff = y_pred - y_true
    return {
        "mae": round(float(np.mean(np.abs(diff))), 4),
        "rmse": round(float(np.sqrt(np.mean(diff**2))), 4),
    }
