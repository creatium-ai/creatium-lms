import { sql, type SQL } from 'drizzle-orm';
import { isForThem } from './for-people.js';
import { markedLesson } from './marked.js';
import { isRequired, isShown } from './shown.js';
import { isOver, percentOf, SCORED_KINDS } from './score.js';

/** What a lesson or a module waits for: a lesson to be done or scored in, or a whole module. */
export type OpeningCondition = { lesson: string; percent?: number } | { module: string };

/** All of these, or one of them. It names only what is in the same course. */
export interface OpensWhen {
  match: 'all' | 'any';
  conditions: OpeningCondition[];
}

/** One condition that is not met yet. */
export interface Unmet {
  title: string;
  isModule: boolean;
  percent: number | null;
  /** The lessons that are left to do for it. */
  ids: string[];
}

/** What one of the two asks for that still keeps a lesson closed: the lesson itself or its module. */
export interface Waits {
  match: OpensWhen['match'];
  unmet: Unmet[];
}

// By the learner, or marked as completed for them.
const doneBy = (enrolment: SQL, item: SQL): SQL => sql`(exists (select 1 from attempts done
  where done.enrolment_id = ${enrolment}.id and done.item_id = ${item}.id
    and done.completed_at is not null) or ${markedLesson(sql`${enrolment}.id`, sql`${item}.id`)})`;

// A lesson of questions is never scored again once it is passed, so no more than its own pass mark is
// asked for.
const percentAsked = sql`least((rule->>'percent')::int,
  case when wanted.kind = 'questions' then (wanted.question_set->>'passPercent')::int end)`;

// A lesson learners do not see, that is for other people, or that gives no score any more, asks for
// nothing. They could never do it, so it must not keep them out.
const lessonAsked = (item: SQL, enrolment: SQL): SQL => sql`
  select wanted.title, false as is_module, ${percentAsked} as percent,
    jsonb_build_array(wanted.id) as ids,
    case when rule->>'percent' is null then ${doneBy(enrolment, sql`wanted`)}
      else coalesce(${percentOf(sql`wanted`, enrolment)} >= ${percentAsked}, false)
        or ${isOver(sql`wanted`, enrolment)}
    end as met
  from course_items wanted
  where wanted.id = (rule->>'lesson')::uuid and wanted.course_id = ${item}.course_id
    and ${isShown(sql`wanted`)} and ${isForThem(sql`wanted`, enrolment)}
    and (rule->>'percent' is null or wanted.kind in ${SCORED_KINDS})`;

// Done when its required lessons for this learner are. Without any it asks for nothing.
// Asked first whether it names a module, or every lesson of the course is read for nothing.
const moduleAsked = (item: SQL, enrolment: SQL): SQL => sql`
  select min(part.title), true, null::int,
    coalesce(jsonb_agg(wanted.id order by wanted.position)
      filter (where not ${doneBy(enrolment, sql`wanted`)}), '[]'),
    bool_and(${doneBy(enrolment, sql`wanted`)})
  from course_modules part
  join course_items wanted on wanted.module_id = part.id and ${isRequired(sql`wanted`)}
    and ${isForThem(sql`wanted`, enrolment)}
  where rule->>'module' is not null and part.id = (rule->>'module')::uuid
    and part.course_id = ${item}.course_id
  group by part.id`;

/**
 * What still keeps a lesson closed for a learner because of other lessons: a list of `Waits`, null
 * when nothing does. What they started once stays open to them, whatever its author asks for later.
 */
export const waitsFor = (item: SQL, enrolment: SQL): SQL<Waits[] | null> => sql<Waits[] | null>`(
  select jsonb_agg(holder.waits) from (
    select jsonb_build_object('match', held.opens_when->>'match', 'unmet',
      jsonb_agg(jsonb_build_object('title', asked.title, 'isModule', asked.is_module,
        'percent', asked.percent, 'ids', asked.ids) order by place) filter (where not asked.met)
    ) as waits
    from (
      select 1 as depth, ${item}.opens_when
      union all
      select 2, above.opens_when from course_modules above where above.id = ${item}.module_id
    ) held
    cross join lateral jsonb_array_elements(held.opens_when->'conditions')
      with ordinality listed(rule, place)
    cross join lateral (${lessonAsked(item, enrolment)}
      union all ${moduleAsked(item, enrolment)}) asked
    where not exists (select 1 from attempts begun
      where begun.enrolment_id = ${enrolment}.id and begun.item_id = ${item}.id)
    group by held.depth, held.opens_when
    having not (case when held.opens_when->>'match' = 'any'
      then bool_or(asked.met) else bool_and(asked.met) end)
    order by held.depth
  ) holder)`;
