import { drizzle } from 'drizzle-orm/node-postgres';
import { expect, it } from 'vitest';
import { seedPicture } from '../../__tests__/page-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import * as schema from '../../schema.js';
import { findLessonPicture } from '../pictures.js';

const url = process.env.TEST_POSTGRES_URL;

async function seed({ pool, db }: RealPostgres) {
  await pool.query(`
    insert into organisations (name) select 'Company ' || n from generate_series(1, 500) n;
    insert into lesson_pages (organisation_id, doc)
      select id, '{"type":"doc","content":[]}' from organisations, generate_series(1, 10);
    insert into lesson_page_versions (organisation_id, page_id, doc, kept_at)
      select organisation_id, id, doc, now() from lesson_pages, generate_series(1, 10);
    analyze lesson_pages;
    analyze lesson_page_versions;`);
  const [org] = await db.select().from(schema.organisations).limit(1);
  return { org, picture: await seedPicture(db, org.id) };
}

it.skipIf(!url)(
  'looks only through the organisation’s versions when opening a picture',
  async () => {
    const real = await openRealPostgres(url ?? '', 'version_pictures');
    try {
      const { org, picture } = await seed(real);
      const sent: { text: string; params: unknown[] }[] = [];
      const logger = { logQuery: (text: string, params: unknown[]) => sent.push({ text, params }) };
      const db = drizzle(real.pool, { schema, logger });
      expect(await findLessonPicture(db, org.id, picture)).toBeDefined();
      const [{ text, params }] = sent;
      const { rows } = await real.pool.query(`explain (analyze, buffers) ${text}`, params);
      const plan = rows.map((row) => row['QUERY PLAN']).join('\n');
      expect(plan).toContain('lesson_page_versions_organisation');
      expect(plan).not.toContain('Seq Scan on lesson_page_versions');
    } finally {
      await real.close();
    }
  },
);
