CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS artists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  normalized_name text NOT NULL,
  musicbrainz_artist_id uuid UNIQUE,
  spotify_artist_id text UNIQUE,
  country text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_artists_normalized_name ON artists (normalized_name);

CREATE TABLE IF NOT EXISTS albums (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  artist_id uuid NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  release_year smallint,
  artwork_url text,
  musicbrainz_release_id uuid UNIQUE,
  spotify_album_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_albums_artist_id ON albums (artist_id);

CREATE TABLE IF NOT EXISTS tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  normalized_title text NOT NULL,
  version_tag text NOT NULL DEFAULT 'original',
  artist_id uuid NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  album_id uuid REFERENCES albums(id) ON DELETE SET NULL,
  isrc text UNIQUE,
  musicbrainz_recording_id uuid UNIQUE,
  spotify_track_id text UNIQUE,
  spotify_url text,
  duration_ms integer,
  release_year smallint,
  language text,
  is_catalogue_active boolean NOT NULL DEFAULT true,
  data_license text NOT NULL DEFAULT 'metadata-only',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tracks_normalized_title ON tracks (normalized_title);
CREATE INDEX IF NOT EXISTS idx_tracks_artist_id ON tracks (artist_id);

CREATE TABLE IF NOT EXISTS model_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  version text NOT NULL,
  kind text NOT NULL,
  license_scope text NOT NULL DEFAULT 'commercial_ok',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, version)
);

CREATE TABLE IF NOT EXISTS song_features (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  model_version_id uuid NOT NULL REFERENCES model_versions(id) ON DELETE RESTRICT,
  source text NOT NULL,
  label_status text NOT NULL,
  confidence real NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  -- Musical scalars
  tempo_bpm real,
  energy real,
  acousticness real,
  instrumentalness real,
  danceability real,
  loudness_db real,
  rhythmic_regularity real,
  musical_complexity real,
  vocal_intimacy real,
  timbre_brightness real,
  instrumentation_json jsonb,
  -- MUSIC Model (Rentfrow, Goldberg & Levitin, 2011)
  music_mellow real,
  music_unpretentious real,
  music_sophisticated real,
  music_intense real,
  music_contemporary real,
  -- Circumplex (Russell, 1980) & GEMS-9 (Zentner et al., 2008)
  valence real,
  arousal real,
  gems_wonder real,
  gems_transcendence real,
  gems_tenderness real,
  gems_nostalgia real,
  gems_peacefulness real,
  gems_power real,
  gems_joyful_activation real,
  gems_tension real,
  gems_sadness real,
  -- pgvector embeddings
  emotion_vector vector(11),
  musical_vector vector(16),
  audio_embedding vector(512),
  lyrical_vector vector(384),
  computed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (track_id, model_version_id)
);
CREATE INDEX IF NOT EXISTS idx_song_features_track_id ON song_features (track_id);
CREATE INDEX IF NOT EXISTS idx_song_features_sadness ON song_features (gems_sadness);
CREATE INDEX IF NOT EXISTS idx_song_features_va ON song_features (valence, arousal);
CREATE INDEX IF NOT EXISTS idx_song_features_tempo ON song_features (tempo_bpm);
CREATE INDEX IF NOT EXISTS idx_song_features_emotion_hnsw
  ON song_features USING hnsw (emotion_vector vector_cosine_ops)
  WHERE emotion_vector IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_song_features_musical_hnsw
  ON song_features USING hnsw (musical_vector vector_cosine_ops)
  WHERE musical_vector IS NOT NULL;

CREATE TABLE IF NOT EXISTS song_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  tag text NOT NULL,
  category text NOT NULL,
  weight real NOT NULL CHECK (weight >= 0 AND weight <= 1),
  source text NOT NULL,
  license_scope text NOT NULL DEFAULT 'commercial_ok',
  UNIQUE (track_id, tag, category, source)
);
CREATE INDEX IF NOT EXISTS idx_song_tags_track_id ON song_tags (track_id);
CREATE INDEX IF NOT EXISTS idx_song_tags_tag ON song_tags (tag);

CREATE TABLE IF NOT EXISTS external_metadata_cache (
  cache_key text PRIMARY KEY,
  provider text NOT NULL,
  payload jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_external_cache_expires ON external_metadata_cache (expires_at);

-- Non-identifying operational telemetry only. Zero PII, zero raw prompts, zero IP addresses.
CREATE TABLE IF NOT EXISTS recommendation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ai_provider text,
  ai_model text,
  fallback_triggered boolean NOT NULL DEFAULT false,
  algorithm_version text NOT NULL,
  mood_regulation_mode text,
  reference_resolved boolean NOT NULL DEFAULT false,
  candidate_count integer NOT NULL DEFAULT 0,
  result_count integer NOT NULL DEFAULT 0,
  playlist_status text NOT NULL DEFAULT 'fallback_links',
  latency_ms integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
