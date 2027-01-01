import { sql, type SQL } from 'drizzle-orm';

/** Who is in a group, or has this in a field of the company's own: a choice by its id, or text. */
export type PeopleCondition = { group: string } | { field: string; is: string };

/** Whom a lesson or a module opens for: who meets all of these, or one of them. */
export interface OpensFor {
  match: 'all' | 'any';
  conditions: PeopleCondition[];
}

// A group, a field or a choice that is gone gives no row: it asks for nothing, so that nobody is
// kept out by it. So does a field of a kind that cannot be asked about.
const asked = (enrolment: SQL): SQL => sql`
  select exists (select 1 from group_members member
    where member.group_id = named.id and member.user_id = ${enrolment}.user_id) as met
  from groups named
  where named.id = (rule->>'group')::uuid and named.organisation_id = ${enrolment}.organisation_id
  union all
  select exists (select 1 from person_field_values own
    where own.field_id = named.id and own.user_id = ${enrolment}.user_id
      and (own.option_id = choice.id or lower(own.text_value) = lower(rule->>'is')))
  from own_fields named
  left join own_field_options choice on choice.field_id = named.id
    and choice.id::text = lower(rule->>'is')
  where named.id = (rule->>'field')::uuid and named.about = 'person'
    and named.organisation_id = ${enrolment}.organisation_id
    and (named.kind = 'text' or choice.id is not null)`;

/** Whether a lesson or a module itself is for this learner. It is for everyone without a rule. */
const isMeant = (row: SQL, enrolment: SQL): SQL => sql`(${row}.opens_for is null or coalesce((
  select case when ${row}.opens_for->>'match' = 'any' then bool_or(each_one.met)
    else bool_and(each_one.met) end
  from jsonb_array_elements(${row}.opens_for->'conditions') listed(rule)
  cross join lateral (${asked(enrolment)}) each_one), true))`;

/**
 * Whether a lesson is for a learner: its own people and those of its module include them, or they
 * have started it. Who leaves a group keeps what they began. Without an enrolment somebody looks at
 * the course as its author, and sees all of it.
 */
export const isForThem = (item: SQL, enrolment: SQL): SQL => sql`(${enrolment}.id is null
  or (${isMeant(item, enrolment)} and not exists (select 1 from course_modules holding
    where holding.id = ${item}.module_id and not ${isMeant(sql`holding`, enrolment)}))
  or exists (select 1 from attempts kept
    where kept.enrolment_id = ${enrolment}.id and kept.item_id = ${item}.id))`;

/** All that a learner is told. Never who it is for. */
export const FOR_OTHERS = 'Opens for some people';
