import { COURSE_TABLES } from './course-tables.js';
import { PEOPLE_TABLES } from './people-tables.js';
import { PROGRESS_TABLES } from './progress-tables.js';

/**
 * Every table that goes along when one company moves to its own server, each after the tables its
 * rows point at. Only videos and courses point at each other: whoever writes them fills in
 * `videos.course_id` once the courses are there. A new table or column is added here or to
 * `LEFT_TABLES`: a test fails until it is.
 */
export const MOVED_TABLES = [...PEOPLE_TABLES, ...COURSE_TABLES, ...PROGRESS_TABLES];
