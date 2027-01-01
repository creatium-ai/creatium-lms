import { sql, type SQL } from 'drizzle-orm';

/** Who is in a group, or has this in a field of the company's own: a choice by its id, or text. */
export type PeopleCondition = { group: string } | { field: string; is: string };

/** Whom a lesson or a module opens for: who meets all of these, or one of them. */
export interface OpensFor {
  match: 'all' | 'any';
  conditions: PeopleCondition[];
}

// A group, a field or a choice that is gone gives no row: it asks for nothing, so that nobody is
// kept out by it. So does a field of a kind that cannot be asked about. What a rule does not name is
// not looked for, and the id of a group is read once and not for every group: this is asked for each
// learner of a course.

/** The group `named` that one condition, read as `rule`, is about. */
export const groupNamed = (company: SQL): SQL => sql`from groups named
  where rule->>'group' is not null and named.id = (select (rule->>'group')::uuid)
    and named.organisation_id = ${company}`;

/** The field `named` that it is about, with its `choice`. */
export const fieldNamed = (company: SQL): SQL => sql`from own_fields named
  left join own_field_options choice on choice.field_id = named.id
    and choice.id::text = lower(rule->>'is')
  where rule->>'field' is not null and named.id = (rule->>'field')::uuid
    and named.about = 'person' and named.organisation_id = ${company}
    and (named.kind = 'text' or choice.id is not null)`;

/** Whether what a person has in that field, read as `own`, is what it asks for. */
export const hasValue = (choiceId: SQL, rule: SQL): SQL =>
  sql`(own.option_id = ${choiceId} or lower(own.text_value) = lower(${rule}->>'is'))`;

const asked = (enrolment: SQL): SQL => sql`
  select exists (select 1 from group_members member
    where member.group_id = named.id and member.user_id = ${enrolment}.user_id) as met
  ${groupNamed(sql`${enrolment}.organisation_id`)}
  union all
  select exists (select 1 from person_field_values own
    where own.field_id = named.id and own.user_id = ${enrolment}.user_id
      and ${hasValue(sql`choice.id`, sql`rule`)})
  ${fieldNamed(sql`${enrolment}.organisation_id`)}`;

/** Whether one rule, read as `held.rules`, lets this learner in. */
const isMet = (enrolment: SQL): SQL => sql`coalesce((
  select case when held.rules->>'match' = 'any' then bool_or(each_one.met)
    else bool_and(each_one.met) end
  from jsonb_array_elements(held.rules->'conditions') listed(rule)
  cross join lateral (${asked(enrolment)}) each_one), true)`;

/** Whether a lesson with these rules, its own and its module's, is meant for this learner. */
export const isMeantFor = (rules: SQL, enrolment: SQL): SQL => sql`not exists (
  select 1 from unnest(${rules}) held(rules)
  where held.rules is not null and not ${isMet(enrolment)})`;

/** The rules of a lesson, as `isMeantFor` takes them. */
export const rulesOn = (item: SQL): SQL => sql`array[${item}.opens_for, (select holding.opens_for
  from course_modules holding where holding.id = ${item}.module_id)]`;

/**
 * Whether a lesson is for a learner: its own people and those of its module include them, or they
 * have started it. Who leaves a group keeps what they began. Without an enrolment somebody looks at
 * the course as its author, and sees all of it.
 *
 * The two rules are read as one list, so that the statement has `isMet` once. Postgres takes longer
 * to plan it than to run it, and a launch asks this of every lesson three times.
 */
export const isForThem = (item: SQL, enrolment: SQL): SQL => sql`(${enrolment}.id is null
  or ${isMeantFor(rulesOn(item), enrolment)}
  or exists (select 1 from attempts kept
    where kept.enrolment_id = ${enrolment}.id and kept.item_id = ${item}.id))`;

/** All that a learner is told. Never who it is for. */
export const FOR_OTHERS = 'Opens for some people';
