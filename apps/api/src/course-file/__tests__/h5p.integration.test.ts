import { CourseModules, ErrorBody } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedModule } from '@open-lms/db/testing';
import { expect, it } from 'vitest';
import { quiz } from '../../scorm/h5p/__tests__/h5p-files.js';
import { EMPTY, openCourseWorld } from './course-world.js';

/** The file of a course with one H5P lesson, and what came of it on the same server. */
async function fileWithH5p() {
  const w = await openCourseWorld({}, true);
  try {
    const author = await w.actor(['author']);
    const courseId = await seedCourse(w.db, w.org, { ...EMPTY, title: 'Fire safety' });
    const { id } = await seedModule(w.db, { organisationId: w.org, courseId }, 0, 'Practice');
    const path = `/courses/${courseId}/modules/${id}/scorm-package`;
    const added = await author.upload(path, quiz(), 'application/zip', 'post');
    expect(added.status).toBe(201);
    const file = await w.download(author, courseId);
    const { course } = await w.bringIn(author, file);
    const modules = await author.call('get', `/courses/${course.id}/modules`);
    return { file, copied: CourseModules.parse(modules.body).modules };
  } finally {
    await w.close();
  }
}

it('brings H5P content along, and is refused where nothing can play it', async () => {
  const { file, copied } = await fileWithH5p();
  expect(copied[0].items).toMatchObject([{ content: { kind: 'scorm', format: 'h5p' } }]);

  const without = await openCourseWorld();
  try {
    const res = await without.send(await without.actor(['author']), file);
    expect(res.status).toBe(422);
    const { code, message, details } = ErrorBody.parse(res.body).error;
    expect(code).toBe('package_refused');
    expect(message).toMatch(/^The lesson "Fire safety quiz" is H5P content, which is not set up/);
    expect(details).toMatchObject([{ path: 'h5p_not_set_up' }]);
    expect(await without.db.select().from(schema.scormPackages)).toEqual([]);
    expect(await without.db.select().from(schema.courses)).toEqual([]);
  } finally {
    await without.close();
  }
});
