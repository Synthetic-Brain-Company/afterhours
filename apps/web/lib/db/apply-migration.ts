import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';

const databaseUrl = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('Set DATABASE_URL_UNPOOLED or DATABASE_URL in .env.local before migrating.');
}

const migrationsDir = path.resolve(process.cwd(), '../../database/migrations');
const sqlFiles = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

const sql = neon(databaseUrl);

async function main() {
  for (const file of sqlFiles) {
    const rawSql = readFileSync(path.join(migrationsDir, file), 'utf8');
    const statements = rawSql
      .split(';')
      .map((s) =>
        s
          .split('\n')
          .filter((line) => !line.trim().startsWith('--'))
          .join('\n')
          .trim()
      )
      .filter(Boolean);

    console.log(`Applying ${statements.length} SQL statements from ${file}...`);
    for (const stmt of statements) {
      try {
        await sql.query(stmt);
      } catch {
        await new Promise((r) => setTimeout(r, 400));
        await sql.query(stmt);
      }
    }
  }
  const tables = await sql.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;`
  );
  console.log(
    'Public tables ready:',
    tables.map((r) => r.tablename).join(', ')
  );
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
