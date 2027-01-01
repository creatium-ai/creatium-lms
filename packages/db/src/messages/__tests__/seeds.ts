import { recordAudit } from '../../audit.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { turnMessagesOn } from '../../__tests__/message-seeds.js';
import { giveRoleRow, seedSignedIn } from '../../__tests__/people.js';
import { seedOrganisation, seedUnit, type TestDb } from '../../__tests__/test-db.js';
import { enrolments, orgUnitMembers } from '../../schema.js';
import { sendMessage } from '../send.js';
import { type Me } from '../names.js';

export const RUNS = {
  change: ['it_admin', 'admin', 'author'],
  progress: ['it_admin', 'admin', 'manager'],
};

/** A company that has messages on, and short ways to put people in it. */
export async function company(db: TestDb) {
  const organisationId = await seedOrganisation(db);
  await turnMessagesOn(db, organisationId);
  const person = async (displayName = 'Ana Ruiz'): Promise<Me> => ({
    organisationId,
    id: await seedSignedIn(db, organisationId, { displayName }),
  });
  const enroll = async (courseId: string, ...people: Me[]) => {
    await db
      .insert(enrolments)
      .values(people.map(({ id }) => ({ organisationId, courseId, userId: id })));
  };
  const together = async (...people: Me[]): Promise<string> => {
    const courseId = await seedCourse(db, organisationId);
    await enroll(courseId, ...people);
    return courseId;
  };
  /** They may change courses, and the log says they changed this one. */
  const runs = async ({ id }: Me, courseId: string, ...more: string[]) => {
    for (const role of ['author', ...more]) {
      await giveRoleRow(db, organisationId, id, role);
    }
    await changed({ organisationId, id }, courseId);
  };
  const changed = (me: Me, courseId: string) =>
    db.transaction((tx) =>
      recordAudit(
        tx,
        { ...me, requestId: 'request' },
        { action: 'course.published', targetId: courseId, details: {} },
      ),
    );
  const team = async (manager: Me, member: Me) => {
    const division = await seedUnit(db, organisationId);
    const unit = await seedUnit(db, organisationId, { parentId: division });
    await giveRoleRow(db, organisationId, manager.id, 'manager', { orgUnitId: division });
    await db.insert(orgUnitMembers).values({ organisationId, orgUnitId: unit, userId: member.id });
  };
  return { organisationId, person, enroll, together, runs, changed, team };
}

export const write = (db: TestDb, from: Me, to: Me, text = 'Hello') =>
  sendMessage(db, from, RUNS, { id: crypto.randomUUID(), personId: to.id, text });

/** Sends one that has to arrive. */
export async function wrote(db: TestDb, from: Me, to: Me, text?: string) {
  const sent = await write(db, from, to, text);
  if (!sent.ok) {
    throw new Error(sent.refused);
  }
  return sent.message;
}
