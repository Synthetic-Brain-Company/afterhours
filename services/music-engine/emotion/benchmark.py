"""Offline DEAM benchmarking harness (NON-COMMERCIAL research use only).

Reads DEAM static_annotations_averaged_songs_*.csv (valence/arousal on 1..9 scale),
normalizes scores to 0..1, and computes MAE, RMSE, and Pearson correlation against
candidate predictions (or tests the evaluation harness cleanly).
"""

from __future__ import annotations

import argparse
import csv
import json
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
    std_true = float(np.std(y_true))
    std_pred = float(np.std(y_pred))
    pearson_r = (
        float(np.corrcoef(y_true, y_pred)[0, 1])
        if std_true > 1e-9 and std_pred > 1e-9
        else 0.0
    )
    return {
        "mae": round(float(np.mean(np.abs(diff))), 4),
        "rmse": round(float(np.sqrt(np.mean(diff**2))), 4),
        "pearson_r": round(pearson_r, 4),
    }


def evaluate_deam_predictions(
    annotations_csv: Path,
    predictions_json: Path,
) -> dict[str, dict[str, float] | int]:
    """Compare predicted {song_id: {valence, arousal}} JSON against human DEAM CSV."""
    truth_rows = load_deam_annotations(annotations_csv)
    preds = json.loads(predictions_json.read_text(encoding="utf-8"))
    val_true, val_pred, aro_true, aro_pred = [], [], [], []
    for row in truth_rows:
        key = str(int(row["song_id"]))
        if key not in preds:
            continue
        p = preds[key]
        if "valence" in p and "arousal" in p:
            val_true.append(row["valence"])
            val_pred.append(float(p["valence"]))
            aro_true.append(row["arousal"])
            aro_pred.append(float(p["arousal"]))

    if not val_true:
        raise ValueError("No overlapping song_id entries found between DEAM CSV and predictions.")

    return {
        "matched_songs": len(val_true),
        "valence": evaluate_predictions(val_true, val_pred),
        "arousal": evaluate_predictions(aro_true, aro_pred),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate valence/arousal predictions against DEAM annotations.")
    parser.add_argument("--annotations", type=Path, required=True, help="Path to DEAM static_annotations_averaged_songs_*.csv")
    parser.add_argument("--predictions", type=Path, required=True, help="Path to predictions JSON keyed by song_id")
    args = parser.parse_args()
    report = evaluate_deam_predictions(args.annotations, args.predictions)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
