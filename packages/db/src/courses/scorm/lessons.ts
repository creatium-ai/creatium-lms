import { randomUUID } from 'node:crypto';
import { type AuditActor } from '../../audit.js';
import { holdCompanyStorage } from '../../company-storage.js';
import { type Database } from '../../sign-in.js';
import { type LessonGroup, type LessonsRefusal, placeLessons } from '../modules/lessons.js';
import { insertPackage } from './insert.js';
import { type NewScormPackage, type ScormPackageRow } from './packages.js';

/** What one lesson of a package has of its own. */
export type NewScormLesson = Pick<
  NewScormPackage,
  'title' | 'launchHref' | 'settings' | 'lessonOrder'
>;

export interface NewScormLessons extends Omit<NewScormPackage, keyof NewScormLesson | 'target'> {
  moduleId: string;
  wasPublished?: boolean;
  /** At least one lesson, in the order of the package. */
  groups: readonly LessonGroup<NewScormLesson>[];
}

/** `package` is the record of the first lesson. */
export type AddScormLessonsResult =
  { status: 'added'; package: ScormPackageRow; itemIds: string[] } | { status: LessonsRefusal };

/**
 * Adds every lesson of one unpacked package as an item of its own, all of them or none. Each has
 * its own record, so also its own progress and versions, and they share the stored files.
 */
export async function addScormLessons(
  db: Database,
  actor: AuditActor,
  { moduleId, groups, id, wasPublished, ...shared }: NewScormLessons,
): Promise<AddScormLessonsResult> {
  const { organisationId } = actor;
  const { courseId, deletionSeen, revisionSeen } = shared;
  return db.transaction(async (tx) => {
    const placed = await placeLessons(tx, {
      organisationId,
      courseId,
      deletionSeen,
      revisionSeen,
      wasPublished,
      moduleId,
      groups,
    });
    if (placed.status !== 'placed') {
      return placed;
    }
    await holdCompanyStorage(tx, organisationId, shared.totalBytes);
    const [first, ...others] = groups.flatMap(({ lessons }) => lessons);
    const [firstItem, ...otherItems] = placed.itemIds;
    const warnings = shared.warnings;
    shared.warnings = warnings.filter((note) => !note.startsWith('prerequisite:'));
    const row = await insertPackage(tx, actor, { ...shared, ...first, id }, firstItem);
    for (const [at, lesson] of others.entries()) {
      await insertPackage(tx, actor, { ...shared, ...lesson, id: randomUUID() }, otherItems[at]);
    }
    return { status: 'added', package: { ...row, warnings }, itemIds: placed.itemIds };
  });
}
