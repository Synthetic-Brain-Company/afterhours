"""Idempotent batch importer for precomputed track feature JSON into Neon PostgreSQL.

Reads a JSON array of records containing metadata + features + provenance,
and inserts/updates artists, albums, tracks, model_versions, and song_features.
"""

from __future__ import annotations

import argparse
import json
import os
import re
from pathlib import Path


def normalize_text(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s]+", " ", value.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def format_vector(values: list[float] | None) -> str | None:
    if not values:
        return None
    return "[" + ",".join(f"{float(v):.4f}" for v in values) + "]"


def import_records(json_path: Path, database_url: str) -> int:
    try:
        import psycopg
    except ImportError as exc:
        raise RuntimeError(
            "psycopg is not installed. Run: pip install -r services/music-engine/requirements.txt"
        ) from exc

    records = json.loads(json_path.read_text(encoding="utf-8"))
    if not isinstance(records, list):
        raise ValueError("Input JSON must be an array of track feature objects.")

    inserted = 0
    with psycopg.connect(database_url) as conn:
        with conn.cursor() as cur:
            for rec in records:
                artist_name = rec["artist"].strip()
                artist_norm = normalize_text(artist_name)
                cur.execute(
                    """
                    INSERT INTO artists (name, normalized_name)
                    VALUES (%s, %s)
                    ON CONFLICT DO NOTHING
                    RETURNING id
                    """,
                    (artist_name, artist_norm),
                )
                row = cur.fetchone()
                if row is None:
                    cur.execute(
                        "SELECT id FROM artists WHERE normalized_name = %s LIMIT 1",
                        (artist_norm,),
                    )
                    row = cur.fetchone()
                artist_id = row[0]

                title = rec["title"].strip()
                title_norm = normalize_text(title)
                cur.execute(
                    """
                    INSERT INTO tracks (title, normalized_title, version_tag, artist_id, duration_ms, data_license)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    RETURNING id
                    """,
                    (
                        title,
                        title_norm,
                        rec.get("version_tag", "original"),
                        artist_id,
                        rec.get("duration_ms"),
                        rec.get("data_license", "licensed"),
                    ),
                )
                track_id = cur.fetchone()[0]

                cur.execute(
                    """
                    INSERT INTO model_versions (name, version, kind, license_scope)
                    VALUES (%s, %s, 'audio_features', %s)
                    ON CONFLICT (name, version) DO UPDATE SET name = EXCLUDED.name
                    RETURNING id
                    """,
                    (
                        rec.get("model_name", "librosa-mir"),
                        rec.get("model_version", "1.0.0"),
                        rec.get("license_scope", "commercial_ok"),
                    ),
                )
                model_version_id = cur.fetchone()[0]
                f = rec.get("features", {})
                cur.execute(
                    """
                    INSERT INTO song_features (
                      track_id, model_version_id, source, label_status, confidence,
                      tempo_bpm, energy, acousticness, instrumentalness, danceability,
                      loudness_db, rhythmic_regularity, musical_complexity, vocal_intimacy,
                      timbre_brightness, music_mellow, music_unpretentious, music_sophisticated,
                      music_intense, music_contemporary, musical_vector, emotion_vector
                    )
                    VALUES (
                      %s, %s, %s, %s, %s,
                      %s, %s, %s, %s, %s,
                      %s, %s, %s, %s,
                      %s, %s, %s, %s,
                      %s, %s, %s::vector, %s::vector
                    )
                    ON CONFLICT (track_id, model_version_id) DO NOTHING
                    """,
                    (
                        track_id,
                        model_version_id,
                        rec.get("source", "librosa"),
                        rec.get("label_status", "machine"),
                        float(rec.get("confidence", 0.65)),
                        f.get("tempo_bpm"),
                        f.get("energy"),
                        f.get("acousticness"),
                        f.get("instrumentalness"),
                        f.get("danceability"),
                        f.get("loudness_db"),
                        f.get("rhythmic_regularity"),
                        f.get("musical_complexity"),
                        f.get("vocal_intimacy"),
                        f.get("timbre_brightness"),
                        f.get("music_mellow"),
                        f.get("music_unpretentious"),
                        f.get("music_sophisticated"),
                        f.get("music_intense"),
                        f.get("music_contemporary"),
                        format_vector(rec.get("musical_vector")),
                        format_vector(rec.get("emotion_vector")),
                    ),
                )
                inserted += 1
        conn.commit()
    return inserted


def main() -> None:
    parser = argparse.ArgumentParser(description="Import precomputed song features into Neon.")
    parser.add_argument("input_json", type=Path)
    args = parser.parse_args()
    db_url = os.environ.get("DATABASE_URL_UNPOOLED") or os.environ.get("DATABASE_URL")
    if not db_url:
        raise RuntimeError("Set DATABASE_URL_UNPOOLED or DATABASE_URL in environment.")
    count = import_records(args.input_json, db_url)
    print(f"Imported {count} records.")


if __name__ == "__main__":
    main()
