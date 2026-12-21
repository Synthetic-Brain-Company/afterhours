import { readFileSync } from 'node:fs';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';

const databaseUrl = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('Set DATABASE_URL_UNPOOLED or DATABASE_URL in .env.local before migrating.');
}

const migrationPath = path.resolve(process.cwd(), '../../database/migrations/0001_init.sql');
const rawSql = readFileSync(migrationPath, 'utf8');

// Split on semicolons at statement boundaries (no dollar-quoted functions in 0001_init.sql).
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

const sql = neon(databaseUrl);

async function main() {
  console.log(`Applying ${statements.length} SQL statements from 0001_init.sql...`);
  for (let i = 0; i < statements.length; i++) {
    await sql.query(statements[i]);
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
