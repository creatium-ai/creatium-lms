import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anyone } from '../../__tests__/every-table-seeds.js';
import { PDF_BYTES } from '../../__tests__/prior-learning-seeds.js';
import { seedPersonData, type SeededPersonData } from '../../__tests__/person-data-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { recordAudit } from '../../audit.js';
import * as schema from '../../schema.js';
import { exportOwnData, exportPersonData } from '../export.js';
import { readPersonData } from '../read.js';
import { GIVEN_TABLES } from '../tables.js';
import { type PersonRow } from '../types.js';

let t: OpenTestDb;
let org: string;
let seeded: SeededPersonData;
let admin: { id: string; organisationId: string; requestId: string };

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  seeded = await seedPersonData(t.db, org);
  // The same again beside them, so rows of the wrong person would show.
  await seedPersonData(t.db, org);
  admin = { id: seeded.others[0].id, organisationId: org, requestId: 'req-1' };
});
afterAll(() => t.close());

type Read = Record<string, PersonRow[]>;

async function readAs(actor: typeof admin, personId?: string) {
  const data: Read = {};
  const take = ({ as }: { as: string }, rows: PersonRow[]) => {
    data[as] = [...(data[as] ?? []), ...rows];
  };
  const file = { take, finish: () => Promise.resolve('the file') };
  const outcome = await (personId === undefined
    ? exportOwnData(t.db, actor, file)
    : exportPersonData(t.db, { actor, policy: anyone, personId }, file));
  return { outcome, data };
}
const records = () =>
  t.db
    .select()
    .from(schema.auditEvents)
    .where(eq(schema.auditEvents.action, 'person.data_exported'))
    .orderBy(schema.auditEvents.createdAt);

describe("one person's data", () => {
  it('has rows of every table in the list', async () => {
    const { outcome, data } = await readAs({ ...admin, id: seeded.person.id });
    expect(outcome).toEqual({ ok: true, file: 'the file' });
    expect(Object.keys(data)).toEqual(GIVEN_TABLES.map(({ as }) => as));
    expect(Object.keys(data).filter((as) => data[as].length === 0)).toEqual([]);
  });

  it('includes coach memory only in the personal download', async () => {
    const mine = await readAs({ ...admin, id: seeded.person.id });
    expect(mine.data.details[0]).toHaveProperty('coach_memory_off', false);
    expect(mine.data.practice_scores[0]).toMatchObject({
      coach_note: { skills: [{ name: 'Listening' }] },
    });
    const theirs = await readAs(admin, seeded.person.id);
    expect(theirs.data.details[0]).not.toHaveProperty('coach_memory_off');
    expect(theirs.data.practice_scores[0]).not.toHaveProperty('coach_note');
  });

  it('gives their private notes to themselves and to no admin', async () => {
    const { data } = await readAs({ ...admin, id: seeded.person.id });
    expect(data.lesson_notes).toEqual([
      expect.objectContaining({
        text: 'Ask about the rye oven',
        at_seconds: 83,
        course: expect.stringMatching(/^Bread/),
      }),
    ]);
    const asked = await readAs(admin, seeded.person.id);
    expect(asked.outcome.ok).toBe(true);
    expect(asked.data).not.toHaveProperty('lesson_notes');
    expect(JSON.stringify(asked.data)).not.toContain('rye oven');
    const others = GIVEN_TABLES.filter(({ onlyForOneself }) => !onlyForOneself);
    expect(Object.keys(asked.data)).toEqual(others.map(({ as }) => as));
  });

  it('has the messages they wrote only when they ask for it themselves', async () => {
    const { data } = await readAs({ ...admin, id: seeded.person.id });
    expect(Object.keys(data)).toEqual(GIVEN_TABLES.map(({ as }) => as));
    expect(data.messages).toEqual([
      {
        body: 'Is the oven free? I also asked [left out]',
        created_at: expect.any(String),
        deleted_at: null,
      },
    ]);
    const { data: forAdmin } = await readAs(admin, seeded.person.id);
    expect(forAdmin.messages).toBeUndefined();
    expect(JSON.stringify(forAdmin)).not.toContain('Is the oven free?');
  });

  it('keeps anonymous feedback separate and gives only the named answers of this learner', async () => {
    const { data } = await readAs(admin, seeded.person.id);
    expect(data.survey_outcomes).toEqual([{ enrolment_id: expect.any(String), outcome: 'sent' }]);
    expect(data.named_survey_answers).toEqual([
      {
        answered_at: expect.any(String),
        course: expect.any(String),
        answers: { note: { text: seeded.person.name } },
      },
    ]);
    expect(JSON.stringify(data)).not.toContain('Anonymous feedback');
  });

  it('gives an answer without a name only to the person who picked it', async () => {
    const theirs = await readAs(admin, seeded.person.id);
    expect(theirs.data.poll_answers).toMatchObject([
      { question: 'What would help you most?', picked: ['Practice calls'] },
    ]);
    expect(JSON.stringify(theirs.data.poll_answers)).not.toContain('Anonymous poll');
    const own = await readAs({ ...admin, id: seeded.person.id });
    expect(own.data.poll_answers.map(({ question }) => question).sort()).toEqual([
      'Anonymous poll',
      'What would help you most?',
    ]);
  });

  it('gives the reviews they wrote and got for an assignment, and never of whom', async () => {
    const { data } = await readAs({ ...admin, id: seeded.person.id });
    const [written] = data.reviews_given;
    expect(data.reviews_given).toHaveLength(1);
    expect(written.answers).toEqual([{ question: 'What is good?', words: 'What I wrote' }]);
    expect(Object.keys(written).sort()).toEqual(['answers', 'given_at', 'lesson', 'sent_at']);
    expect(data.assignment_hand_ins).toMatchObject([
      { reviews_of_learners: [[{ question: 'What is good?', words: 'What I was told' }]] },
    ]);
  });

  it('takes the email addresses of others out of what was typed around lessons', async () => {
    const mixed = await seedOrganisation(t.db);
    const { person } = await seedPersonData(t.db, mixed);
    const said = 'Ask otto@corp.test first';
    const [{ email }] = await t.db
      .select({ email: schema.users.email })
      .from(schema.users)
      .where(eq(schema.users.id, person.id));
    const answers = JSON.stringify([{ question: said, words: said }]);
    for (const change of [
      sql`update hand_ins set body = ${`${said}, or ${email}`}, comment = ${said},
            decision = 'revise', reviewed_at = now() where organisation_id = ${mixed}`,
      sql`update peer_reviews set answers = ${answers}::jsonb where organisation_id = ${mixed}`,
      sql`update hand_in_files set name = 'otto@corp.test.pdf' where organisation_id = ${mixed}`,
      sql`update course_items set poll = replace(poll::text, 'Practice calls', ${said})::jsonb
          where organisation_id = ${mixed} and poll is not null`,
    ]) {
      await t.db.execute(change);
    }
    const { data } = await readAs({ ...admin, organisationId: mixed, id: person.id });
    const clean = 'Ask [left out] first';
    const review = [{ question: clean, words: clean }];
    expect(data.assignment_hand_ins).toMatchObject([
      { body: `${clean}, or ${email}`, comment: clean, reviews_of_learners: [review] },
    ]);
    expect(data.reviews_given).toMatchObject([{ answers: review }]);
    expect(data.assignment_files).toMatchObject([{ name: '[left out]' }]);
    expect(data.poll_answers.map(({ picked }) => picked)).toContainEqual([clean]);
    expect(JSON.stringify(data)).not.toContain('otto@corp.test');
    // Why a score was corrected can name others too, and is not in the file at all.
    expect(data.corrected_scores[0]).not.toHaveProperty('reason');
  });

  it('gives what they wrote in a survey without the address of anybody else', async () => {
    const organisationId = await seedOrganisation(t.db);
    const { person } = await seedPersonData(t.db, organisationId);
    const own = eq(schema.surveyAnswers.userId, person.id);
    const note = { text: `Ask otto@corp.test or ${person.email}` };
    await t.db
      .update(schema.surveyAnswers)
      .set({ answers: { note, rating: { stars: 4 } } })
      .where(own);
    const { data } = await readAs({ id: person.id, organisationId, requestId: 'req-2' });
    const kept = { text: `Ask [left out] or ${person.email}` };
    expect(data.named_survey_answers).toEqual([
      expect.objectContaining({ answers: { note: kept, rating: { stars: 4 } } }),
    ]);
    // Only the file is cleaned. What they sent stays as it is.
    const [stored] = await t.db.select().from(schema.surveyAnswers).where(own);
    expect(stored?.answers.note).toEqual(note);
  });

  it('has every field of the company with its value as text, also those hidden from managers', async () => {
    const { data } = await readAs({ ...admin, id: seeded.person.id });
    const own = data.own_fields.map(({ field, value }) => [field, value]);
    const names = ['choice', 'date', 'number', 'text'].map((kind) =>
      expect.stringMatching(new RegExp(`^Own ${kind} \\d+$`)),
    );
    const values = ['Rye bread', '2026-12-28', '12.5', '4711'];
    expect(own.sort()).toEqual(names.map((name, at) => [name, values[at]]));
  });

  it('says that they have a direct manager, without a name, and their first day', async () => {
    const { data } = await readAs(admin, seeded.person.id);
    expect(data.work).toEqual([
      {
        direct_manager: 'a colleague',
        start_date: '2024-03-01',
        updated_at: expect.any(String),
      },
    ]);
  });

  it('names nobody else, and has no secret', async () => {
    const text = JSON.stringify((await readAs(admin, seeded.person.id)).data);
    const everybody = await t.db.select().from(schema.users);
    const others = everybody.filter(({ id }) => id !== seeded.person.id);
    expect(others.length).toBeGreaterThanOrEqual(5);
    const theirs = others.flatMap(({ id, displayName, email }) => [
      id,
      displayName ?? email,
      email,
    ]);
    expect(theirs.filter((one) => text.includes(one))).toEqual([]);
    expect(seeded.secrets.filter((one) => text.includes(one))).toEqual([]);
    expect(text).toContain(seeded.person.email);
  });

  it('gives what they typed in lessons without the address of anybody else', async () => {
    const organisationId = await seedOrganisation(t.db);
    const { person } = await seedPersonData(t.db, organisationId);
    const said = `Ask otto@corp.test or ${person.email}`;
    const word = { fieldId: randomUUID(), label: 'Word', value: said };
    const answer = { optionIds: [], words: [said], right: false };
    const { collectionEntries, courseTerms, learnerNotes, questionTries } = schema;
    const { db } = t;
    await db
      .update(collectionEntries)
      .set({ answers: [word] })
      .where(eq(collectionEntries.organisationId, organisationId));
    await db
      .update(courseTerms)
      .set({ term: said, meaning: said })
      .where(eq(courseTerms.organisationId, organisationId));
    await db
      .update(learnerNotes)
      .set({ text: said })
      .where(eq(learnerNotes.organisationId, organisationId));
    await db
      .update(questionTries)
      .set({ answers: [answer] })
      .where(eq(questionTries.organisationId, organisationId));
    const read: Read = {};
    const owner = { organisationId, userId: person.id, isOneself: true };
    await readPersonData(t.db, owner, ({ as }, rows) => {
      read[as] = [...(read[as] ?? []), ...rows];
    });
    const kept = `Ask [left out] or ${person.email}`;
    expect(read.collection_entries).toMatchObject([{ answers: [{ ...word, value: kept }] }]);
    expect(read.suggested_terms).toMatchObject([{ term: kept, meaning: kept }]);
    expect(read.lesson_notes).toMatchObject([{ text: kept }]);
    expect(read.question_tries).toMatchObject([{ answers: [{ ...answer, words: [kept] }] }]);
  });

  it('says where, what and by whom, in names', async () => {
    const { data } = await readAs(admin, seeded.person.id);
    expect(data.details).toEqual([
      expect.objectContaining({ email: seeded.person.email, organization: expect.any(String) }),
    ]);
    expect(data.roles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'manager', team: expect.stringMatching(/^Bakery/) }),
        expect.objectContaining({
          role: 'author',
          source: 'idp-group',
          team: null,
          signed_in_at: null,
        }),
      ]),
    );
    const added = data.log.filter(({ action }) => action !== 'person.data_exported');
    expect(added).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ course: expect.stringMatching(/^Bread/), by: 'an admin' }),
        expect.objectContaining({ group: expect.stringMatching(/^Night shift/), details: {} }),
        expect.objectContaining({ team: expect.stringMatching(/^Bakery/) }),
        expect.objectContaining({ action: 'person.calendar_link_made', by: 'the person' }),
      ]),
    );
    expect(added).toHaveLength(5);
    expect(data.consent_history.map(({ by }) => by).sort()).toEqual(['an admin', 'the person']);
    expect(data.learning_from_elsewhere).toMatchObject([{ title: 'First aid', state: 'waiting' }]);
    const [file] = data.files_from_elsewhere;
    expect(Buffer.from(String(file.bytes), 'base64')).toEqual(PDF_BYTES);
    expect(data.skill_plan_history).toMatchObject([
      { by: 'a reviewer', skill: expect.stringMatching(/^Kneading/), step: 'target' },
    ]);
  });

  it('says for which day a course was marked as completed, and not why or by whom', async () => {
    const day = '2026-12-01';
    const reason = 'Took the course at another site';
    const [marked] = await t.db
      .update(schema.enrolments)
      .set({
        completedAt: new Date(`${day}T12:00:00Z`),
        completedDay: day,
        completedReason: reason,
        completedBy: seeded.others[1].id,
      })
      .where(eq(schema.enrolments.userId, seeded.person.id))
      .returning();
    await t.db.transaction((tx) =>
      recordAudit(tx, admin, {
        action: 'enrolment.marked_complete',
        targetId: seeded.person.id,
        details: { courseId: marked.courseId, day, reason },
      }),
    );
    const { data } = await readAs(admin, seeded.person.id);
    expect(data.enrollments).toContainEqual(expect.objectContaining({ completed_day: day }));
    expect(data.log).toContainEqual(
      expect.objectContaining({ action: 'enrolment.marked_complete', details: { day } }),
    );
    expect(JSON.stringify(data)).not.toContain(reason);
    expect(JSON.stringify(data)).not.toContain(seeded.others[1].id);
  });

  it('keeps what lessons saved, without launch addresses', async () => {
    const { data } = await readAs(admin, seeded.person.id);
    expect(data.scorm).toEqual([
      expect.objectContaining({
        live: {
          suspendData: 'at https://play.example.test/scorm/play/-/a.html, [left out]',
          comments: 'I like \u0000 ovens',
        },
        score_raw: 70,
      }),
    ]);
    expect(data.documents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ content: 'page 4, ask [left out]' }),
        expect.objectContaining({ content_base64: 'AAEC' }),
      ]),
    );
    // The launch data of the open launch is not among them.
    expect(data.documents).toHaveLength(4);
    expect(data.statements.map(({ statement }) => statement)).toContainEqual(
      expect.objectContaining({
        result: {
          score: { scaled: 0.7 },
          response: `I asked [left out], or write ${seeded.person.email}`,
        },
        timestamp: '2026-12-01T10:00:00Z',
      }),
    );
  });

  it('is of this company only', async () => {
    const elsewhere = await seedOrganisation(t.db);
    const outsider = { ...admin, organisationId: elsewhere, id: await seedPerson(t.db, elsewhere) };
    const { outcome, data } = await readAs(outsider, seeded.person.id);
    expect(outcome).toEqual({ ok: false, refused: 'not_found' });
    expect(data).toEqual({});
  });
});

describe('the record of an export', () => {
  it('says who asked, about whom', async () => {
    const before = (await records()).length;
    await readAs(admin, seeded.person.id);
    await readAs({ ...admin, id: seeded.person.id });
    const made = (await records()).slice(before);
    const targetId = seeded.person.id;
    expect(made.map((one) => one.actorId).sort()).toEqual([admin.id, targetId].sort());
    expect(made).toEqual([
      expect.objectContaining({ targetId, targetType: 'person', details: {}, requestId: 'req-1' }),
      expect.objectContaining({ targetId, targetType: 'person', details: {} }),
    ]);
  });

  it('is not made for somebody who may not, and nothing is read for them', async () => {
    const before = (await records()).length;
    let taken = 0;
    const policy = { ...anyone, mayManage: () => false };
    const ask = { actor: admin, policy, personId: seeded.person.id };
    const count = () => void (taken += 1);
    const finish = () => Promise.resolve(count());
    const outcome = await exportPersonData(t.db, ask, { take: count, finish });
    expect([outcome, taken]).toEqual([{ ok: false, refused: 'above_actor' }, 0]);
    expect((await records()).length).toBe(before);
  });

  it('is not made, and no file either, when the right is lost while it is read', async () => {
    const before = (await records()).length;
    let isAllowed = true;
    const policy = { ...anyone, mayAct: () => isAllowed };
    const outcome = await exportPersonData(
      t.db,
      { actor: admin, policy, personId: seeded.person.id },
      { take: () => void (isAllowed = false), finish: () => Promise.resolve() },
    );
    expect(outcome).toEqual({ ok: false, refused: 'not_allowed' });
    expect((await records()).length).toBe(before);
  });

  it('is not made when the file cannot be finished', async () => {
    const before = (await records()).length;
    const finish = () => Promise.reject(new Error('too large'));
    const ask = { actor: admin, policy: anyone, personId: seeded.person.id };
    const made = exportPersonData(t.db, ask, { take: () => undefined, finish });
    await expect(made).rejects.toThrow('too large');
    expect((await records()).length).toBe(before);
  });
});

it('includes a personal connection even after it is gone, and no company changes', async () => {
  const id = await seedPerson(t.db, org, { status: 'active' });
  const actor = { ...admin, id };
  const targetId = randomUUID();
  const details = { provider: 'google_drive' };
  await t.db.transaction(async (tx) => {
    await recordAudit(tx, actor, [
      { action: 'connector.own_connected', targetId, details },
      { action: 'connector.own_disconnected', targetId, details },
      { action: 'connector.connected', targetId: randomUUID(), details },
      { action: 'person.password_changed', targetId: id, details: {} },
      { action: 'person.updated', targetId: admin.id, details: { changed: ['email'] } },
    ]);
    await recordAudit(tx, admin, {
      action: 'connector.own_connected',
      targetId: randomUUID(),
      details,
    });
  });
  const { data } = await readAs(actor);
  expect(data.log.map(({ action }) => action).sort()).toEqual([
    'connector.own_connected',
    'connector.own_disconnected',
    'person.password_changed',
  ]);
  expect(data.log.map(({ by }) => by)).toEqual(['the person', 'the person', 'the person']);
  expect(data.log.find(({ action }) => action === 'connector.own_disconnected')?.details).toEqual(
    details,
  );
});

it('says that own fields were changed, without the ids of the fields', async () => {
  const id = await seedPerson(t.db, org, { status: 'active' });
  const lists = [[randomUUID()], [randomUUID(), randomUUID()]];
  await t.db.transaction((tx) =>
    recordAudit(
      tx,
      admin,
      lists.map((ownFields) => ({
        action: 'person.updated' as const,
        targetId: id,
        details: { changed: ['ownFields' as const], ownFields },
      })),
    ),
  );
  const { data } = await readAs({ ...admin, id });
  const details = { changed: ['ownFields'] };
  expect(data.log.map((record) => record.details)).toEqual([details, details]);
});

it('still has what was picked in a poll before the course was renewed', async () => {
  const picked = async (actor: typeof admin, personId?: string) =>
    (await readAs(actor, personId)).data.poll_answers.map(({ question }) => question).sort();
  const own = { ...admin, id: seeded.person.id };
  const before = [await picked(own), await picked(admin, seeded.person.id)];
  await t.db
    .execute(sql`update attempts set past_item_id = item_id, item_id = null, number = -number
    where id in (select attempt_id from poll_answers)`);
  expect(before.map((questions) => questions.length)).toEqual([2, 1]);
  expect([await picked(own), await picked(admin, seeded.person.id)]).toEqual(before);
});
