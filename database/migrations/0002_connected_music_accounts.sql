-- Separate application-owned table for connected external music accounts.
-- Never modifies Neon Managed Better Auth's `neon_auth` schema.

CREATE TABLE IF NOT EXISTS connected_music_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('spotify', 'apple_music', 'youtube')),
  provider_user_id TEXT NOT NULL,
  provider_display_name TEXT,
  provider_email TEXT,
  access_token_encrypted TEXT NOT NULL,
  refresh_token_encrypted TEXT,
  token_expires_at TIMESTAMPTZ,
  scopes TEXT[] NOT NULL DEFAULT '{}'::text[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_connected_music_provider_user UNIQUE (provider, provider_user_id),
  CONSTRAINT uq_connected_music_owner_provider UNIQUE (user_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_connected_music_user_id
  ON connected_music_accounts (user_id);
