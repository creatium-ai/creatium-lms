import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { openRealPostgres } from '../../__tests__/real-postgres.js';
import { courses, organisations } from '../../schema.js';
import { giveReadyCourses } from '../give-ready-courses.js';
import { type ReadyCourse, type ReadyItem } from '../ready-courses.js';

const url = process.env.TEST_POSTGRES_URL;
const item: ReadyItem = {
  type: 'link',
  title: 'Exits',
  description: null,
  url: 'https://example.org/exits',
};
const READY: [ReadyCourse] = [
  {
    title: 'Fire',
    description: null,
    category: null,
    objectives: [],
    modules: [{ title: 'Lessons', items: [item] }],
  },
];

// PGlite has one connection. Here a second giver really meets the first one's lock.
it.skipIf(!url)(
  'gives the courses once to many callers, and passes over a company that is busy',
  async () => {
    const { db, close } = await openRealPostgres(url ?? '', 'ready_courses');
    try {
      const [oak, pine] = await db
        .insert(organisations)
        .values([{ name: 'Oak' }, { name: 'Pine' }])
        .returning();
      const give = (organisationId: string, skipBusy = false) =>
        giveReadyCourses(db, { organisationId, id: null, requestId: null }, READY, { skipBusy });

      const given = await Promise.all(Array.from({ length: 8 }, () => give(oak.id)));
      expect(given.filter(Boolean)).toHaveLength(1);

      await db.transaction(async (tx) => {
        await tx.select().from(organisations).where(eq(organisations.id, pine.id)).for('update');
        expect(await give(pine.id, true)).toBe(false);
      });
      expect(await give(pine.id, true)).toBe(true);
      expect(await db.select().from(courses)).toHaveLength(2);
    } finally {
      await close();
    }
  },
  60_000,
);
