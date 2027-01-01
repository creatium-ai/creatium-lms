import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanAnswers } from './clean.js';
import { ofAttempt } from './person-tables.js';
import { type GivenTable } from './types.js';

/** A try has up to fifty questions in it. */
const LARGE = 20;

/** What a person answered in the lessons of questions. */
export const QUESTION_TABLES: readonly GivenTable[] = [
  {
    table: schema.questionTries,
    time: schema.questionTries.startedAt,
    file: 'learning',
    as: 'question_tries',
    why: 'how they answered the questions of a lesson, and the score',
    gives: columns('id attempt_id number answers pass_percent score passed started_at finished_at'),
    // The questions have the right answers in them, which belong to the company. Their words are given.
    leaves: columns('organisation_id questions'),
    reads: { asked: sql`jsonb_path_query_array(questions, '$[*].text')` },
    whose: ofAttempt,
    clean: cleanAnswers,
    large: LARGE,
  },
];
