import { type Read } from '../read.js';
import { COURSE_READS } from './courses.js';
import { LEARNER_READS } from './learner.js';
import { PEOPLE_READS } from './people.js';
import { REPORT_READS } from './reports.js';

/** The busiest screens, each as its API route reads it. */
export const READS: readonly Read[] = [
  ...PEOPLE_READS,
  ...COURSE_READS,
  ...REPORT_READS,
  ...LEARNER_READS,
];
