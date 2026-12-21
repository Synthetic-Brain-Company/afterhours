-- Recommendation Intelligence, Observability, Feedback, and Admin Governance
-- Non-destructive extension preserving existing recommendation_runs rows.

ALTER TABLE recommendation_runs
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS model_version TEXT,
  ADD COLUMN IF NOT EXISTS inference_backend TEXT,
  ADD COLUMN IF NOT EXISTS listening_mode TEXT,
  ADD COLUMN IF NOT EXISTS prompt_consented BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS prompt_preview TEXT,
  ADD COLUMN IF NOT EXISTS catalogue_version TEXT NOT NULL DEFAULT 'two-layer-v1',
  ADD COLUMN IF NOT EXISTS error_code TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS warning_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_rec_runs_created_at ON recommendation_runs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rec_runs_algo_version ON recommendation_runs (algorithm_version);
CREATE INDEX IF NOT EXISTS idx_rec_runs_ai_model ON recommendation_runs (ai_model);
CREATE INDEX IF NOT EXISTS idx_rec_runs_status ON recommendation_runs (status);
CREATE INDEX IF NOT EXISTS idx_rec_runs_backend ON recommendation_runs (inference_backend);
CREATE INDEX IF NOT EXISTS idx_rec_runs_listening_mode ON recommendation_runs (listening_mode);

CREATE TABLE IF NOT EXISTS recommendation_traces (
  run_id UUID PRIMARY KEY REFERENCES recommendation_runs(id) ON DELETE CASCADE,
  trace_schema_version TEXT NOT NULL DEFAULT '1.0',
  raw_prompt TEXT,
  prompt_expires_at TIMESTAMPTZ,
  trace_expires_at TIMESTAMPTZ NOT NULL,
  request_payload_json JSONB NOT NULL,
  browser_ai_json JSONB NOT NULL,
  engine_input_json JSONB NOT NULL,
  playlist_result_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rec_traces_created_at ON recommendation_traces (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rec_traces_trace_expires ON recommendation_traces (trace_expires_at);
CREATE INDEX IF NOT EXISTS idx_rec_traces_prompt_expires ON recommendation_traces (prompt_expires_at) WHERE raw_prompt IS NOT NULL;

CREATE TABLE IF NOT EXISTS recommendation_candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES recommendation_runs(id) ON DELETE CASCADE,
  track_id UUID,
  mbid UUID,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  data_source TEXT NOT NULL,
  enrichment_level TEXT NOT NULL,
  feature_confidence REAL NOT NULL DEFAULT 0.5,
  retrieval_channel TEXT NOT NULL,
  retrieval_rank INTEGER NOT NULL,
  initial_rank INTEGER,
  reranked_rank INTEGER,
  final_position INTEGER,
  selected BOOLEAN NOT NULL DEFAULT false,
  rejection_reason TEXT,
  emotional_similarity REAL,
  musical_similarity REAL,
  genre_similarity REAL,
  language_region_match REAL,
  era_match REAL,
  lyrical_similarity REAL,
  hard_constraint_passed BOOLEAN NOT NULL DEFAULT true,
  soft_penalty REAL NOT NULL DEFAULT 0,
  missing_feature_count INTEGER NOT NULL DEFAULT 0,
  discovery_contribution REAL NOT NULL DEFAULT 0,
  final_score REAL,
  scoring_breakdown_json JSONB,
  diversity_decision TEXT,
  sequencing_decision TEXT,
  selection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rec_candidates_run_id ON recommendation_candidates (run_id);
CREATE INDEX IF NOT EXISTS idx_rec_candidates_track_id ON recommendation_candidates (track_id);
CREATE INDEX IF NOT EXISTS idx_rec_candidates_selected ON recommendation_candidates (run_id, selected);

CREATE TABLE IF NOT EXISTS recommendation_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES recommendation_runs(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  track_id UUID,
  musicbrainz_recording_id UUID,
  isrc TEXT,
  spotify_track_id TEXT,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  album TEXT NOT NULL DEFAULT '',
  release_year SMALLINT,
  tempo_bpm REAL,
  score REAL NOT NULL,
  feature_confidence REAL NOT NULL DEFAULT 0.5,
  selection_reason TEXT NOT NULL,
  transition_note TEXT NOT NULL DEFAULT '',
  spotify_search_url TEXT NOT NULL,
  data_license TEXT NOT NULL DEFAULT 'unknown',
  label_status TEXT NOT NULL DEFAULT 'machine',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_rec_results_run_pos ON recommendation_results (run_id, position);
CREATE INDEX IF NOT EXISTS idx_rec_results_run_id ON recommendation_results (run_id);
CREATE INDEX IF NOT EXISTS idx_rec_results_track_id ON recommendation_results (track_id);

CREATE TABLE IF NOT EXISTS recommendation_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL UNIQUE REFERENCES recommendation_runs(id) ON DELETE CASCADE,
  thumbs TEXT CHECK (thumbs IN ('up', 'down')),
  rating SMALLINT CHECK (rating BETWEEN 1 AND 10),
  comment TEXT,
  comment_redacted BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_feedback_has_signal CHECK (thumbs IS NOT NULL OR rating IS NOT NULL OR comment IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_rec_feedback_run_id ON recommendation_feedback (run_id);
CREATE INDEX IF NOT EXISTS idx_rec_feedback_rating ON recommendation_feedback (rating);
CREATE INDEX IF NOT EXISTS idx_rec_feedback_thumbs ON recommendation_feedback (thumbs);
CREATE INDEX IF NOT EXISTS idx_rec_feedback_created_at ON recommendation_feedback (created_at DESC);

CREATE TABLE IF NOT EXISTS recommendation_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES recommendation_runs(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error')),
  code TEXT NOT NULL,
  message TEXT NOT NULL,
  details_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rec_events_run_id ON recommendation_events (run_id);
CREATE INDEX IF NOT EXISTS idx_rec_events_level_created ON recommendation_events (level, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_id TEXT,
  metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_created_at ON admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_action ON admin_audit_logs (action, created_at DESC);
