import { expect, it, vi } from 'vitest';
import { orderCoursePicture } from '../courses/made-pictures.js';
import { courses, organisations } from '../schema.js';
import { LINK_CONTENT, unnamed } from './course-seeds.js';
import { openRealPostgres } from './real-postgres.js';

const url = process.env.TEST_POSTGRES_URL;

it.skipIf(!url)(
  'an upload can finish while a picture order waits for the same course',
  async () => {
    const { db, pool, close } = await openRealPostgres(url ?? '', 'picture_order');
    try {
      const [{ id: organisationId }] = await db
        .insert(organisations)
        .values({ name: 'Training' })
        .returning();
      const [{ id: courseId }] = await db
        .insert(courses)
        .values({ organisationId, title: 'Safety', ...LINK_CONTENT })
        .returning();
      const upload = await pool.connect();
      try {
        await upload.query('BEGIN');
        await upload.query('SELECT id FROM courses WHERE id = $1 FOR UPDATE', [courseId]);
        const order = orderCoursePicture(
          db,
          unnamed(organisationId),
          { courseId, automatic: false },
          { perDay: 1, giveUpAfterMs: 60000 },
        );
        try {
          await vi.waitFor(
            async () => {
              const blocked = await upload.query(
                'SELECT pid FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))',
              );
              expect(blocked.rowCount).toBeGreaterThan(0);
            },
            { timeout: 10000 },
          );
          // The ordering transaction must not already hold the company lock needed by the upload.
          await upload.query('SELECT id FROM organisations WHERE id = $1 FOR SHARE NOWAIT', [
            organisationId,
          ]);
        } finally {
          await upload.query('ROLLBACK');
        }
        expect((await order).status).toBe('ordered');
      } finally {
        upload.release();
      }
    } finally {
      await close();
    }
  },
  120000,
);
