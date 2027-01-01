import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setOpening } from '../../../__tests__/course-item-seeds.js';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { seedGroup, seedMember } from '../../../__tests__/groups.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { copyCourse } from '../../copy/index.js';
import {
  addCourseGroups,
  addCourseGroupSet,
  changeCourseGroup,
  changeCourseGroupSet,
  deleteCourseGroup,
  deleteCourseGroupSet,
  groupSetChoices,
} from '../../groups/index.js';
import { whyNot } from '../../groups/__tests__/world.js';
import { type ItemGroups } from '../../modules/index.js';
import { seedCollection } from './collection-world.js';

const { collectionEntries, courseGroupSetGroups, courseGroupSets, courseItems } = schema;

let t: OpenTestDb;
let org: string;
let all: Awaited<ReturnType<typeof seedCollection>>;
let groups: Record<'north' | 'south', string>;
let setId: string;
type Learner = Awaited<ReturnType<typeof all.join>>;
/** Ada and Bo are in North, Cy in South, and Dee in neither. Each has added their own name. */
let who: Record<'ada' | 'bo' | 'cy' | 'dee', Learner>;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});

const actor = () => unnamed(org);
const person = () => seedPerson(t.db, org, { status: 'active' });
const choose = (mode: ItemGroups['groupMode'], set: string | null = setId) =>
  all.save({}, { groupMode: mode, groupSetId: mode && set });

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  all = await seedCollection(t.db, org);
  const ada = all.first;
  const bo = await all.join(await person());
  const cy = await all.join(await person());
  const dee = await all.join(await person());
  who = { ada, bo, cy, dee };
  const [north, south] = await addCourseGroups(t.db, actor(), all.courseId, [
    { name: 'North', personIds: [ada.mine.userId, bo.mine.userId] },
    { name: 'South', personIds: [cy.mine.userId] },
  ]);
  groups = { north, south };
  const set = { name: 'Classes', groupIds: [north, south] };
  setId = await addCourseGroupSet(t.db, actor(), all.courseId, set);
  for (const [name, learner] of Object.entries(who)) {
    await learner.added(name);
  }
});

/** What each of them reads, in the order of the names. */
const seen = async () => {
  const pages: Record<string, unknown> = {};
  for (const [name, learner] of Object.entries(who)) {
    const words = await learner.words();
    pages[name] = typeof words === 'string' ? words : words.sort().join(' ');
  }
  return pages;
};
const EVERYTHING = 'ada bo cy dee';
const groupsOf = async (learner: Learner) => {
  const found = await learner.list();
  return found.status === 'found' ? found.groups : found.status;
};
const itemNow = async (courseId: string) => {
  const [item] = await t.db.select().from(courseItems).where(eq(courseItems.courseId, courseId));
  return item;
};

describe('a collection that groups fill', () => {
  it('is for everybody together until its author says otherwise', async () => {
    const all = { ada: EVERYTHING, bo: EVERYTHING, cy: EVERYTHING, dee: EVERYTHING };
    expect(await seen()).toEqual(all);
    expect(await groupsOf(who.ada)).toBeUndefined();
  });

  it('shows each group only its own, and somebody without a group only their own', async () => {
    expect(await choose('apart')).toMatchObject({ status: 'saved' });
    expect(await seen()).toEqual({ ada: 'ada bo', bo: 'ada bo', cy: 'cy', dee: 'dee' });
    const north = { id: groups.north, name: 'North', mine: true };
    expect(await groupsOf(who.ada)).toEqual({ mode: 'apart', setId, items: [north] });
    expect(await groupsOf(who.dee)).toEqual({ mode: 'apart', setId, items: [] });
    // Naming a group opens nothing of it.
    expect(await who.ada.list({ groupId: groups.south })).toMatchObject({ page: { items: [] } });
    expect(await who.ada.words('cy')).toEqual([]);
  });

  it('lets groups look at each other, and at one of them', async () => {
    await choose('visible');
    const both = 'ada bo cy';
    expect(await seen()).toEqual({ ada: both, bo: both, cy: both, dee: 'dee' });
    expect(await groupsOf(who.cy)).toEqual({
      mode: 'visible',
      setId,
      items: [
        { id: groups.south, name: 'South', mine: true },
        { id: groups.north, name: 'North', mine: false },
      ],
    });
    expect(await groupsOf(who.dee)).toEqual({ mode: 'visible', setId, items: [] });
    const south = await who.ada.list({ groupId: groups.south });
    expect(south).toMatchObject({ page: { items: [{ writer: { id: who.cy.mine.userId } }] } });
    expect(await who.dee.list({ groupId: groups.south })).toMatchObject({ page: { items: [] } });
  });

  it('keeps from the group what was written for the authors alone', async () => {
    await all.save({ seenBy: 'authors' });
    await who.bo.added('private');
    await choose('apart');
    await who.bo.added('shared');
    const north = 'ada bo shared';
    const theirs = { ada: north, bo: 'ada bo private shared', cy: 'cy', dee: 'dee' };
    expect(await seen()).toEqual(theirs);
    await choose('visible');
    // What was written for North alone stays there.
    expect(await seen()).toMatchObject({ ada: 'ada bo cy shared', cy: 'ada bo cy' });
    const ofNorth = await who.cy.list({ groupId: groups.north });
    expect(ofNorth.status === 'found' && ofNorth.page.items).toHaveLength(2);
  });

  it('goes by the groups somebody is in now, all of them, and loses nothing', async () => {
    await choose('apart');
    const before = await t.db.select().from(collectionEntries);
    const move = (groupId: string, change: object) =>
      changeCourseGroup(t.db, actor(), { courseId: all.courseId, groupId }, change);
    await move(groups.south, { add: [who.ada.mine.userId] });
    expect(await seen()).toEqual({ ada: 'ada bo cy', bo: 'ada bo', cy: 'ada cy', dee: 'dee' });
    await move(groups.north, { remove: [who.ada.mine.userId] });
    expect(await seen()).toEqual({ ada: 'ada cy', bo: 'bo', cy: 'ada cy', dee: 'dee' });
    await choose(null);
    expect(await who.dee.words()).toHaveLength(4);
    expect(await t.db.select().from(collectionEntries)).toEqual(before);
  });

  it('shows whoever may see progress everything', async () => {
    await choose('apart');
    expect((await all.listed())?.sort()).toEqual(['ada', 'bo', 'cy', 'dee']);
  });

  it('says nothing of groups where nobody reads what others add', async () => {
    await all.save({ seenBy: 'authors' }, { groupMode: 'visible', groupSetId: setId });
    expect(await seen()).toEqual({ ada: 'ada', bo: 'bo', cy: 'cy', dee: 'dee' });
    expect(await groupsOf(who.ada)).toBeUndefined();
  });

  it('keeps what waits for approval from the group too', async () => {
    await all.save({ approval: true }, { groupMode: 'apart', groupSetId: setId });
    await who.bo.added('later');
    expect(await who.ada.words('later')).toEqual([]);
    expect(await who.bo.words('later')).toEqual(['later']);
  });
});

describe('what was added for one group alone, once the lesson is opened', () => {
  const place = () => ({ courseId: all.courseId, setId });
  const change = (groupId: string, asked: object) =>
    changeCourseGroup(t.db, actor(), { courseId: all.courseId, groupId }, asked);
  /** Who reads what Bo added, besides Bo. */
  const readers = async (word = 'ours') => {
    const names: string[] = [];
    for (const name of ['ada', 'cy', 'dee'] as const) {
      const words = await who[name].words(word);
      names.push(...(words.length > 0 ? [name] : []));
    }
    expect(await who.bo.words(word)).toEqual([word]);
    expect(await all.listed()).toContain(word);
    return names;
  };

  beforeEach(async () => {
    await choose('apart');
    await who.bo.added('ours');
  });

  it.each([null, 'visible'] as const)('stays with its group: %s', async (mode) => {
    await choose(mode);
    expect(await readers()).toEqual(['ada']);
    await who.bo.added('for all');
    expect(await readers('for all')).toEqual(mode === null ? ['ada', 'cy', 'dee'] : ['ada', 'cy']);
  });

  it('goes by who is in the groups of that set now', async () => {
    await choose(null);
    await change(groups.north, { add: [who.dee.mine.userId], remove: [who.ada.mine.userId] });
    expect(await readers()).toEqual(['dee']);
    const made = [{ name: 'East', personIds: [] }];
    const [east] = await addCourseGroups(t.db, actor(), all.courseId, made);
    await changeCourseGroupSet(t.db, actor(), place(), { groupIds: [groups.south, east] });
    expect(await readers()).toEqual([]);
  });

  it('is for nobody else once the set is deleted, nor in another set', async () => {
    const set = { name: 'Together', groupIds: [groups.north, groups.south] };
    const other = await addCourseGroupSet(t.db, actor(), all.courseId, set);
    await choose('visible', other);
    expect(await readers()).toEqual(['ada']);
    await deleteCourseGroupSet(t.db, actor(), place());
    expect(await readers()).toEqual([]);
    await choose(null);
    expect(await readers()).toEqual([]);
  });

  it('stays so when its writer changes it, and a shared one is for the group once it is', async () => {
    const ours = await who.bo.added('just ours');
    await choose(null);
    const shared = await who.bo.added('for all');
    await who.bo.change(ours, 'ours again');
    await choose('apart');
    await who.bo.change(shared, 'mine now');
    await choose(null);
    expect(await readers('mine now')).toEqual(['ada']);
    expect(await readers('ours again')).toEqual(['ada']);
  });

  it('is what a page promised that was open meanwhile', async () => {
    await choose(null);
    await who.bo.add('late', undefined, { ownGroupIn: setId });
    expect(await readers('late')).toEqual(['ada']);
    await who.bo.add('gone', undefined, { ownGroupIn: null });
    expect(await readers('gone')).toEqual([]);
  });

  it('is only their own for somebody without a group, also where groups look at each other', async () => {
    await choose('visible');
    await who.dee.added('alone');
    await choose(null);
    expect(await who.ada.words('alone')).toEqual([]);
    expect(await who.dee.words('alone')).toEqual(['alone']);
  });
});

describe('what its author chose', () => {
  it('stays when a save does not speak of it, as from a page that is open during an update', async () => {
    await choose('visible');
    await all.save({ entriesNeeded: 3 });
    expect(await itemNow(all.courseId)).toMatchObject({ groupMode: 'visible', groupSetId: setId });
  });

  it('is refused for a set of another course', async () => {
    const other = await seedCourse(t.db, org);
    const empty = ['East', 'West'].map((name) => ({ name, personIds: [] }));
    const groupIds = await addCourseGroups(t.db, actor(), other, empty);
    const theirs = await addCourseGroupSet(t.db, actor(), other, { name: 'Theirs', groupIds });
    expect(await choose('apart', theirs)).toEqual({ status: 'no_such_group_set' });
    expect(await seen()).toMatchObject({ dee: EVERYTHING });
  });

  it('keeps its set from being deleted, until the lesson goes', async () => {
    await choose('apart');
    const place = { courseId: all.courseId, setId };
    const remove = () => whyNot(deleteCourseGroupSet(t.db, actor(), place));
    expect(await remove()).toBe('set_used');
    const itemId = all.items[0];
    await t.db
      .update(courseItems)
      .set({ moduleId: null, removedAt: sql`now()` })
      .where(eq(courseItems.id, itemId));
    expect(await remove()).toBe('done');
    await t.db
      .update(courseItems)
      .set({ moduleId: all.module.id, removedAt: null })
      .where(eq(courseItems.id, itemId));
    // Nothing that was for one group is shown to everyone now.
    expect(await itemNow(all.courseId)).toMatchObject({ groupMode: 'apart', groupSetId: null });
    expect(await seen()).toEqual({ ada: 'ada', bo: 'bo', cy: 'cy', dee: 'dee' });
  });

  it('goes its own way beside whom the lesson opens for', async () => {
    await choose('apart');
    const companyGroup = await seedGroup(t.db, org);
    await seedMember(t.db, {
      organisationId: org,
      groupId: companyGroup,
      userId: who.ada.mine.userId,
    });
    const isIt = eq(courseItems.id, all.items[0]);
    const opensFor = { match: 'all' as const, conditions: [{ group: companyGroup }] };
    await t.db.update(courseItems).set({ opensFor }).where(isIt);
    const outsider = await person();
    await expect(all.join(outsider)).rejects.toThrow('opens_after');
    // Who began keeps the lesson, and still sees only the group of the course.
    expect(await seen()).toMatchObject({ ada: 'ada bo', bo: 'ada bo', cy: 'cy' });
    const place = { courseId: all.courseId, setId };
    expect(await whyNot(deleteCourseGroupSet(t.db, actor(), place))).toBe('set_used');

    await t.db.delete(schema.groups).where(eq(schema.groups.id, companyGroup));
    const late = await all.join(await person());
    expect(await late.words()).toEqual([]);
    expect(await itemNow(all.courseId)).toMatchObject({ groupMode: 'apart', groupSetId: setId });

    const north = { courseId: all.courseId, groupId: groups.north };
    await deleteCourseGroup(t.db, actor(), north);
    expect(await seen()).toEqual({ ada: 'ada', bo: 'bo', cy: 'cy', dee: 'dee' });
  });

  it('holds beside a later opening date, when what is finished stays to read', async () => {
    await choose('apart');
    const finished = await who.bo.added('second');
    const itemId = all.items[0];
    await setOpening(t.db, itemId, { opensAfterDays: 1 });
    expect(await who.bo.words()).toEqual(['second', 'bo', 'ada']);
    expect(await who.bo.change(finished, 'third')).toEqual({ status: 'opens_after' });
    expect(await seen()).toMatchObject({ ada: 'opens_after', cy: 'opens_after' });
  });

  it('comes along in a copy of the course, with the set and nobody in it', async () => {
    await choose('apart');
    const copied = await copyCourse(t.db, actor(), all.courseId);
    if (!copied || !('course' in copied)) {
      throw new Error('not copied');
    }
    const { id } = copied.course;
    const [set] = await t.db.select().from(courseGroupSets).where(eq(courseGroupSets.courseId, id));
    expect(set.name).toBe('Classes');
    const held = eq(courseGroupSetGroups.setId, set.id);
    expect(await t.db.$count(courseGroupSetGroups, held)).toBe(2);
    expect(await itemNow(id)).toMatchObject({ groupMode: 'apart', groupSetId: set.id });
  });
});

describe('the sets an author can choose', () => {
  it('come with how many people of the course are in none of the groups', async () => {
    const key = { organisationId: org, courseId: all.courseId };
    const counted = true;
    expect(await groupSetChoices(t.db, key, { counted })).toEqual([
      { id: setId, name: 'Classes', withoutGroup: 1 },
    ]);
    expect(await groupSetChoices(t.db, key, { counted: false })).toEqual([
      { id: setId, name: 'Classes' },
    ]);
    const organisationId = await seedOrganisation(t.db);
    expect(await groupSetChoices(t.db, { ...key, organisationId }, { counted })).toBeUndefined();
  });
});
