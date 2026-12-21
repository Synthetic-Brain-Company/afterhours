import { createNeonAuth } from '@neon/auth/next/server';
import { neon } from '@neondatabase/serverless';

export const auth = createNeonAuth({
  baseUrl: process.env.NEON_AUTH_BASE_URL!,
  cookies: {
    secret: process.env.NEON_AUTH_COOKIE_SECRET!,
    sessionDataTtl: 300,
  },
});

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  image: string | null;
}

/**
 * Always resolves the authenticated application user from the verified
 * Neon Managed Better Auth session — never from frontend-supplied IDs.
 */
export async function getVerifiedUser(): Promise<AuthenticatedUser | null> {
  const { data } = await auth.getSession();
  const user = data?.user;
  if (!user?.id || !user?.email) return null;
  return {
    id: String(user.id),
    email: String(user.email),
    name: user.name ? String(user.name) : String(user.email).split('@')[0],
    emailVerified: Boolean(user.emailVerified),
    image: user.image ? String(user.image) : null,
  };
}

export async function getLoginMethodLabel(userId: string): Promise<string> {
  const url = process.env.DATABASE_URL;
  if (!url) return 'Neon Managed Better Auth';
  try {
    const sql = neon(url);
    const rows = (await sql.query(
      `SELECT "providerId" FROM neon_auth.account WHERE "userId" = $1::uuid`,
      [userId]
    )) as Array<{ providerId: string }>;
    if (rows.length === 0) return 'Email & password';
    const labels = rows.map((r) =>
      r.providerId === 'credential'
        ? 'Email & password'
        : r.providerId === 'google'
        ? 'Google'
        : r.providerId
    );
    return [...new Set(labels)].join(' + ');
  } catch {
    return 'Neon Managed Better Auth';
  }
}
