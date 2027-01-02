import { sql, type SQL } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { applyAll, standing } from '../../__tests__/enrolment-rules.js';
import {
  openExplainedDb,
  tooMuch,
  type ExplainedDb,
  type Work,
} from '../../__tests__/explained-db.js';
import { seedGroup, seedManyMembers } from '../../__tests__/groups.js';
import { seedOrganisation, seedUnit } from '../../__tests__/test-db.js';
import { type Database } from '../../sign-in.js';
import { companiesOwedCourses } from '../index.js';

const NOTHING = { enrolled: 0, restored: 0, removed: 0 };
type Kind = 'group' | 'unit' | 'organisation' | 'course';

let t: ExplainedDb;

beforeEach(async () => {
  t = await openExplainedDb();
});

afterEach(async () => {
  await t.close();
});

async function organisationOf(people: number) {
  const org = await seedOrganisation(t.db);
  const [course, first] = [await seedCourse(t.db, org), await seedCourse(t.db, org)];
  const [group, unit] = [await seedGroup(t.db, org), await seedUnit(t.db, org)];
  await seedManyMembers(t.db, org, group, people);
  await t.db.execute(sql`insert into org_unit_members (organisation_id, org_unit_id, user_id)
    select organisation_id, ${unit}::uuid, id from users where organisation_id = ${org}`);
  await t.db.execute(sql`insert into enrolments (organisation_id, course_id, user_id, completed_at)
    select organisation_id, ${first}::uuid, id, now() - interval '100 days'
    from users where organisation_id = ${org}`);
  const rule = (kind: Kind): SQL =>
    sql`insert into enrolment_rules
          (organisation_id, course_id, kind, group_id, org_unit_id, after_course_id)
        values (${org}, ${course}, ${kind}, ${kind === 'group' ? group : null}::uuid,
          ${kind === 'unit' ? unit : null}::uuid, ${kind === 'course' ? first : null}::uuid)`;
  const noRule = sql`delete from enrolment_rules where course_id = ${course}`;
  const everything = sql`select enrolment_rules_apply(${org}, null, null)`;
  const everyone = sql`select enrolment_rules_apply(${org},
    array(select id from users where organisation_id = ${org}), null)`;
  return { org, course, first, group, rule, noRule, everything, everyone };
}

describe('the reading of plans', () => {
  it('sees a join inside a function that compares each with each', async () => {
    await t.db.execute(sql`create function joined() returns bigint language plpgsql
      set enable_hashjoin = off set enable_mergejoin = off as $$
      begin
        return (select count(*) from generate_series(1, 200) a join generate_series(1, 200) b on a = b);
      end $$`);

    expect((await t.workOf(sql`select joined()`)).thrownAway).toBe(200 * 200 - 200);
  });

  it('sees a table that is read again for each row', async () => {
    const again = sql`select (select count(*) from generate_series(1, 200) b where b = a)
      from generate_series(1, 200) a`;

    expect((await t.workOf(again)).thrownAway).toBe(200 * 199);
  });

  it('sees rows looked up one by one in a list', async () => {
    const list = sql`select count(*) from generate_series(1, 200) a
      where a = any (array(select b from generate_series(101, 400) b))`;

    expect((await t.workOf(list)).searchedInAList).toBe(200);
  });
});

// Which plan Postgres takes turns on its statistics, on dead rows and on the exact number of
// people. Told to avoid the joins that are always safe, it takes a nested loop wherever one can be.
describe('applying rules, when Postgres would rather take a nested loop', () => {
  const PEOPLE = 500;

  it.each<Kind>(['group', 'unit', 'organisation', 'course'])(
    'never compares each person with each, for a rule of the kind %s',
    async (kind) => {
      const { org, course, rule, noRule, everything, everyone } = await organisationOf(PEOPLE);
      const withoutIt = sql`update enrolments set removed_at = now() where course_id = ${course}`;
      await t.db.execute(sql`select set_config('enable_hashjoin', 'off', false),
        set_config('enable_mergejoin', 'off', false)`);
      const work: Record<string, Work> = {};

      work.enrolled = await t.workOf(rule(kind));
      work.checked = await t.workOf(everything);
      work.checkedByPerson = await t.workOf(everyone);
      work.removed = await t.workOf(noRule);
      expect(await standing(t.db, course)).toEqual([]);
      work.back = await t.workOf(rule(kind));
      expect(await standing(t.db, course)).toHaveLength(PEOPLE);
      await t.db.execute(withoutIt);
      work.allBack = await t.workOf(everything);
      await t.db.execute(withoutIt);
      work.backByPerson = await t.workOf(everyone);

      expect(await applyAll(t.db, org)).toEqual(NOTHING);
      expect(await standing(t.db, course)).toHaveLength(PEOPLE);
      expect(tooMuch(work, PEOPLE)).toEqual([]);
    },
  );
});

// Postgres guesses how many people there are from how wide their rows are. Two more columns were
// once enough to make it take that loop.
describe('applying rules, with more columns about people', () => {
  const PEOPLE = 500;

  it('never compares each person with each', async () => {
    await t.db.execute(sql`alter table users add column one_more text, add column another text`);
    const { course, rule, noRule } = await organisationOf(PEOPLE);
    await t.db.execute(sql`select set_config('enable_hashjoin', 'off', false),
      set_config('enable_mergejoin', 'off', false)`);
    const work: Record<string, Work> = {};

    work.enrolled = await t.workOf(rule('group'));
    work.removed = await t.workOf(noRule);
    work.back = await t.workOf(rule('group'));

    expect(await standing(t.db, course)).toHaveLength(PEOPLE);
    expect(tooMuch(work, PEOPLE)).toEqual([]);
  });
});

// Each of these once made an apply take the better part of a minute.
describe('applying rules to thousands of people, when Postgres last looked', () => {
  const PEOPLE = 6000;
  const analyse = () => t.db.execute(sql`analyze`);

  it('at one person with a course: all get it, lose it and get it back', async () => {
    await t.db.execute((await organisationOf(1)).rule('group'));
    await analyse();
    const { course, rule, noRule } = await organisationOf(PEOPLE);
    const work: Record<string, Work> = {};

    work.enrolled = await t.workOf(rule('group'));
    work.removed = await t.workOf(noRule);
    expect(await standing(t.db, course)).toEqual([]);
    work.back = await t.workOf(rule('group'));

    expect(await standing(t.db, course)).toHaveLength(PEOPLE);
    expect(tooMuch(work, PEOPLE)).toEqual([]);
  });

  it('at one person who finished: all who finished keep it, and nothing is left to do', async () => {
    await t.db.execute((await organisationOf(1)).rule('group'));
    await analyse();
    const { org, course, rule, noRule, everything } = await organisationOf(PEOPLE);
    await t.db.execute(rule('group'));
    await t.db.execute(sql`update enrolments set completed_at = now() where course_id = ${course}`);
    const work: Record<string, Work> = {};

    work.kept = await t.workOf(noRule);
    work.checked = await t.workOf(everything);

    expect(await applyAll(t.db, org)).toEqual(NOTHING);
    expect(await standing(t.db, course)).toHaveLength(PEOPLE);
    expect(tooMuch(work, PEOPLE)).toEqual([]);
  });

  it('at a few people without a rule: a second rule keeps all, and nothing is left to do', async () => {
    await organisationOf(5);
    await analyse();
    const { org, course, group, rule, everything } = await organisationOf(PEOPLE);
    const work: Record<string, Work> = {};

    work.enrolled = await t.workOf(rule('group'));
    work.enrolledTwice = await t.workOf(rule('unit'));
    work.kept = await t.workOf(sql`delete from group_members where group_id = ${group}`);
    work.checked = await t.workOf(everything);

    expect(await applyAll(t.db, org)).toEqual(NOTHING);
    expect(await standing(t.db, course)).toHaveLength(PEOPLE);
    expect(tooMuch(work, PEOPLE)).toEqual([]);
  });

  it('when nobody had the course: all get it back and lose it again', async () => {
    const { course, rule, noRule } = await organisationOf(PEOPLE);
    await t.db.execute(rule('organisation'));
    await t.db.execute(noRule);
    await analyse();
    const work: Record<string, Work> = {};

    work.back = await t.workOf(rule('organisation'));
    expect(await standing(t.db, course)).toHaveLength(PEOPLE);
    work.removed = await t.workOf(noRule);

    expect(await standing(t.db, course)).toEqual([]);
    expect(tooMuch(work, PEOPLE)).toEqual([]);
  });
});

describe('looking for people who were not given the next course', () => {
  const PEOPLE = 6000;
  const FEW = 20;

  it('reads those who finished lately, not everyone who ever did', async () => {
    const { org, course, first, rule } = await organisationOf(PEOPLE);
    await t.db.execute(rule('course'));
    await t.db.execute(sql`update enrolments set completed_at = now() where course_id = ${first}
      and user_id in (select id from users where organisation_id = ${org} order by id limit ${FEW})`);
    await t.db.execute(sql`analyze`);
    const asked: SQL[] = [];
    const spy = { execute: (query: SQL) => (asked.push(query), t.db.execute(query)) };

    expect(await companiesOwedCourses(spy as unknown as Database, { all: false })).toEqual([]);

    const { thrownAway } = await t.workOf(asked[0]);
    expect(thrownAway).toBeLessThanOrEqual(FEW * 4);
    expect(await standing(t.db, course)).toHaveLength(PEOPLE);
  });
});

// Whether a company has any due date is asked at every change of one person.
describe('looking for due dates, before one person is changed', () => {
  const PEOPLE = 500;
  const RULES = 60;

  const giveManyRules = (org: string, group: string) =>
    t.db.execute(sql`with made as (
        insert into courses (organisation_id, title)
        select ${org}, 'Course ' || n from generate_series(1, ${RULES}) n returning id)
      insert into enrolment_rules (organisation_id, course_id, kind, group_id)
      select ${org}, id, 'group', ${group} from made`);
  const withDueDate = (org: string, course: string) =>
    sql`insert into enrolment_rules (organisation_id, course_id, kind, due_days)
        values (${org}, ${course}, 'organisation', 14)`;
  const oneOf = (org: string) => sql`select enrolment_rules_apply(${org},
    array(select id from users where organisation_id = ${org} order by id limit 1), null)`;

  it('does not read who is covered once for each rule', async () => {
    const { org, course, group } = await organisationOf(PEOPLE);
    await giveManyRules(org, group);
    await t.db.execute(withDueDate(org, course));
    await t.db.execute(sql`analyze`);

    expect(tooMuch({ one: await t.workOf(oneOf(org)) }, PEOPLE)).toEqual([]);
  });

  it('does not read those of another company either, when there is no due date', async () => {
    const other = await organisationOf(PEOPLE);
    await t.db.execute(withDueDate(other.org, other.course));
    const { org, group } = await organisationOf(1);
    await giveManyRules(org, group);
    await t.db.execute(sql`analyze`);

    expect(tooMuch({ one: await t.workOf(oneOf(org)) }, PEOPLE)).toEqual([]);
  });
});
