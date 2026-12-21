"""Two-layer CC0 catalogue enrichment & global discovery via ListenBrainz + AcousticBrainz.

1. Uses ListenBrainz CC0 APIs (no MusicBrainz 1 req/s Solr throttling):
   - GET /1/lb-radio/tags to discover diverse MBIDs across subgenres, cultures, eras.
   - GET /1/metadata/recording/?recording_mbids=...&inc=artist+tag+release (40 MBIDs/call)
     to fetch title, artist, area (country), release_year, duration_ms, and curated tags.
2. Enriches pre-2022 recordings against AcousticBrainz CC0 high-level/low-level dumps
   with double-time BPM normalization and GEMS-9 / MUSIC-5 / Russell (1980) projections.
3. Writes structured JSON for Layer A (`global_recordings`) and Layer B (`tracks`,
   `song_features`, `song_tags`, `artists.country`, `tracks.language`).

Zero copyrighted audio downloaded or processed. Commercial-safe CC0 metadata only.
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import re
import sys
import time
import unicodedata
from pathlib import Path
from typing import Any

import httpx

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
import fetch_acousticbrainz_catalogue as fab  # noqa: E402

LB_RADIO_TAGS_URL = "https://api.listenbrainz.org/1/lb-radio/tags"
LB_META_REC_URL = "https://api.listenbrainz.org/1/metadata/recording/"
AB_BASE = "https://acousticbrainz.org/api/v1"
USER_AGENT = "Afterhours/0.1.0 (https://github.com/Synthetic-Brain-Company/afterhours)"

TARGET_DISCOVERY_TAGS: list[tuple[str, str | None, str | None]] = [
    ("shoegaze", None, None),
    ("metal", None, None),
    ("heavy metal", None, None),
    ("techno", None, None),
    ("acid house", None, None),
    ("house", None, None),
    ("synthpop", None, None),
    ("city pop", "JP", "ja"),
    ("j-pop", "JP", "ja"),
    ("qawwali", "PK", "ur"),
    ("sufi", "IN", "hi"),
    ("yé-yé", "FR", "fr"),
    ("chanson", "FR", "fr"),
    ("lo-fi", None, None),
    ("neo-soul", None, None),
    ("delta blues", "US", "en"),
    ("phonk", "US", "en"),
    ("southern hip hop", "US", "en"),
    ("bossa nova", "BR", "pt"),
    ("mpb", "BR", "pt"),
    ("afrobeat", "NG", "en"),
    ("k-pop", "KR", "ko"),
    ("skate punk", None, None),
    ("chamber pop", None, None),
    ("post-rock", None, None),
    ("trip hop", None, None),
    ("ambient", None, None),
    ("indie folk", None, None),
    ("modern classical", None, None),
    ("reggae", "JM", "en"),
    ("blues", None, None),
    ("jazz", None, None),
]

AREA_TO_ISO2: dict[str, str] = {
    "united states": "US",
    "united kingdom": "GB",
    "england": "GB",
    "scotland": "GB",
    "wales": "GB",
    "canada": "CA",
    "japan": "JP",
    "france": "FR",
    "germany": "DE",
    "brazil": "BR",
    "india": "IN",
    "pakistan": "PK",
    "south korea": "KR",
    "sweden": "SE",
    "australia": "AU",
    "iceland": "IS",
    "spain": "ES",
    "mexico": "MX",
    "italy": "IT",
    "nigeria": "NG",
    "jamaica": "JM",
    "ireland": "IE",
    "netherlands": "NL",
    "norway": "NO",
    "finland": "FI",
    "poland": "PL",
    "argentina": "AR",
    "belgium": "BE",
    "switzerland": "CH",
    "austria": "AT",
    "denmark": "DK",
    "new zealand": "NZ",
    "portugal": "PT",
    "russia": "RU",
    "turkey": "TR",
}

COUNTRY_DEFAULT_LANG: dict[str, str] = {
    "JP": "ja",
    "FR": "fr",
    "BR": "pt",
    "PT": "pt",
    "ES": "es",
    "MX": "es",
    "AR": "es",
    "DE": "de",
    "AT": "de",
    "KR": "ko",
    "IT": "it",
    "TR": "tr",
}

JUNK_TAG_RE = re.compile(
    r"\b(boycott|spotify|seen live|favorites|under 2000|female vocalists|male vocalists|awesome|love)\b",
    re.IGNORECASE,
)


def normalize_text(value: str) -> str:
    nfd = unicodedata.normalize("NFD", value)
    ascii_str = "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")
    cleaned = re.sub(r"[^a-z0-9\s]+", " ", ascii_str.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def area_to_country(area: str | None, fallback_country: str | None = None) -> str | None:
    if area:
        code = AREA_TO_ISO2.get(area.strip().lower())
        if code:
            return code
    return fallback_country


def infer_language(
    tags: list[str],
    country: str | None,
    instrumental_hint: bool,
    fallback_lang: str | None = None,
) -> str | None:
    if fallback_lang:
        return fallback_lang
    tag_set = {t.lower() for t in tags}
    if "yé-yé" in tag_set or "ye-ye" in tag_set or "chanson" in tag_set or "french pop" in tag_set:
        return "fr"
    if "city pop" in tag_set or "j-pop" in tag_set:
        return "ja"
    if "qawwali" in tag_set:
        return "ur"
    if "sufi" in tag_set and country == "IN":
        return "hi"
    if "bossa nova" in tag_set or "mpb" in tag_set:
        return "pt"
    if "k-pop" in tag_set:
        return "ko"
    if instrumental_hint and ("classical" in tag_set or "modern classical" in tag_set or "ambient" in tag_set):
        return "zxx"
    if country and country in COUNTRY_DEFAULT_LANG:
        return COUNTRY_DEFAULT_LANG[country]
    if country in {"US", "GB", "CA", "AU", "IE", "NZ", "JM"}:
        return "en"
    return None


def extract_clean_tags(tag_block: dict[str, Any], seed_tag: str | None = None) -> list[str]:
    scores: dict[str, float] = {}
    if seed_tag:
        scores[seed_tag.lower()] = 10.0

    for bucket, mult in (("recording", 1.6), ("release_group", 1.2), ("artist", 0.9)):
        for item in tag_block.get(bucket) or []:
            if not isinstance(item, dict):
                continue
            name = (item.get("tag") or "").strip().lower()
            if not name or len(name) > 32 or JUNK_TAG_RE.search(name):
                continue
            # Prefer MusicBrainz canonical genres (have genre_mbid) or multi-vote tags.
            count = float(item.get("count") or 1)
            has_genre_id = bool(item.get("genre_mbid"))
            if not has_genre_id and count < 2:
                continue
            scores[name] = scores.get(name, 0.0) + count * mult * (1.3 if has_genre_id else 0.7)

    ordered = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)
    return [k for k, _ in ordered[:8]]


def fetch_lb_radio_mbids(
    client: httpx.Client,
    tag: str,
    count: int = 80,
) -> list[str]:
    for pop_begin, pop_end in ((25, 100), (0, 100)):
        try:
            r = client.get(
                LB_RADIO_TAGS_URL,
                params={"tag": tag, "pop_begin": pop_begin, "pop_end": pop_end, "count": count},
                timeout=12.0,
            )
            if r.status_code == 200:
                rows = r.json()
                if isinstance(rows, list) and rows:
                    return [str(x["recording_mbid"]) for x in rows if isinstance(x, dict) and x.get("recording_mbid")]
        except Exception as exc:
            print(f"[LB-RADIO] {tag}: {exc}", flush=True)
        time.sleep(0.15)
    return []


def fetch_lb_metadata_batch(client: httpx.Client, mbids: list[str]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    chunks = [mbids[i : i + 18] for i in range(0, len(mbids), 18)]

    def fetch_one(idx_chunk: tuple[int, list[str]]) -> dict[str, Any]:
        idx, chunk = idx_chunk
        for attempt in range(2):
            try:
                r = client.get(
                    LB_META_REC_URL,
                    params={"recording_mbids": ",".join(chunk), "inc": "artist tag release"},
                    timeout=18.0,
                )
                if r.status_code == 200 and isinstance(r.json(), dict):
                    return r.json()
            except Exception as exc:
                if attempt == 1:
                    print(f"[LB-META] chunk {idx}: {exc}", flush=True)
                time.sleep(0.5)
        return {}

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(fetch_one, (i, ch)) for i, ch in enumerate(chunks)]
        for idx, fut in enumerate(as_completed(futures), 1):
            out.update(fut.result())
            if idx % 15 == 0 or idx == len(chunks):
                print(f"[LB-META] {idx}/{len(chunks)} chunks done (records={len(out)})", flush=True)
    return out


def fetch_ab_batch(client: httpx.Client, mbids: list[str]) -> tuple[dict[str, Any], dict[str, Any]]:
    hl_all: dict[str, Any] = {}
    ll_all: dict[str, Any] = {}
    chunks = [mbids[i : i + 15] for i in range(0, len(mbids), 15)]

    def fetch_one(idx_chunk: tuple[int, list[str]]) -> tuple[dict[str, Any], dict[str, Any]]:
        idx, chunk = idx_chunk
        hl_part: dict[str, Any] = {}
        ll_part: dict[str, Any] = {}
        try:
            hl_res = client.get(f"{AB_BASE}/high-level", params={"recording_ids": ";".join(chunk)}, timeout=8.0)
            if hl_res.status_code != 200:
                return hl_part, ll_part
            hl_json = hl_res.json()
            present = [m for m in chunk if isinstance(hl_json.get(m), dict) and "0" in hl_json[m]]
            if not present:
                return hl_part, ll_part
            ll_res = client.get(f"{AB_BASE}/low-level", params={"recording_ids": ";".join(present)}, timeout=8.0)
            if ll_res.status_code != 200:
                return hl_part, ll_part
            ll_json = ll_res.json()
            for m in present:
                if isinstance(ll_json.get(m), dict) and "0" in ll_json[m]:
                    hl_part[m] = hl_json[m]["0"]
                    ll_part[m] = ll_json[m]["0"]
        except Exception as exc:
            print(f"[AB] chunk {idx}: {exc}", flush=True)
        return hl_part, ll_part

    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(fetch_one, (i, ch)) for i, ch in enumerate(chunks)]
        for idx, fut in enumerate(as_completed(futures), 1):
            hp, lp = fut.result()
            hl_all.update(hp)
            ll_all.update(lp)
            if idx % 20 == 0 or idx == len(chunks):
                print(f"[AB] {idx}/{len(chunks)} chunks done (matched={len(hl_all)})", flush=True)
    return hl_all, ll_all


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest diverse CC0 metadata + AB features via ListenBrainz.")
    parser.add_argument("--per-tag", type=int, default=75, help="Max MBIDs to request per discovery tag")
    parser.add_argument(
        "--catalogue-json",
        type=Path,
        default=Path("services/music-engine/data/catalogue_acousticbrainz.json"),
    )
    parser.add_argument(
        "--layer-a-out",
        type=Path,
        default=Path("services/music-engine/data/layer_a_global.json"),
    )
    args = parser.parse_args()

    existing_ab: list[dict[str, Any]] = []
    if args.catalogue_json.exists():
        existing_ab = json.loads(args.catalogue_json.read_text(encoding="utf-8"))
    ab_by_mbid = {r["mbid"]: r for r in existing_ab}
    existing_keys = {(normalize_text(r["artist"]), normalize_text(r["title"])) for r in existing_ab}

    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    timeout_cfg = httpx.Timeout(18.0, connect=8.0)
    limits_cfg = httpx.Limits(max_keepalive_connections=6, max_connections=6)

    discovered: dict[str, tuple[str, str | None, str | None]] = {}
    layer_a_records: list[dict[str, Any]] = []
    new_ab_records: list[dict[str, Any]] = []

    with httpx.Client(headers=headers, timeout=timeout_cfg, limits=limits_cfg, follow_redirects=True) as client:
        # 1. Discover diverse MBIDs across missing/underrepresented genres, regions & eras
        for tag, hint_country, hint_lang in TARGET_DISCOVERY_TAGS:
            mbids = fetch_lb_radio_mbids(client, tag, count=args.per_tag)
            added = 0
            for m in mbids:
                if m not in discovered:
                    discovered[m] = (tag, hint_country, hint_lang)
                    added += 1
            print(f"[DISCOVER] {tag:18s}: +{added} unique MBIDs (pool={len(discovered)})", flush=True)

        # Include all existing AB MBIDs so we backfill their country, language, year, and tags too
        all_mbids = list(dict.fromkeys(list(ab_by_mbid.keys()) + list(discovered.keys())))
        print(f"Fetching batched ListenBrainz metadata for {len(all_mbids)} recordings...", flush=True)
        meta_map = fetch_lb_metadata_batch(client, all_mbids)
        print(f"Received metadata for {len(meta_map)} recordings.", flush=True)

        new_candidate_metas: dict[str, dict[str, Any]] = {}

        for mbid in all_mbids:
            entry = meta_map.get(mbid)
            if not isinstance(entry, dict):
                continue
            rec_info = entry.get("recording") or {}
            art_info = entry.get("artist") or {}
            rel_info = entry.get("release") or {}
            tag_info = entry.get("tag") or {}

            title = (rec_info.get("name") or "").strip()
            artist_name = (art_info.get("name") or "").strip()
            if not title or not artist_name:
                continue
            if fab.EXCLUDED_TITLE_RE.search(title):
                continue

            artists_arr = art_info.get("artists") or []
            first_art = artists_arr[0] if artists_arr and isinstance(artists_arr[0], dict) else {}
            artist_mbid = first_art.get("artist_mbid")
            area_name = first_art.get("area")

            disc_tuple = discovered.get(mbid)
            seed_tag = disc_tuple[0] if disc_tuple else None
            hint_country = disc_tuple[1] if disc_tuple else None
            hint_lang = disc_tuple[2] if disc_tuple else None

            country = area_to_country(area_name, hint_country)
            clean_tags = extract_clean_tags(tag_info, seed_tag=seed_tag)
            rel_year = rel_info.get("year")
            if not isinstance(rel_year, int) or rel_year < 1900 or rel_year > 2026:
                rel_year = None
            duration_ms = rec_info.get("length")
            if not isinstance(duration_ms, int) or duration_ms < 45_000 or duration_ms > 900_000:
                duration_ms = None
            isrcs = rec_info.get("isrcs") or []
            isrc = isrcs[0] if isinstance(isrcs, list) and isrcs else None

            ab_existing = ab_by_mbid.get(mbid)
            instrumental_hint = bool(ab_existing and (ab_existing.get("features") or {}).get("instrumentalness", 0) >= 0.72)
            lang = infer_language(clean_tags, country, instrumental_hint, fallback_lang=hint_lang)

            layer_a_records.append(
                {
                    "mbid": mbid,
                    "title": title,
                    "normalized_title": normalize_text(title),
                    "artist_mbid": artist_mbid,
                    "artist_name": artist_name,
                    "normalized_artist": normalize_text(artist_name),
                    "artist_country": country,
                    "language": lang,
                    "release_year": rel_year,
                    "duration_ms": duration_ms,
                    "isrc": isrc,
                    "tags": clean_tags,
                }
            )

            # Enrich existing AB record with country, language, year, and verified community tags
            if ab_existing is not None:
                if country:
                    ab_existing["artist_country"] = country
                if lang:
                    ab_existing["language"] = lang
                if rel_year and not ab_existing.get("release_year"):
                    ab_existing["release_year"] = rel_year
                if clean_tags:
                    existing_tag_set = {(t["tag"], t["category"]) for t in ab_existing.get("tags") or []}
                    for tg in clean_tags[:4]:
                        if (tg, "genre") not in existing_tag_set:
                            ab_existing.setdefault("tags", []).append({"tag": tg, "category": "genre", "weight": 0.78})
            else:
                key = (normalize_text(artist_name), normalize_text(title))
                if key[0] and key[1] and key not in existing_keys:
                    existing_keys.add(key)
                    new_candidate_metas[mbid] = {
                        "mbid": mbid,
                        "title": title,
                        "artist": artist_name,
                        "artist_mbid": artist_mbid,
                        "artist_country": country,
                        "language": lang,
                        "album": rel_info.get("name"),
                        "release_year": rel_year,
                        "duration_ms": duration_ms,
                        "isrc": isrc,
                        "seed_genre": seed_tag,
                        "extra_tags": clean_tags,
                    }

        # 2. Enrich newly discovered MBIDs against AcousticBrainz CC0 API
        new_mbids = list(new_candidate_metas.keys())
        print(f"Checking {len(new_mbids)} new MBIDs in AcousticBrainz...", flush=True)
        hl_map, ll_map = fetch_ab_batch(client, new_mbids)
        for mbid, hl_zero in hl_map.items():
            ll_zero = ll_map.get(mbid)
            if not ll_zero:
                continue
            meta = new_candidate_metas[mbid]
            mapped = fab.map_acousticbrainz_record(meta, hl_zero, ll_zero)
            if not mapped:
                continue
            if meta.get("artist_country"):
                mapped["artist_country"] = meta["artist_country"]
            if meta.get("language"):
                mapped["language"] = meta["language"]
            existing_tag_set = {(t["tag"], t["category"]) for t in mapped.get("tags") or []}
            for tg in meta.get("extra_tags") or []:
                if (tg, "genre") not in existing_tag_set and len(mapped["tags"]) < 7:
                    mapped["tags"].append({"tag": tg, "category": "genre", "weight": 0.8})
                    existing_tag_set.add((tg, "genre"))
            new_ab_records.append(mapped)

    combined_ab = existing_ab + new_ab_records
    args.catalogue_json.parent.mkdir(parents=True, exist_ok=True)
    args.catalogue_json.write_text(json.dumps(combined_ab, indent=2, ensure_ascii=False), encoding="utf-8")
    args.layer_a_out.write_text(json.dumps(layer_a_records, indent=2, ensure_ascii=False), encoding="utf-8")
    print(
        f"Done: layer_a={len(layer_a_records)} recordings -> {args.layer_a_out}; "
        f"layer_b={len(combined_ab)} (+{len(new_ab_records)} new w/ AB features) -> {args.catalogue_json}",
        flush=True,
    )


if __name__ == "__main__":
    main()
