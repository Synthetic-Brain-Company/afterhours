import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schema';

export function getDb(connectionUrl = process.env.DATABASE_URL) {
  if (!connectionUrl) {
    throw new Error('DATABASE_URL is not configured.');
  }
  const sql = neon(connectionUrl);
  return drizzle({ client: sql, schema });
}

export type Database = ReturnType<typeof getDb>;
export { schema };
