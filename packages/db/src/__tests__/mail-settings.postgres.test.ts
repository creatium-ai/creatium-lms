import { expect, it } from 'vitest';
import { takeMailTest } from '../mail-settings.js';
import { mailTestAttempts, organisations, users } from '../schema.js';
import { openRealPostgres } from './real-postgres.js';

const url = process.env.TEST_POSTGRES_URL;

it.skipIf(!url)(
  'shares the limit across simultaneous mail tests on different connections',
  async () => {
    const { db, close } = await openRealPostgres(url ?? '', 'mail_tests');
    try {
      const [org] = await db.insert(organisations).values({ name: 'Training' }).returning();
      const [user] = await db
        .insert(users)
        .values({ organisationId: org.id, email: 'admin@example.test', status: 'active' })
        .returning();
      const results = await Promise.all(
        Array.from({ length: 10 }, () => takeMailTest(db, user.id)),
      );
      expect(results.filter(Boolean)).toHaveLength(5);
      expect(await db.select().from(mailTestAttempts)).toHaveLength(5);
    } finally {
      await close();
    }
  },
);
