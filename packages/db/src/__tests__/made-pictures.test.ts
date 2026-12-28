import { expect, it } from 'vitest';
import { orderCoursePicture } from '../courses/made-pictures.js';
import { madePictures } from '../schema.js';
import { seedCourse, unnamed } from './course-seeds.js';
import { openTestDb, seedOrganisation } from './test-db.js';

it('never spends a picture order on a deleted course', async () => {
  const { db, close } = await openTestDb();
  try {
    const org = await seedOrganisation(db);
    const courseId = await seedCourse(db, org, { published: false, deletedAt: new Date() });
    for (const automatic of [false, true]) {
      const order = await orderCoursePicture(
        db,
        unnamed(org),
        { courseId, automatic },
        { perDay: 1, giveUpAfterMs: 60000 },
      );
      expect(order.status).toBe('not_found');
    }
    expect(await db.select().from(madePictures)).toHaveLength(0);
  } finally {
    await close();
  }
});
