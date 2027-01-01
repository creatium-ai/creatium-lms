import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CollectionEntries,
  CollectionEntry,
  CourseEntries,
  CourseGroupMade,
  CourseModules,
  ErrorBody,
  GroupSetChoices,
  ItemLaunchResponse,
  MyOutline,
  type Role,
} from '@open-lms/contracts';
import { MAX_ENTRIES_EACH, schema } from '@open-lms/db';
import {
  COLLECTION_FORM,
  collectionItem,
  ENTRY_FIELDS,
  seedCourse,
  seedItem,
  seedModule,
  seedUnit,
} from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const EMPTY = { kind: null, contentUrl: null, completionRule: null, hasModules: true };

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
});
afterAll(async () => {
  await w.close();
});

const codeOf = (res: { status: number; body: unknown }) => [
  res.status,
  ErrorBody.parse(res.body).error.code,
];
const written = (word = 'Onboarding', more: Record<string, string> = {}) => ({
  id: randomUUID(),
  answers: { [ENTRY_FIELDS.name]: word, ...more },
});

/** A course with one collection, and how somebody joins it. */
async function collection(settings?: Parameters<typeof collectionItem>[0], published = true) {
  const courseId = await seedCourse(w.db, w.org, { ...EMPTY, published });
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const itemId = await seedItem(w.db, module, 0, collectionItem(settings));
  const join = async (who: Actor) => {
    await w.db
      .insert(schema.enrolments)
      .values({ organisationId: w.org, userId: who.id, courseId });
    const launched = await who.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
    const { attempt, content } = ItemLaunchResponse.parse(launched.body);
    return { who, content, mine: `/me/attempts/${attempt.attemptId}/entries` };
  };
  return { courseId, itemId, entries: `/courses/${courseId}/entries`, join };
}

const read = async (who: Actor, path: string) =>
  CollectionEntries.parse((await who.call('get', path)).body);

describe('a collection for the people of a course', () => {
  it('shows the form without a field that was taken out, and what everyone added', async () => {
    const { courseId, join } = await collection();
    const one = await join(await w.actor());
    const two = await join(await w.actor());
    const fields = COLLECTION_FORM.fields.slice(0, 2);
    expect(one.content).toEqual({ kind: 'collection', ...COLLECTION_FORM, fields });

    const link = 'https://example.test/more';
    const sent = written('Onboarding', { [ENTRY_FIELDS.link]: link });
    const added = CollectionEntry.parse((await one.who.call('post', one.mine, sent)).body);
    const values = added.answers.map(({ label, value }) => [label, value]);
    expect(values).toEqual([
      ['Word', 'Onboarding'],
      ['Read more', link],
    ]);
    expect(added.mine).toBe(true);
    await one.who.call('post', one.mine, written('Roadmap'));

    const theirs = await read(two.who, two.mine);
    expect(theirs.items.map(({ answers, mine }) => [answers[0].value, mine])).toEqual([
      ['Roadmap', undefined],
      ['Onboarding', undefined],
    ]);
    expect(theirs.counted).toBe(0);
    expect(JSON.stringify(theirs)).not.toContain('@');
    const outline = await one.who.call('get', `/me/courses/${courseId}/outline`);
    expect(MyOutline.parse(outline.body).state).toBe('completed');
  });

  it('lets people change and remove only what is theirs', async () => {
    const { join } = await collection();
    const one = await join(await w.actor());
    const two = await join(await w.actor());
    const sent = await one.who.call('post', one.mine, written());
    const { id, changedAt: was } = CollectionEntry.parse(sent.body);
    const change = { was, answers: written('Changed').answers };
    expect(codeOf(await two.who.call('put', `${two.mine}/${id}`, change))).toEqual([
      404,
      'not_found',
    ]);
    expect(codeOf(await two.who.call('delete', `${two.mine}/${id}`))).toEqual([404, 'not_found']);
    expect(codeOf(await two.who.call('get', one.mine))).toEqual([404, 'not_found']);

    const changed = await one.who.call('put', `${one.mine}/${id}`, change);
    expect(CollectionEntry.parse(changed.body).answers[0].value).toBe('Changed');
    const late = { ...change, was: '2026-01-01T00:00:00.000Z' };
    expect(codeOf(await one.who.call('put', `${one.mine}/${id}`, late))).toEqual([409, 'conflict']);
    expect((await one.who.call('delete', `${one.mine}/${id}`)).status).toBe(204);
    expect((await read(one.who, one.mine)).items).toEqual([]);
  });

  it.each([
    ['nothing in a field that has to be filled in', { [ENTRY_FIELDS.link]: 'https://a.test/' }],
    ['a script for a link', written('A', { [ENTRY_FIELDS.link]: 'javascript:alert(1)' }).answers],
    ['a field that was taken out', written('A', { [ENTRY_FIELDS.gone]: 'B' }).answers],
  ])('refuses %s', async (_what, answers) => {
    const { join } = await collection();
    const { who, mine } = await join(await w.actor());
    const res = await who.call('post', mine, { id: randomUUID(), answers });
    expect(codeOf(res)).toEqual([409, 'conflict']);
    expect((await read(who, mine)).items).toEqual([]);
  });

  it('keeps what was written for the authors alone, and says so to its writer and the authors', async () => {
    const { itemId, entries, join } = await collection({ seenBy: 'authors' });
    const one = await join(await w.actor());
    const two = await join(await w.actor());
    await one.who.call('post', one.mine, written());
    expect((await read(one.who, one.mine)).items[0]).not.toHaveProperty('onlyAuthors');
    await w.db
      .update(schema.courseItems)
      .set({ collection: collectionItem().collection })
      .where(eq(schema.courseItems.id, itemId));
    await one.who.call('post', one.mine, { ...written('Said private'), seenBy: 'authors' });
    await one.who.call('post', one.mine, written('Shared'));
    const own = (await read(one.who, one.mine)).items;
    expect(own.map(({ onlyAuthors }) => onlyAuthors)).toEqual([undefined, true, true]);
    const theirs = (await read(two.who, two.mine)).items;
    expect(theirs.map(({ answers }) => answers[0].value)).toEqual(['Shared']);
    const all = CourseEntries.parse((await admin.call('get', entries)).body).items;
    expect(all.map(({ onlyAuthors }) => onlyAuthors)).toEqual([undefined, true, true]);
  });

  it('names the limit to who has as many entries as they can', async () => {
    const { join } = await collection();
    const { who, mine } = await join(await w.actor());
    await who.call('post', mine, written());
    const [{ attemptId, answers }] = await w.db
      .select()
      .from(schema.collectionEntries)
      .where(eq(schema.collectionEntries.attemptId, mine.split('/')[3]));
    await w.db.insert(schema.collectionEntries).values(
      Array.from({ length: MAX_ENTRIES_EACH - 1 }, () => ({
        ...{ id: randomUUID(), organisationId: w.org, attemptId, answers },
        approvedAt: new Date(),
      })),
    );
    const res = await who.call('post', mine, written('One more'));
    expect(codeOf(res)).toEqual([409, 'conflict']);
    expect(ErrorBody.parse(res.body).error.details).toMatchObject([{ path: 'entries' }]);
  });

  it('cannot be completed by the learner alone', async () => {
    const { join } = await collection();
    const { who, mine } = await join(await w.actor());
    const res = await who.call('post', mine.replace('/entries', '/complete'));
    expect(codeOf(res)).toEqual([409, 'conflict']);
  });
});

describe('a collection that groups fill', () => {
  /** A set of two groups, with these people in the first one. */
  const setOf = async (courseId: string, personIds: string[]) => {
    const at = `/courses/${courseId}`;
    const made = async (path: string, body: object) =>
      CourseGroupMade.parse((await admin.call('post', `${at}/${path}`, body)).body).id;
    const north = await made('groups', { name: 'North', personIds });
    const south = await made('groups', { name: 'South', personIds: [] });
    const set = await made('group-sets', { name: 'Classes', groupIds: [north, south] });
    return { at, north, set };
  };
  const save = async (at: string, groups?: object | null) => {
    const { revision, modules } = CourseModules.parse(
      (await admin.call('get', `${at}/modules`)).body,
    );
    const content = { kind: 'collection', ...COLLECTION_FORM, groups };
    const [{ id, title, items }] = modules;
    const sent = [{ id, title, items: items.map((item) => ({ ...pick(item), content })) }];
    const res = await admin.call('put', `${at}/modules`, { revision, modules: sent });
    if (res.status !== 200) {
      return codeOf(res);
    }
    return CourseModules.parse(res.body).modules[0].items[0].content;
  };
  const pick = ({ id, title }: { id: string; title: string }) => ({ id, title });

  it('keeps people apart, tells each their group, and the author the set', async () => {
    const { courseId, itemId, join } = await collection();
    const [one, two] = [await join(await w.actor()), await join(await w.actor())];
    await one.who.call('post', one.mine, written('Ours'));
    const { at, north, set } = await setOf(courseId, [one.who.id]);
    const choices = await admin.call('get', `${at}/group-sets`);
    expect(choices.body).toEqual({ items: [{ id: set, name: 'Classes', withoutGroup: 1 }] });

    const groups = { mode: 'apart', setId: set };
    expect(await save(at, groups)).toMatchObject({ groups });
    expect((await read(two.who, two.mine)).items).toEqual([]);
    expect(await read(one.who, one.mine)).toMatchObject({
      items: [{ mine: true }],
      groups: { mode: 'apart', setId: set, items: [{ id: north, name: 'North', mine: true }] },
    });
    // What an older page sends says nothing of groups, and a learner is not told of the set.
    expect(await save(at)).toMatchObject({ groups });
    const launched = await two.who.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
    expect(ItemLaunchResponse.parse(launched.body).content).not.toHaveProperty('groups');

    const used = await admin.call('delete', `${at}/group-sets/${set}`);
    expect(codeOf(used)).toEqual([409, 'conflict']);
    expect(await save(at, null)).not.toHaveProperty('groups');
    expect((await read(two.who, two.mine)).items).toHaveLength(1);
    expect((await admin.call('delete', `${at}/group-sets/${set}`)).status).toBe(204);
  });

  it('says how many have no group only to who sees how everyone is doing', async () => {
    const { courseId, join } = await collection();
    await join(await w.actor());
    const { at, set } = await setOf(courseId, []);
    const plain = { id: set, name: 'Classes' };
    const told = async (roles: Role[]) =>
      GroupSetChoices.parse((await (await w.actor(roles)).call('get', `${at}/group-sets`)).body);
    expect(await told(['author'])).toEqual({ items: [plain] });
    expect(await told(['author', 'auditor'])).toEqual({ items: [plain] });
    expect(await told(['author', 'manager'])).toEqual({ items: [{ ...plain, withoutGroup: 1 }] });
  });

  it('keeps for the group what a page said no other group reads', async () => {
    const { courseId, join } = await collection();
    const [one, two] = [await join(await w.actor()), await join(await w.actor())];
    const { at, north, set } = await setOf(courseId, [one.who.id]);
    await save(at, { mode: 'apart', setId: set });
    await one.who.call('post', one.mine, written('Before'));
    await save(at, null);
    await one.who.call('post', one.mine, { ...written('Meanwhile'), ownGroupIn: set });
    const sent = await one.who.call('post', one.mine, written('After'));
    const words = async ({ who, mine }: typeof one) =>
      (await read(who, mine)).items.map(({ answers }) => answers[0].value);
    expect(await words(two)).toEqual(['After']);
    const { id, changedAt: was } = CollectionEntry.parse(sent.body);
    const change = { was, answers: written('Changed').answers, ownGroupIn: set };
    expect((await one.who.call('put', `${one.mine}/${id}`, change)).status).toBe(200);
    expect(await words(two)).toEqual([]);
    expect(await words(one)).toEqual(['Changed', 'Meanwhile', 'Before']);
    await one.who.call('post', one.mine, written('For all'));
    const marks = (await read(one.who, one.mine)).items.map(({ ownGroup }) => ownGroup);
    expect(marks).toEqual([undefined, true, true, true]);
    // Whoever reads it in the same group is not told.
    const third = await join(await w.actor());
    await admin.call('patch', `${at}/groups/${north}`, { add: [third.who.id] });
    const theirs = (await read(third.who, third.mine)).items;
    expect(theirs).toHaveLength(4);
    expect(JSON.stringify(theirs)).not.toContain('ownGroup');
  });

  it('is only for a set of its own course', async () => {
    const [one, other] = [await collection(), await collection()];
    const { set } = await setOf(other.courseId, []);
    const refused = await save(`/courses/${one.courseId}`, { mode: 'visible', setId: set });
    expect(refused).toEqual([409, 'conflict']);
  });
});

describe('the author side of a collection', () => {
  it('lets in what waits, which completes the lesson', async () => {
    const { courseId, entries, join } = await collection({ approval: true, entriesNeeded: 1 });
    const one = await join(await w.actor());
    const two = await join(await w.actor());
    const sent = await one.who.call('post', one.mine, written());
    const { id, changedAt: was, waiting } = CollectionEntry.parse(sent.body);
    expect(waiting).toBe(true);
    expect((await read(two.who, two.mine)).items).toEqual([]);
    const list = async (show: string) =>
      CourseEntries.parse((await admin.call('get', `${entries}?show=${show}`)).body).items;
    expect(await list('waiting')).toMatchObject([{ id, lesson: { title: 'Words we use' } }]);
    const late = { was: '2026-01-01T00:00:00.000Z' };
    expect(codeOf(await admin.call('post', `${entries}/${id}/approve`, late))).toEqual([
      409,
      'conflict',
    ]);
    expect((await admin.call('post', `${entries}/${id}/approve`, { was })).status).toBe(200);
    expect(await list('waiting')).toEqual([]);
    expect((await read(two.who, two.mine)).items).toMatchObject([{ id }]);
    const outline = await one.who.call('get', `/me/courses/${courseId}/outline`);
    expect(MyOutline.parse(outline.body).state).toBe('completed');
  });

  it('removes any entry, and nobody else does', async () => {
    const { entries, join } = await collection();
    const one = await join(await w.actor(['manager']));
    const sent = await one.who.call('post', one.mine, written());
    const { id } = CollectionEntry.parse(sent.body);
    expect(codeOf(await one.who.call('get', entries))).toEqual([403, 'forbidden']);
    expect(codeOf(await one.who.call('delete', `${entries}/${id}`))).toEqual([403, 'forbidden']);
    expect((await admin.call('delete', `${entries}/${id}`)).status).toBe(204);
    expect(codeOf(await admin.call('delete', `${entries}/${id}`))).toEqual([404, 'not_found']);
    expect((await read(one.who, one.mine)).items).toEqual([]);
  });

  it('is for nobody who works on courses without seeing how everyone is doing', async () => {
    const { entries, join } = await collection({ approval: true });
    const one = await join(await w.actor());
    const sent = await one.who.call('post', one.mine, written());
    const { id, changedAt: was } = CollectionEntry.parse(sent.body);
    const lead = await w.actor(['author']);
    const orgUnitId = await seedUnit(w.db, w.org);
    await w.db
      .insert(schema.roleAssignments)
      .values({ organisationId: w.org, userId: lead.id, orgUnitId, role: 'manager' });
    for (const who of [await w.actor(['author']), lead]) {
      const answers = [
        await who.call('get', `${entries}?show=waiting`),
        await who.call('post', `${entries}/${id}/approve`, { was }),
        await who.call('delete', `${entries}/${id}`),
      ];
      expect(answers.map(codeOf)).toEqual(answers.map(() => [403, 'forbidden']));
      expect(JSON.stringify(answers.map(({ body }) => body))).not.toContain('Onboarding');
    }
    expect((await read(one.who, one.mine)).items).toMatchObject([{ id, waiting: true }]);
    const both = await w.actor(['author', 'manager']);
    expect((await both.call('post', `${entries}/${id}/approve`, { was })).status).toBe(200);
  });

  it('is only read by an auditor who also works on courses', async () => {
    const { entries, join } = await collection({ approval: true });
    const one = await join(await w.actor());
    const sent = await one.who.call('post', one.mine, written());
    const { id, changedAt: was } = CollectionEntry.parse(sent.body);
    const pageFor = async (who: Actor) =>
      CourseEntries.parse((await who.call('get', `${entries}?show=waiting`)).body);
    const auditor = await w.actor(['author', 'auditor']);
    expect(await pageFor(auditor)).toMatchObject({ items: [{ id }], canChange: false });
    expect((await pageFor(admin)).canChange).toBe(true);
    const answers = [
      await auditor.call('post', `${entries}/${id}/approve`, { was }),
      await auditor.call('delete', `${entries}/${id}`),
    ];
    expect(answers.map(codeOf)).toEqual(answers.map(() => [403, 'forbidden']));
    const both = await w.actor(['author', 'manager', 'auditor']);
    expect((await pageFor(both)).canChange).toBe(true);
    expect((await both.call('delete', `${entries}/${id}`)).status).toBe(204);
  });

  it('completes the course of who has enough once fewer entries are needed', async () => {
    const { courseId, itemId, join } = await collection();
    const one = await join(await w.actor());
    await one.who.call('post', one.mine, written());
    const path = `/courses/${courseId}/modules`;
    const { revision, modules } = CourseModules.parse((await admin.call('get', path)).body);
    const content = { kind: 'collection', ...COLLECTION_FORM, entriesNeeded: 1 };
    const items = [{ id: itemId, title: 'Words', content }];
    const sent = { revision, modules: [{ id: modules[0].id, title: modules[0].title, items }] };
    expect((await admin.call('put', path, sent)).status).toBe(200);
    const outline = await one.who.call('get', `/me/courses/${courseId}/outline`);
    expect(MyOutline.parse(outline.body).state).toBe('completed');
  });

  it('keeps a form as it was sent, with the field that was taken out', async () => {
    const { courseId, itemId } = await collection(undefined, false);
    const path = `/courses/${courseId}/modules`;
    const { revision, modules } = CourseModules.parse((await admin.call('get', path)).body);
    const form = { kind: 'collection', ...COLLECTION_FORM };
    expect(modules[0].items[0].content).toEqual(form);
    const content = { ...form, seenBy: 'authors', entriesNeeded: 5 };
    const items = [{ id: itemId, title: 'Words', content }];
    const saved = await admin.call('put', path, {
      revision,
      modules: [{ id: modules[0].id, title: modules[0].title, items }],
    });
    expect(CourseModules.parse(saved.body).modules[0].items[0].content).toEqual(content);
  });
});
