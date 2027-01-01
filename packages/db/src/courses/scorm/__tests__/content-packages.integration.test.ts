import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { expect, it } from 'vitest';
import {
  migrationBefore,
  migrationsUpTo,
  removeMigrationFolders,
} from '../../../__tests__/migrations-up-to.js';
import {
  MIGRATIONS_FOLDER,
  openTestDb,
  seedOrganisation,
  SQLSTATE,
  sqlStateOf,
} from '../../../__tests__/test-db.js';

it('lets only a SCORM kind be done on opening, and keeps what was there', async () => {
  const t = await openTestDb(migrationsUpTo(migrationBefore('_content_packages')));
  try {
    const organisationId = await seedOrganisation(t.db);
    const courseId = crypto.randomUUID();
    // Written out: the seeds name columns that a course, a module and an item have only since later.
    await t.db.execute(sql`insert into courses (id, organisation_id, title, published, has_modules)
      values (${courseId}, ${organisationId}, 'Safety at work', false, true)`);
    await t.db.execute(sql`insert into course_modules (organisation_id, course_id, position, title)
      values (${organisationId}, ${courseId}, 0, 'Module 1')`);
    await t.db.execute(sql`insert into course_items
      (organisation_id, course_id, module_id, position, kind, title, completion_rule)
      select organisation_id, course_id, id, 0, 'scorm', 'Play', 'content_reports'
      from course_modules`);
    const change = (kind: string, rule: string) =>
      t.db.execute(sql`update course_items set kind = ${kind}, completion_rule = ${rule}`);
    expect(await sqlStateOf(change('scorm', 'on_open'))).toBe(SQLSTATE.check);

    await migrate(t.db, { migrationsFolder: MIGRATIONS_FOLDER });

    const { rows } = await t.db.execute(sql`select kind, completion_rule from course_items`);
    expect(rows).toEqual([{ kind: 'scorm', completion_rule: 'content_reports' }]);
    expect(await sqlStateOf(change('cmi5', 'on_open'))).toBe(SQLSTATE.check);
    await change('scorm', 'on_open');
    // A classroom session of the migration before is still a kind of its own.
    await change('session', 'on_result');
  } finally {
    await t.close();
    removeMigrationFolders();
  }
});
