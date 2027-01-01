import { sql } from 'drizzle-orm';
import { recordAudit, type AuditActor } from '../audit.js';
import type { Database } from '../sign-in.js';
import { holdCourse, type JoinRules, readJoinRules } from './join-rules.js';
import { fillPlaces } from './waitlist.js';

const same = (one: JoinRules, other: JoinRules): boolean =>
  one.askFirst === other.askFirst && one.places === other.places;

interface RulesEdit extends JoinRules {
  courseId: string;
  /** What the change was made from. */
  was: JoinRules;
}

/** Fewer places take the course from nobody. More give it at once to who waits. */
export function saveJoinRules(db: Database, actor: AuditActor, edit: RulesEdit) {
  return db.transaction(async (tx) => {
    const key = { courseId: edit.courseId, organisationId: actor.organisationId };
    const course = await holdCourse(tx, key);
    const before = course && (await readJoinRules(tx, key));
    if (!before || same(before, edit)) {
      return before;
    }
    if (!same(before, edit.was)) {
      return 'changed_meanwhile' as const;
    }
    await tx.execute(sql`insert into course_catalog_settings
      (course_id,organisation_id,ask_first,places)
      values (${key.courseId},${key.organisationId},${edit.askFirst},${edit.places})
      on conflict (course_id) do update
        set ask_first=excluded.ask_first, places=excluded.places`);
    await recordAudit(tx, actor, {
      action: 'course.updated',
      targetId: key.courseId,
      details: { changed: ['joining'] },
    });
    await fillPlaces(tx, { ...key, ...course });
    return readJoinRules(tx, key);
  });
}
