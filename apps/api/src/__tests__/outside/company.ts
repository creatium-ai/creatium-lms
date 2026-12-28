import { schema } from '@open-lms/db';
import { openTestDb, seedCourse, seedEveryTable, seedPerson, seedUnit } from '@open-lms/db/testing';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { type Db, seedThings, storeFile, storeVideo, type Things } from '../isolation/things.js';
import { type Reply, send, serverWith } from '../isolation/two-organisations.js';
import { signedInAs } from '../test-app.js';
import { type Name, principalOf } from './callers.js';
import { type LabelledAsk } from './reads.js';

/** What is in no caller's part: another team, two people in it, their group and a course for them. */
export interface Outside {
  sam: string;
  sue: string;
  unit: string;
  group: string;
  course: string;
}

/** The team the lead has: someone in it has the courses and the path that reads are asked about. */
async function seedTeam(db: Db, organisationId: string, things: Things): Promise<void> {
  const { person: userId, course, dividedCourse, path: pathId } = things;
  const held = { organisationId, userId };
  await db
    .insert(schema.enrolments)
    .values([course, dividedCourse].map((courseId) => ({ ...held, courseId })))
    .onConflictDoNothing();
  await db.insert(schema.learningPathAssignments).values({ ...held, pathId, kind: 'person' });
}

async function seedOutside(db: Db, organisationId: string): Promise<Outside> {
  const [sam, sue] = [
    await seedPerson(db, organisationId, { displayName: 'Sam South', status: 'active' }),
    await seedPerson(db, organisationId, { displayName: 'Sue South', status: 'active' }),
  ];
  const unit = await seedUnit(db, organisationId, { name: 'South' });
  await db
    .insert(schema.orgUnitMembers)
    .values([sam, sue].map((userId) => ({ organisationId, orgUnitId: unit, userId })));
  const [group] = await db
    .insert(schema.groups)
    .values({ organisationId, name: 'Southerners' })
    .returning();
  const course = await seedCourse(db, organisationId, { title: 'Only for the South' });
  return { sam, sue, unit, group: group.id, course };
}

class Undo extends Error {}

/** The whole app for one company, asked by one caller after another. */
export async function openCompany() {
  const t = await openTestDb();
  const org = await seedEveryTable(t.db);
  const things = await seedThings(t.db, org);
  await seedTeam(t.db, org, things);
  const outside = await seedOutside(t.db, org);
  const media = memoryMediaStore();
  await storeVideo(t.db, media, things);
  await storeFile(t.db, media, things);

  /**
   * What `who` is answered to each read. The app is a new one each time, because it keeps some
   * answers for a while. What a read writes is undone: some are kept in the audit log.
   */
  async function answers(who: Name | 'admin', reads: LabelledAsk[]): Promise<Answers> {
    const got: Answers = new Map();
    const reading = t.db.transaction(async (tx) => {
      const authenticate = signedInAs(principalOf(who, org, things));
      const server = await serverWith(tx as unknown as Db, authenticate, media);
      for (const ask of reads) {
        got.set(ask.label, await send(server, ask, things));
      }
      throw new Undo();
    });
    await reading.catch((err: unknown) => {
      if (!(err instanceof Undo)) {
        throw err;
      }
    });
    return got;
  }

  return { db: t.db, org, things, outside, answers, close: () => t.close() };
}
export type Company = Awaited<ReturnType<typeof openCompany>>;
/** By the label of the read. */
export type Answers = Map<string, Reply>;
