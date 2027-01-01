import { sql, type SQL } from 'drizzle-orm';
import {
  fieldNamed,
  groupNamed,
  hasValue,
  isMeantFor,
  type PeopleCondition,
} from './for-people.js';

// How many required lessons are for a learner, as `isForThem` says: meant for them, or started. One
// that is for other people counts neither here nor as done, also where somebody marked it as
// completed by hand: `others` says how many of those there are. Both are found in two ways that give
// the same. Both are parts of the statement in `total`: they read its
// `items` and `done`, and count for the learner `d`.

/** One way to count: what it works out first, where `d` is then read from, and the two counts. */
export interface Counting {
  first: SQL;
  learners: SQL;
  count: SQL;
}

/** Those for some people only, together where the rules are the same: each is asked about once. */
export const LIMITED = sql`
  select rules, count(*) as lessons, array_agg(id) as ids from items
  where rules <> array[null, null]::jsonb[] group by rules`;

const FOR_EVERYONE = sql`(select count(*) from items where rules = array[null, null]::jsonb[])`;

/** How many of these lessons are in that list of the learner. */
const among = (list: SQL, ids: SQL): SQL =>
  sql`(select count(*) from unnest(${list}) own(id) where own.id = any(${ids}))`;

const begunOf = (ids: SQL): SQL => among(sql`d.begun`, ids);

/** Both counts, from the rules with whether the learner meets each. */
const countsIn = (rules: SQL): SQL => sql`
  select ${FOR_EVERYONE} + coalesce(sum(case when r.is_met then r.lessons
      when d.begun && r.ids then ${begunOf(sql`r.ids`)} else 0 end), 0) as "count",
    coalesce(sum(case when not r.is_met and d.marked && r.ids
      then ${among(sql`d.marked`, sql`r.ids`)} else 0 end), 0) as "others"
  from (${rules} offset 0) r`;

/** For one learner, or a few: each rule is asked about each of them. */
export const ONE_BY_ONE: Counting = {
  first: sql``,
  learners: sql`done`,
  count: countsIn(
    sql`select l.lessons, l.ids, ${isMeantFor(sql`l.rules`, sql`d`)} as is_met from limited l`,
  ),
};

const COMPANY = sql`(select organisation_id from items limit 1)`;

type KeysOf<T> = T extends unknown ? keyof T : never;

/** What each kind of condition is about. A new kind has to be added here, or it asks for nothing. */
const ASKED_ABOUT: Readonly<Record<Exclude<KeysOf<PeopleCondition>, 'is'>, SQL>> = {
  group: sql`select named.id as group_id, null::uuid as field_id, null::uuid as choice_id
    ${groupNamed(COMPANY)}`,
  field: sql`select null::uuid as group_id, named.id as field_id, choice.id as choice_id
    ${fieldNamed(COMPANY)}`,
};

// Each condition of any rule once, with a number, and the group or field that is there for it. One
// without a row asks for nothing.
const ASKS = sql`
  select (row_number() over ())::int as n, listed.rule, each_one.*
  from (
    select distinct one.rule from limited
    cross join lateral unnest(limited.rules) held(rules)
    cross join lateral jsonb_array_elements(held.rules->'conditions') one(rule)
  ) listed
  cross join lateral (${sql.join(Object.values(ASKED_ABOUT), sql` union all `)}) each_one`;

/** Who meets each of them: everybody of the company, found once. */
const MEETS = sql`
  select asks.n, member.user_id
  from asks join group_members member on member.group_id = asks.group_id
  union all
  select asks.n, own.user_id
  from asks join person_field_values own
    on own.field_id = asks.field_id and ${hasValue(sql`asks.choice_id`, sql`asks.rule`)}`;

/** The numbers that the first or the second rule of a lesson asks for. */
const asksOf = (place: 1 | 2): SQL => sql`array(
  select asks.n from jsonb_array_elements(limited.rules[${sql.raw(String(place))}]->'conditions') one(rule)
  join asks on asks.rule = one.rule)`;

const RULED = sql`
  select lessons, ids,
    ${asksOf(1)} as own, coalesce(rules[1]->>'match' = 'any', false) as own_any,
    ${asksOf(2)} as above, coalesce(rules[2]->>'match' = 'any', false) as above_any
  from limited`;

// Put together by person in one list, and not joined: without figures Postgres expects one of each,
// and compared every learner with everyone who meets something. A person is in a course once.
const KNOWN = sql`
  select * from (
    select person.*, coalesce(
      array_agg(person.n) filter (where person.n is not null) over (partition by person.user_id),
      '{}') as met
    from (
      select id, user_id, removed_at, shares, finished, begun, marked, seconds,
        last_activity_at, null::int as n from done
      union all
      select null, user_id, null, null, null, null, null, null, null, n from meets
    ) person
  ) everybody where id is not null`;

const isMetBy = (asked: SQL, any: SQL): SQL => sql`(${asked} = '{}'
  or case when ${any} then ${asked} && d.met else ${asked} <@ d.met end)`;

/**
 * For all learners of a course: each condition is asked once for everybody, and a learner is then
 * only compared by number. An author waits for this, also with a rule of its own on every lesson.
 */
export const ALL_TOGETHER: Counting = {
  first: sql`
  asks as materialized (${ASKS}),
  meets as (${MEETS}),
  ruled as materialized (${RULED}),
  known as materialized (${KNOWN}),`,
  learners: sql`known`,
  count: countsIn(sql`
    select ruled.lessons, ruled.ids, ${isMetBy(sql`ruled.own`, sql`ruled.own_any`)}
      and ${isMetBy(sql`ruled.above`, sql`ruled.above_any`)} as is_met from ruled`),
};
