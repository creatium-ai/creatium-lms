import { COMMUNITY_TABLES } from './community-tables.js';
import { ENTRY_TABLES } from './entry-tables.js';
import { GLOSSARY_TABLES } from './glossary-tables.js';
import { KEPT_BACK_TABLES } from './kept-back-tables.js';
import { LEARNING_TABLES } from './learning-tables.js';
import { MESSAGE_TABLES } from './message-tables.js';
import { NOTIFICATION_TABLES } from './notification-tables.js';
import { PERSON_TABLES } from './person-tables.js';
import { PRIOR_LEARNING_TABLES } from './prior-learning-tables.js';
import { QUESTION_TABLES } from './question-tables.js';
import { REPORT_TABLES } from './report-tables.js';
import { SAVED_TABLES } from './saved-tables.js';
import { SERVICE_TABLES } from './service-tables.js';
import { SKILL_PLAN_TABLES } from './skill-plan-tables.js';
import { PERSON_FILES, type GivenTable } from './types.js';
import { WEBHOOK_TABLES } from './webhook-tables.js';

/**
 * Every table with rows about a person: `GIVEN_TABLES` go into the file of their data, and
 * `KEPT_BACK_TABLES` do not, each with the reason. A new table that names a person, or a new
 * column of a given one, is added here: a test fails until it is.
 */
export const GIVEN_TABLES: readonly GivenTable[] = [
  ...PERSON_TABLES,
  ...SERVICE_TABLES,
  ...REPORT_TABLES,
  ...WEBHOOK_TABLES,
  ...NOTIFICATION_TABLES,
  ...MESSAGE_TABLES,
  ...COMMUNITY_TABLES,
  ...LEARNING_TABLES,
  ...QUESTION_TABLES,
  ...GLOSSARY_TABLES,
  ...ENTRY_TABLES,
  ...PRIOR_LEARNING_TABLES,
  ...SKILL_PLAN_TABLES,
  ...SAVED_TABLES,
].sort(
  // One file after the other, so only one is being written at a time.
  (a, b) => PERSON_FILES.indexOf(a.file) - PERSON_FILES.indexOf(b.file),
);
export { KEPT_BACK_TABLES };
