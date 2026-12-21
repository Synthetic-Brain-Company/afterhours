"""Offline audio feature extraction using librosa (ISC license, commercial-safe).

IMPORTANT: Process only licensed, public-domain, or user-owned audio files.
Never download or extract copyrighted audio from Spotify or streaming services.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np


def _clamp01(value: float) -> float:
    return float(max(0.0, min(1.0, value)))


def extract_librosa_features(audio_path: Path, sr: int = 22050) -> dict[str, Any]:
    """Extract normalized acoustic descriptors and a 16-d musical_vector."""
    try:
        import librosa
    except ImportError as exc:
        raise RuntimeError(
            "librosa is not installed. Run: pip install -r services/music-engine/requirements.txt"
        ) from exc

    y, sample_rate = librosa.load(str(audio_path), sr=sr, mono=True)
    if y.size == 0:
        raise ValueError(f"Empty audio file: {audio_path}")

    tempo_arr, beat_frames = librosa.beat.beat_track(y=y, sr=sample_rate)
    tempo_bpm = float(np.atleast_1d(tempo_arr)[0])

    rms = librosa.feature.rms(y=y)[0]
    rms_mean = float(np.mean(rms))
    loudness_db = float(20.0 * np.log10(max(rms_mean, 1e-6)))
    energy = _clamp01(rms_mean * 3.2)

    centroid = librosa.feature.spectral_centroid(y=y, sr=sample_rate)[0]
    timbre_brightness = _clamp01(float(np.mean(centroid)) / (sample_rate * 0.25))

    flatness = librosa.feature.spectral_flatness(y=y)[0]
    acousticness = _clamp01(1.0 - float(np.mean(flatness)) * 6.0)

    onset_env = librosa.onset.onset_strength(y=y, sr=sample_rate)
    rhythmic_regularity = _clamp01(
        1.0 - float(np.std(onset_env)) / (float(np.mean(onset_env)) + 1e-5) * 0.35
    )

    chroma = librosa.feature.chroma_stft(y=y, sr=sample_rate)
    musical_complexity = _clamp01(float(np.mean(np.std(chroma, axis=1))) * 2.5)

    # Rough harmonic vs percussive energy ratio (proxy for instrumental/mellow texture).
    y_harm, y_perc = librosa.effects.hpss(y)
    harm_e = float(np.mean(y_harm**2))
    perc_e = float(np.mean(y_perc**2))
    harmonic_ratio = harm_e / (harm_e + perc_e + 1e-8)

    danceability = _clamp01(0.5 * rhythmic_regularity + 0.5 * (1.0 - abs(tempo_bpm - 118.0) / 118.0))
    instrumentalness = 0.5  # Unknown without a dedicated vocal detector model.
    vocal_intimacy = 0.5
    music_mellow = _clamp01(0.5 * acousticness + 0.5 * (1.0 - energy))
    music_unpretentious = _clamp01(1.0 - musical_complexity)
    music_sophisticated = musical_complexity
    music_intense = energy
    music_contemporary = _clamp01(1.0 - harmonic_ratio)

    norm_tempo = _clamp01((tempo_bpm - 40.0) / 160.0)
    norm_loudness = _clamp01((loudness_db + 30.0) / 30.0)

    musical_vector = [
        round(v, 4)
        for v in [
            norm_tempo,
            energy,
            acousticness,
            instrumentalness,
            danceability,
            norm_loudness,
            rhythmic_regularity,
            musical_complexity,
            vocal_intimacy,
            timbre_brightness,
            music_mellow,
            music_unpretentious,
            music_sophisticated,
            music_intense,
            music_contemporary,
            0.5,  # Release year placeholder normalized externally from metadata
        ]
    ]

    return {
        "model_name": "librosa-mir",
        "model_version": "1.0.0",
        "source": "librosa",
        "label_status": "machine",
        "license_scope": "commercial_ok",
        "confidence": 0.65,
        "duration_ms": int(len(y) / sample_rate * 1000),
        "features": {
            "tempo_bpm": round(tempo_bpm, 2),
            "energy": round(energy, 4),
            "acousticness": round(acousticness, 4),
            "instrumentalness": instrumentalness,
            "danceability": round(danceability, 4),
            "loudness_db": round(loudness_db, 2),
            "rhythmic_regularity": round(rhythmic_regularity, 4),
            "musical_complexity": round(musical_complexity, 4),
            "vocal_intimacy": vocal_intimacy,
            "timbre_brightness": round(timbre_brightness, 4),
            "music_mellow": round(music_mellow, 4),
            "music_unpretentious": round(music_unpretentious, 4),
            "music_sophisticated": round(music_sophisticated, 4),
            "music_intense": round(music_intense, 4),
            "music_contemporary": round(music_contemporary, 4),
            "beat_count": int(len(beat_frames)),
        },
        "musical_vector": musical_vector,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract commercial-safe audio descriptors.")
    parser.add_argument("audio_file", type=Path, help="Path to a licensed local audio file")
    parser.add_argument("--out", type=Path, default=None, help="Optional JSON output path")
    args = parser.parse_args()

    result = extract_librosa_features(args.audio_file)
    rendered = json.dumps(result, indent=2)
    if args.out:
        args.out.write_text(rendered, encoding="utf-8")
    else:
        print(rendered)


if __name__ == "__main__":
    main()
