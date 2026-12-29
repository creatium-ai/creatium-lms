import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { type ToolScope } from './line-items.js';
import { type ScoreRecord } from './scores.js';

type Grade = Pick<ScoreRecord, 'gradingProgress' | 'scoreGiven' | 'scoreMaximum'>;

// Match the precision of the scaled score in AGS scoreOutcome.
const SIGNIFICANT_DIGITS = 12;

/** Extra credit earns the same level as full marks. */
export function assessmentLevel({ gradingProgress, scoreGiven, scoreMaximum }: Grade) {
  if (gradingProgress !== 'FullyGraded' || scoreGiven === null) {
    return null;
  }
  if (scoreMaximum === null || scoreMaximum <= 0) {
    return null;
  }
  const score = Number((scoreGiven / scoreMaximum).toPrecision(SIGNIFICANT_DIGITS));
  if (score >= 0.9) {
    return 5;
  }
  if (score >= 0.75) {
    return 4;
  }
  if (score >= 0.6) {
    return 3;
  }
  if (score >= 0.4) {
    return 2;
  }
  return 1;
}

/**
 * Scores from different lessons can race. Take locks in skill order and compare tool times in SQL.
 * The skills are held first: one that is being deleted is waited for and left out.
 */
export async function setAssessmentLevels(
  tx: Transaction,
  scope: ToolScope,
  record: ScoreRecord,
  userId: string,
): Promise<void> {
  const level = assessmentLevel(record);
  if (level === null) {
    return;
  }
  await tx.execute(sql`
    insert into learner_skill_levels as current_level
      (organisation_id, user_id, skill_id, level, source, scored_at)
    select li.organisation_id, ${userId}::uuid, link.skill_id, ${level}::smallint,
      'assessment', ${record.timestamp}::timestamptz
    from lti_line_items li
    join course_items i on i.id = li.item_id and i.removed_at is null and i.lti_tool_id = li.tool_id
    join courses c on c.id = i.course_id and ${notDeletedIn('c')}
    join assessment_skills link on link.course_item_id = i.id and link.organisation_id = li.organisation_id
    join skills s on s.id = link.skill_id and s.organisation_id = link.organisation_id
    where li.id = ${record.lineItemId} and li.organisation_id = ${scope.organisationId}
      and li.tool_id = ${scope.toolId} and i.activity = 'assessment'
    order by link.skill_id
    for key share of s
    on conflict (user_id, skill_id) do update set
      level = excluded.level, source = excluded.source, scored_at = excluded.scored_at, updated_at = now()
    where current_level.scored_at is null or excluded.scored_at > current_level.scored_at`);
}
