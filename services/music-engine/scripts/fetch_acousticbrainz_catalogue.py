"""Fetch a real, CC0-licensed music catalogue from MusicBrainz + AcousticBrainz.

Zero copyrighted audio is downloaded or processed. All acoustic and mood
probabilities come from AcousticBrainz (CC0 Essentia dumps, pre-2022 archive)
and core metadata comes from MusicBrainz (CC0).

Usage:
  python services/music-engine/scripts/fetch_acousticbrainz_catalogue.py --target 550
"""

from __future__ import annotations

import argparse
import json
import math
import re
import time
import unicodedata
from pathlib import Path
from typing import Any

import httpx

USER_AGENT = "Afterhours/0.1.0 (https://github.com/Synthetic-Brain-Company/afterhours)"
MB_BASE = "https://musicbrainz.org/ws/2/recording/"
AB_BASE = "https://acousticbrainz.org/api/v1"

SEED_QUERIES: list[tuple[str, str]] = [
    ("tag:\"metal\"", "metal"),
    ("tag:\"heavy metal\"", "heavy metal"),
    ("tag:\"hard rock\"", "hard rock"),
    ("tag:\"punk\"", "punk"),
    ("tag:\"indie folk\"", "indie folk"),
    ("tag:\"ambient\"", "ambient"),
    ("tag:\"dream pop\"", "dream pop"),
    ("tag:\"singer-songwriter\"", "singer-songwriter"),
    ("tag:\"chamber pop\"", "chamber pop"),
    ("tag:\"acoustic\"", "acoustic"),
    ("tag:\"jazz\"", "jazz"),
    ("tag:\"bossa nova\"", "bossa nova"),
    ("tag:\"soul\"", "soul"),
    ("tag:\"post-rock\"", "post-rock"),
    ("tag:\"shoegaze\"", "shoegaze"),
    ("tag:\"downtempo\"", "downtempo"),
    ("tag:\"folk\"", "folk"),
    ("tag:\"classical\"", "classical"),
    ("tag:\"neo-classical\"", "modern classical"),
    ("tag:\"indie rock\"", "indie rock"),
    ("tag:\"electronic\"", "electronic"),
    ("tag:\"synthpop\"", "synthpop"),
    ("tag:\"hip hop\"", "hip hop"),
    ("tag:\"r&b\"", "r&b"),
    ("tag:\"blues\"", "blues"),
    ("tag:\"alt-country\"", "alt-country"),
    ("tag:\"trip hop\"", "trip hop"),
    ("tag:\"piano\"", "piano"),
    ("tag:\"chillout\"", "chillout"),
    ("tag:\"lo-fi\"", "lo-fi"),
]

EXCLUDED_TITLE_RE = re.compile(
    r"\b(live|remix|karaoke|commentary|interview|rehearsal|outtake|medley|snippet|skit|sped up|slowed|a cappella|acappella|radio edit|instrumental version)\b",
    re.IGNORECASE,
)


def normalize_text(value: str) -> str:
    nfd = unicodedata.normalize("NFD", value)
    ascii_str = "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")
    cleaned = re.sub(r"[^a-z0-9\s]+", " ", ascii_str.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, v))


def r4(v: float) -> float:
    return round(clamp(v, 0.0, 1.0), 4)


def prob(hl: dict[str, Any], key: str, label: str, default: float = 0.5) -> float:
    node = hl.get(key)
    if not isinstance(node, dict):
        return default
    all_map = node.get("all")
    if isinstance(all_map, dict) and label in all_map:
        return clamp(float(all_map[label]))
    return default


def safe_mean(node: Any, default: float = 0.5) -> float:
    if isinstance(node, dict):
        v = node.get("mean")
        if isinstance(v, (int, float)) and math.isfinite(v):
            return float(v)
    if isinstance(node, (int, float)) and math.isfinite(node):
        return float(node)
    return default


def map_acousticbrainz_record(
    meta: dict[str, Any],
    hl_root: dict[str, Any],
    ll_root: dict[str, Any],
) -> dict[str, Any] | None:
    hl = hl_root.get("highlevel") or {}
    ll = ll_root.get("lowlevel") or {}
    rhythm = ll_root.get("rhythm") or {}

    raw_bpm = rhythm.get("bpm")
    if not isinstance(raw_bpm, (int, float)) or not math.isfinite(raw_bpm) or raw_bpm <= 0:
        return None
    tempo_bpm = round(float(raw_bpm), 2)

    p_acoustic = prob(hl, "mood_acoustic", "acoustic", 0.5)
    p_aggressive = prob(hl, "mood_aggressive", "aggressive", 0.2)
    p_electronic = prob(hl, "mood_electronic", "electronic", 0.3)
    p_happy = prob(hl, "mood_happy", "happy", 0.5)
    p_party = prob(hl, "mood_party", "party", 0.3)
    p_relaxed = prob(hl, "mood_relaxed", "relaxed", 0.5)
    p_sad = prob(hl, "mood_sad", "sad", 0.4)
    p_instrumental = prob(hl, "voice_instrumental", "instrumental", 0.2)
    p_danceable = prob(hl, "danceability", "danceable", 0.4)

    avg_loud = safe_mean(ll.get("average_loudness"), 0.5)
    # AcousticBrainz average_loudness is normalized roughly [0..1] (0.14 quiet, 0.9 loud).
    # Map monotonically to an approximate LUFS/dB scale [-22..-4] for display parity.
    loudness_db = round(-22.0 + clamp(avg_loud, 0.0, 1.0) * 18.0, 2)

    dyn_complex = safe_mean(ll.get("dynamic_complexity"), 4.0)
    spec_centroid = safe_mean(ll.get("spectral_centroid"), 1500.0)
    spec_complex = safe_mean(ll.get("spectral_complexity"), 3.0)
    onset_rate = safe_mean(rhythm.get("onset_rate"), 3.0)
    beat_spread = safe_mean(rhythm.get("bpm_histogram_first_peak_spread"), 0.2)

    timbre_brightness = r4(spec_centroid / 4500.0)
    musical_complexity = r4(0.55 * clamp(spec_complex / 8.0) + 0.45 * clamp(dyn_complex / 10.0))
    rhythmic_regularity = r4(1.0 - clamp(beat_spread * 1.4))
    energy = r4(
        0.34 * p_party
        + 0.28 * p_aggressive
        + 0.20 * clamp(onset_rate / 7.5)
        + 0.18 * (1.0 - p_relaxed)
    )
    # Normalize Essentia double-time octave errors on slow rubato/acoustic/ambient tracks
    # without halving legitimately fast metal, punk, or energetic electronic tempos.
    if tempo_bpm >= 152.0 and energy < 0.38 and p_aggressive < 0.20 and p_party < 0.22:
        tempo_bpm = round(tempo_bpm / 2.0, 2)
    vocal_intimacy = r4((1.0 - p_instrumental) * (0.58 * p_acoustic + 0.42 * p_relaxed))

    # Russell (1980) valence/arousal projection from CC0 AcousticBrainz classifiers.
    valence = r4(0.50 + 0.40 * (p_happy - p_sad) + 0.10 * (p_relaxed - p_aggressive))
    arousal = r4(
        0.34 * p_party
        + 0.28 * p_aggressive
        + 0.20 * energy
        + 0.18 * (1.0 - p_relaxed)
    )

    # MUSIC-5 (Rentfrow et al., 2011) machine projection.
    music_mellow = r4(0.45 * p_relaxed + 0.35 * p_acoustic + 0.20 * (1.0 - p_aggressive))
    music_unpretentious = r4(0.50 * p_acoustic + 0.30 * (1.0 - musical_complexity) + 0.20 * (1.0 - p_electronic))
    music_sophisticated = r4(0.50 * musical_complexity + 0.30 * p_instrumental + 0.20 * p_acoustic)
    music_intense = r4(0.55 * p_aggressive + 0.25 * energy + 0.20 * (1.0 - p_relaxed))
    music_contemporary = r4(0.50 * p_electronic + 0.30 * p_party + 0.20 * p_danceable)

    # GEMS-9 (Zentner et al., 2008) machine projection from AcousticBrainz mood probs.
    # Clearly labeled source='acousticbrainz', label_status='machine', confidence=0.62.
    gems_wonder = r4(0.42 * p_relaxed + 0.28 * p_acoustic + 0.18 * (1.0 - p_aggressive) + 0.12 * musical_complexity)
    gems_transcendence = r4(0.38 * p_instrumental + 0.32 * p_relaxed + 0.18 * p_acoustic + 0.12 * (1.0 - p_party))
    gems_tenderness = r4(0.44 * p_acoustic + 0.34 * p_relaxed + 0.22 * (1.0 - p_aggressive))
    gems_nostalgia = r4(0.38 * p_acoustic + 0.30 * p_sad + 0.22 * p_relaxed + 0.10 * (1.0 - p_party))
    gems_peacefulness = r4(0.52 * p_relaxed + 0.26 * p_acoustic + 0.22 * (1.0 - energy))
    gems_power = r4(0.48 * p_aggressive + 0.32 * energy + 0.20 * p_party)
    gems_joyful_activation = r4(0.46 * p_happy + 0.30 * p_party + 0.24 * p_danceable)
    gems_tension = r4(0.48 * p_aggressive + 0.28 * (1.0 - p_relaxed) + 0.24 * (1.0 - valence))
    gems_sadness = r4(0.68 * p_sad + 0.18 * (1.0 - p_happy) + 0.14 * (1.0 - energy))

    release_year = meta.get("release_year")
    year_norm = clamp((int(release_year) - 1950) / 80.0) if release_year else 0.5
    norm_tempo = clamp((tempo_bpm - 40.0) / 160.0)
    norm_loud = clamp((loudness_db + 30.0) / 30.0)

    musical_vector = [
        round(x, 4)
        for x in [
            norm_tempo,
            energy,
            p_acoustic,
            p_instrumental,
            p_danceable,
            norm_loud,
            rhythmic_regularity,
            musical_complexity,
            vocal_intimacy,
            timbre_brightness,
            music_mellow,
            music_unpretentious,
            music_sophisticated,
            music_intense,
            music_contemporary,
            year_norm,
        ]
    ]
    emotion_vector = [
        round(x, 4)
        for x in [
            valence,
            arousal,
            gems_wonder,
            gems_transcendence,
            gems_tenderness,
            gems_nostalgia,
            gems_peacefulness,
            gems_power,
            gems_joyful_activation,
            gems_tension,
            gems_sadness,
        ]
    ]

    tags: list[dict[str, Any]] = []
    if meta.get("seed_genre"):
        tags.append({"tag": meta["seed_genre"], "category": "genre", "weight": 0.85})

    ros = hl.get("genre_rosamerica", {})
    if isinstance(ros, dict) and ros.get("value"):
        ros_map = {
            "cla": "classical",
            "dan": "dance",
            "hip": "hip hop",
            "jaz": "jazz",
            "pop": "pop",
            "rhy": "r&b",
            "roc": "rock",
            "spe": "spoken word",
        }
        val = str(ros["value"])
        mapped = ros_map.get(val)
        p_val = clamp(float(ros.get("probability", 0.5)))
        acoustic_or_rock_seed = meta.get("seed_genre") in {
            "classical",
            "modern classical",
            "folk",
            "indie folk",
            "ambient",
            "post-rock",
            "alt-country",
            "metal",
            "heavy metal",
            "punk",
            "acoustic",
            "singer-songwriter",
        }
        contradictory = acoustic_or_rock_seed and mapped in {"r&b", "hip hop", "dance"}
        threshold = 0.85 if contradictory else 0.72
        if mapped and p_val >= threshold and mapped != meta.get("seed_genre"):
            tags.append({"tag": mapped, "category": "genre", "weight": round(p_val, 3)})

    mood_pairs = [
        ("acoustic", p_acoustic, 0.65),
        ("relaxed", p_relaxed, 0.65),
        ("happy", p_happy, 0.68),
        ("sad", p_sad, 0.65),
        ("energetic", p_party, 0.65),
        ("electronic", p_electronic if p_acoustic < 0.45 else 0.0, 0.72),
        ("instrumental", p_instrumental, 0.68),
    ]
    for m_name, m_prob, m_thresh in sorted(mood_pairs, key=lambda x: x[1], reverse=True):
        if m_prob >= m_thresh:
            tags.append({"tag": m_name, "category": "mood", "weight": round(m_prob, 3)})
        if len(tags) >= 5:
            break

    return {
        "mbid": meta["mbid"],
        "title": meta["title"],
        "artist": meta["artist"],
        "artist_mbid": meta.get("artist_mbid"),
        "album": meta.get("album"),
        "release_year": release_year,
        "duration_ms": meta.get("duration_ms"),
        "isrc": meta.get("isrc"),
        "version_tag": "original",
        "data_license": "cc0-metadata-acousticbrainz",
        "source": "acousticbrainz",
        "label_status": "machine",
        "confidence": 0.62,
        "model_name": "acousticbrainz-ab-v1",
        "model_version": "1.0.0",
        "license_scope": "commercial_ok",
        "features": {
            "tempo_bpm": tempo_bpm,
            "energy": energy,
            "acousticness": r4(p_acoustic),
            "instrumentalness": r4(p_instrumental),
            "danceability": r4(p_danceable),
            "loudness_db": loudness_db,
            "rhythmic_regularity": rhythmic_regularity,
            "musical_complexity": musical_complexity,
            "vocal_intimacy": vocal_intimacy,
            "timbre_brightness": timbre_brightness,
            "music_mellow": music_mellow,
            "music_unpretentious": music_unpretentious,
            "music_sophisticated": music_sophisticated,
            "music_intense": music_intense,
            "music_contemporary": music_contemporary,
            "valence": valence,
            "arousal": arousal,
            "gems_wonder": gems_wonder,
            "gems_transcendence": gems_transcendence,
            "gems_tenderness": gems_tenderness,
            "gems_nostalgia": gems_nostalgia,
            "gems_peacefulness": gems_peacefulness,
            "gems_power": gems_power,
            "gems_joyful_activation": gems_joyful_activation,
            "gems_tension": gems_tension,
            "gems_sadness": gems_sadness,
        },
        "musical_vector": musical_vector,
        "emotion_vector": emotion_vector,
        "tags": tags,
    }


def fetch_candidates(
    client: httpx.Client,
    existing_keys: set[tuple[str, str]],
    existing_mbids: set[str],
    max_candidates: int = 2400,
    only_genres: set[str] | None = None,
) -> list[dict[str, Any]]:
    seen_keys = set(existing_keys)
    seen_mbids = set(existing_mbids)
    candidates: list[dict[str, Any]] = []

    queries = [
        (q, g)
        for q, g in SEED_QUERIES
        if not only_genres or g.lower() in only_genres
    ]

    for query, seed_genre in queries:
        if len(candidates) >= max_candidates:
            break
        recordings = []
        backoff = [1.4, 2.8, 5.2, 8.5]
        for wait_s in backoff:
            time.sleep(wait_s)
            try:
                r = client.get(
                    MB_BASE,
                    params={"query": query, "fmt": "json", "limit": 100},
                    timeout=18.0,
                )
                if r.status_code == 200:
                    recordings = r.json().get("recordings") or []
                    break
                if r.status_code not in (429, 503):
                    print(f"[MB] {seed_genre}: HTTP {r.status_code}")
                    break
            except Exception as exc:
                print(f"[MB] {seed_genre}: error {exc}")
        if not recordings:
            print(f"[MB] {seed_genre}: skipped after retry")
            continue

        added = 0
        for rec in recordings:
            mbid = rec.get("id")
            title = (rec.get("title") or "").strip()
            if not mbid or not title or mbid in seen_mbids:
                continue
            if EXCLUDED_TITLE_RE.search(title):
                continue
            disamb = rec.get("disambiguation") or ""
            if disamb and EXCLUDED_TITLE_RE.search(disamb):
                continue
            credits = rec.get("artist-credit") or []
            if not credits:
                continue
            first_credit = credits[0] if isinstance(credits[0], dict) else {}
            artist_name = (
                first_credit.get("name")
                or (first_credit.get("artist") or {}).get("name")
                or ""
            ).strip()
            if not artist_name:
                continue
            artist_mbid = (first_credit.get("artist") or {}).get("id")
            key = (normalize_text(artist_name), normalize_text(title))
            if not key[0] or not key[1] or key in seen_keys:
                continue
            length = rec.get("length")
            if isinstance(length, int) and (length < 60_000 or length > 720_000):
                continue

            releases = rec.get("releases") or []
            album = releases[0].get("title") if releases and isinstance(releases[0], dict) else None
            release_year = None
            if releases and isinstance(releases[0], dict):
                date_str = releases[0].get("date") or ""
                m = re.match(r"^(\d{4})", date_str)
                if m:
                    release_year = int(m.group(1))
            isrcs = rec.get("isrcs") or []

            seen_keys.add(key)
            seen_mbids.add(mbid)
            candidates.append(
                {
                    "mbid": mbid,
                    "title": title,
                    "artist": artist_name,
                    "artist_mbid": artist_mbid,
                    "album": album,
                    "release_year": release_year,
                    "duration_ms": length if isinstance(length, int) else None,
                    "isrc": isrcs[0] if isrcs else None,
                    "seed_genre": seed_genre,
                }
            )
            added += 1
        print(f"[MB] {seed_genre}: +{added} candidates (total={len(candidates)})")

    return candidates


def enrich_with_acousticbrainz(
    client: httpx.Client,
    candidates: list[dict[str, Any]],
    target: int,
    batch_size: int = 12,
    on_batch: Any = None,
) -> list[dict[str, Any]]:
    meta_by_id = {c["mbid"]: c for c in candidates}
    mbids = [c["mbid"] for c in candidates]
    results: list[dict[str, Any]] = []

    for start in range(0, len(mbids), batch_size):
        if len(results) >= target:
            break
        batch = mbids[start : start + batch_size]
        ids_param = ";".join(batch)
        try:
            hl_res = client.get(f"{AB_BASE}/high-level", params={"recording_ids": ids_param}, timeout=8.0)
            if hl_res.status_code != 200:
                time.sleep(0.4)
                continue
            hl_data = hl_res.json()
            present = [m for m in batch if isinstance(hl_data.get(m), dict) and "0" in hl_data[m]]
            if not present:
                time.sleep(0.2)
                continue

            time.sleep(0.2)
            ll_res = client.get(f"{AB_BASE}/low-level", params={"recording_ids": ";".join(present)}, timeout=8.0)
            if ll_res.status_code != 200:
                time.sleep(0.4)
                continue
            ll_data = ll_res.json()
        except Exception as exc:
            print(f"[AB] batch {start}: error {exc}", flush=True)
            time.sleep(0.5)
            continue

        batch_added = 0
        for mbid in present:
            ll_entry = ll_data.get(mbid)
            if not isinstance(ll_entry, dict) or "0" not in ll_entry:
                continue
            mapped = map_acousticbrainz_record(meta_by_id[mbid], hl_data[mbid]["0"], ll_entry["0"])
            if mapped:
                results.append(mapped)
                batch_added += 1
            if len(results) >= target:
                break

        print(f"[AB] batch {start:4d}-{start+len(batch):4d}: +{batch_added} matched (total={len(results)}/{target})", flush=True)
        if batch_added > 0 and callable(on_batch):
            on_batch(results)
        time.sleep(0.2)

    return results


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--target", type=int, default=400)
    parser.add_argument("--append", action="store_true")
    parser.add_argument("--genres", nargs="*", default=None, help="Optional subset of seed genres to fetch")
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("services/music-engine/data/catalogue_acousticbrainz.json"),
    )
    args = parser.parse_args()

    existing: list[dict[str, Any]] = []
    existing_keys: set[tuple[str, str]] = set()
    existing_mbids: set[str] = set()
    if args.append and args.out.exists():
        existing = json.loads(args.out.read_text(encoding="utf-8"))
        for r in existing:
            existing_mbids.add(r["mbid"])
            existing_keys.add((normalize_text(r["artist"]), normalize_text(r["title"])))
        print(f"Loaded {len(existing)} existing tracks for incremental expansion.")

    only_genres = {g.lower().strip() for g in args.genres} if args.genres else None
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json", "Connection": "close"}
    timeout_cfg = httpx.Timeout(8.0, connect=5.0)
    limits_cfg = httpx.Limits(max_keepalive_connections=0)
    args.out.parent.mkdir(parents=True, exist_ok=True)

    def flush_partial(partial: list[dict[str, Any]]) -> None:
        args.out.write_text(
            json.dumps(existing + partial, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )

    with httpx.Client(headers=headers, timeout=timeout_cfg, limits=limits_cfg, follow_redirects=True) as client:
        candidates = fetch_candidates(
            client,
            existing_keys,
            existing_mbids,
            max_candidates=2400,
            only_genres=only_genres,
        )
        records = enrich_with_acousticbrainz(client, candidates, target=args.target, on_batch=flush_partial)

    combined = existing + records
    args.out.write_text(json.dumps(combined, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {len(combined)} total CC0 AcousticBrainz tracks (+{len(records)} new) -> {args.out}")


if __name__ == "__main__":
    main()
