import { neon } from '@neondatabase/serverless';

export type MusicProvider = 'spotify' | 'apple_music' | 'youtube';

/** Safe public view returned to authenticated UI/API callers. Never contains tokens. */
export interface PublicConnectedMusicAccount {
  id: string;
  provider: MusicProvider;
  providerUserId: string;
  providerDisplayName: string | null;
  providerEmail: string | null;
  scopes: string[];
  tokenExpiresAt: string | null;
  connectedAt: string;
  updatedAt: string;
}

/** Internal server-only row including encrypted token envelopes. */
export interface InternalConnectedMusicAccount extends PublicConnectedMusicAccount {
  userId: string;
  accessTokenEncrypted: string;
  refreshTokenEncrypted: string | null;
}

function requireDatabaseUrl(override?: string): string {
  const url = override ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not configured.');
  return url;
}

function mapPublicRow(r: Record<string, unknown>): PublicConnectedMusicAccount {
  return {
    id: String(r.id),
    provider: String(r.provider) as MusicProvider,
    providerUserId: String(r.provider_user_id),
    providerDisplayName: r.provider_display_name ? String(r.provider_display_name) : null,
    providerEmail: r.provider_email ? String(r.provider_email) : null,
    scopes: Array.isArray(r.scopes) ? r.scopes.map(String) : [],
    tokenExpiresAt: r.token_expires_at ? new Date(String(r.token_expires_at)).toISOString() : null,
    connectedAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
  };
}

export async function listConnectedAccountsForUser(
  userId: string,
  databaseUrl?: string
): Promise<PublicConnectedMusicAccount[]> {
  const sql = neon(requireDatabaseUrl(databaseUrl));
  const rows = (await sql.query(
    `
    SELECT id, provider, provider_user_id, provider_display_name, provider_email,
           scopes, token_expires_at, created_at, updated_at
    FROM connected_music_accounts
    WHERE user_id = $1::uuid
    ORDER BY created_at ASC
    `,
    [userId]
  )) as Array<Record<string, unknown>>;
  return rows.map(mapPublicRow);
}

export async function getInternalConnectedAccountForUser(
  userId: string,
  provider: MusicProvider,
  databaseUrl?: string
): Promise<InternalConnectedMusicAccount | null> {
  const sql = neon(requireDatabaseUrl(databaseUrl));
  const rows = (await sql.query(
    `
    SELECT id, user_id, provider, provider_user_id, provider_display_name, provider_email,
           access_token_encrypted, refresh_token_encrypted, scopes, token_expires_at,
           created_at, updated_at
    FROM connected_music_accounts
    WHERE user_id = $1::uuid AND provider = $2
    LIMIT 1
    `,
    [userId, provider]
  )) as Array<Record<string, unknown>>;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    ...mapPublicRow(r),
    userId: String(r.user_id),
    accessTokenEncrypted: String(r.access_token_encrypted),
    refreshTokenEncrypted: r.refresh_token_encrypted ? String(r.refresh_token_encrypted) : null,
  };
}

export class AccountAlreadyLinkedError extends Error {
  constructor(provider: MusicProvider) {
    super(`This ${provider} account is already connected to a different Afterhours user.`);
    this.name = 'AccountAlreadyLinkedError';
  }
}

export async function upsertConnectedMusicAccount(
  input: {
    userId: string;
    provider: MusicProvider;
    providerUserId: string;
    providerDisplayName: string | null;
    providerEmail: string | null;
    accessTokenEncrypted: string;
    refreshTokenEncrypted: string | null;
    tokenExpiresAt: Date | null;
    scopes: string[];
  },
  databaseUrl?: string
): Promise<PublicConnectedMusicAccount> {
  const sql = neon(requireDatabaseUrl(databaseUrl));

  // Enforce uniqueness: reject if this external account is owned by a different user.
  const existingOwner = (await sql.query(
    `
    SELECT user_id FROM connected_music_accounts
    WHERE provider = $1 AND provider_user_id = $2
    LIMIT 1
    `,
    [input.provider, input.providerUserId]
  )) as Array<{ user_id: string }>;

  if (existingOwner.length > 0 && existingOwner[0].user_id !== input.userId) {
    throw new AccountAlreadyLinkedError(input.provider);
  }

  const rows = (await sql.query(
    `
    INSERT INTO connected_music_accounts (
      user_id, provider, provider_user_id, provider_display_name, provider_email,
      access_token_encrypted, refresh_token_encrypted, token_expires_at, scopes, updated_at
    )
    VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::text[], now())
    ON CONFLICT (user_id, provider) DO UPDATE SET
      provider_user_id = EXCLUDED.provider_user_id,
      provider_display_name = EXCLUDED.provider_display_name,
      provider_email = EXCLUDED.provider_email,
      access_token_encrypted = EXCLUDED.access_token_encrypted,
      refresh_token_encrypted = COALESCE(EXCLUDED.refresh_token_encrypted, connected_music_accounts.refresh_token_encrypted),
      token_expires_at = EXCLUDED.token_expires_at,
      scopes = EXCLUDED.scopes,
      updated_at = now()
    RETURNING id, provider, provider_user_id, provider_display_name, provider_email,
              scopes, token_expires_at, created_at, updated_at
    `,
    [
      input.userId,
      input.provider,
      input.providerUserId,
      input.providerDisplayName,
      input.providerEmail,
      input.accessTokenEncrypted,
      input.refreshTokenEncrypted,
      input.tokenExpiresAt ? input.tokenExpiresAt.toISOString() : null,
      input.scopes,
    ]
  )) as Array<Record<string, unknown>>;

  return mapPublicRow(rows[0]);
}

export async function updateConnectedAccountTokens(
  input: {
    userId: string;
    provider: MusicProvider;
    accessTokenEncrypted: string;
    refreshTokenEncrypted?: string | null;
    tokenExpiresAt: Date | null;
    scopes?: string[];
  },
  databaseUrl?: string
): Promise<void> {
  const sql = neon(requireDatabaseUrl(databaseUrl));
  await sql.query(
    `
    UPDATE connected_music_accounts
    SET access_token_encrypted = $3,
        refresh_token_encrypted = COALESCE($4, refresh_token_encrypted),
        token_expires_at = $5,
        scopes = COALESCE($6::text[], scopes),
        updated_at = now()
    WHERE user_id = $1::uuid AND provider = $2
    `,
    [
      input.userId,
      input.provider,
      input.accessTokenEncrypted,
      input.refreshTokenEncrypted ?? null,
      input.tokenExpiresAt ? input.tokenExpiresAt.toISOString() : null,
      input.scopes ?? null,
    ]
  );
}

export async function disconnectConnectedMusicAccount(
  userId: string,
  provider: MusicProvider,
  databaseUrl?: string
): Promise<boolean> {
  const sql = neon(requireDatabaseUrl(databaseUrl));
  const rows = (await sql.query(
    `
    DELETE FROM connected_music_accounts
    WHERE user_id = $1::uuid AND provider = $2
    RETURNING id
    `,
    [userId, provider]
  )) as Array<{ id: string }>;
  return rows.length > 0;
}
