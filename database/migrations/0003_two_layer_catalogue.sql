-- Phase 1 Two-Layer Catalogue Architecture:
--   1. L2 HNSW indexes + metadata facet indexes on Layer B (`tracks`, `artists`, `song_features`, `song_tags`).
--   2. Layer A (`global_recordings`, `global_similar_recordings`, `enrichment_queue`) for global CC0 metadata + CF graph.

CREATE INDEX IF NOT EXISTS idx_song_features_emotion_l2_hnsw
  ON song_features USING hnsw (emotion_vector vector_l2_ops)
  WHERE emotion_vector IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_song_features_musical_l2_hnsw
  ON song_features USING hnsw (musical_vector vector_l2_ops)
  WHERE musical_vector IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tracks_release_year ON tracks (release_year);
CREATE INDEX IF NOT EXISTS idx_tracks_language ON tracks (language);
CREATE INDEX IF NOT EXISTS idx_artists_country ON artists (country);
CREATE INDEX IF NOT EXISTS idx_song_tags_lower_tag ON song_tags (LOWER(tag), category);

CREATE TABLE IF NOT EXISTS global_recordings (
  mbid uuid PRIMARY KEY,
  title text NOT NULL,
  normalized_title text NOT NULL,
  artist_mbid uuid,
  artist_name text NOT NULL,
  normalized_artist text NOT NULL,
  artist_country text,
  language text,
  release_year smallint,
  duration_ms integer,
  isrc text,
  tags text[] NOT NULL DEFAULT '{}',
  listenbrainz_listens integer NOT NULL DEFAULT 0,
  layer_b_track_id uuid REFERENCES tracks(id) ON DELETE SET NULL,
  data_license text NOT NULL DEFAULT 'cc0-musicbrainz-listenbrainz',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_global_rec_title_artist
  ON global_recordings (normalized_title, normalized_artist);
CREATE INDEX IF NOT EXISTS idx_global_rec_tags_gin
  ON global_recordings USING gin (tags);
CREATE INDEX IF NOT EXISTS idx_global_rec_country
  ON global_recordings (artist_country);
CREATE INDEX IF NOT EXISTS idx_global_rec_language
  ON global_recordings (language);
CREATE INDEX IF NOT EXISTS idx_global_rec_year
  ON global_recordings (release_year);
CREATE INDEX IF NOT EXISTS idx_global_rec_layer_b
  ON global_recordings (layer_b_track_id)
  WHERE layer_b_track_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS global_similar_recordings (
  source_mbid uuid NOT NULL REFERENCES global_recordings(mbid) ON DELETE CASCADE,
  target_mbid uuid NOT NULL REFERENCES global_recordings(mbid) ON DELETE CASCADE,
  similarity real NOT NULL CHECK (similarity >= 0 AND similarity <= 1),
  source text NOT NULL DEFAULT 'listenbrainz_cf',
  PRIMARY KEY (source_mbid, target_mbid, source)
);

CREATE INDEX IF NOT EXISTS idx_global_similar_source
  ON global_similar_recordings (source_mbid, similarity DESC);

CREATE TABLE IF NOT EXISTS enrichment_queue (
  mbid uuid PRIMARY KEY REFERENCES global_recordings(mbid) ON DELETE CASCADE,
  priority integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'pending',
  last_attempt_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_enrichment_queue_status
  ON enrichment_queue (status, priority DESC, created_at ASC);
