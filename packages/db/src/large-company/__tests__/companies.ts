import { type Company } from '../size.js';

/** A company with one of everything the large one has, small enough to make in a moment. */
export const TINY: Company = {
  key: 'tiny',
  name: 'Tiny company',
  people: 120,
  divisions: 2,
  departmentsEach: 2,
  teamsEach: 2,
  groups: 4,
  courses: 24,
  modulesEach: 2,
  lessonsEach: 2,
  coursesOffered: 6,
  paths: 3,
};

export const OTHER: Company = { ...TINY, key: 'other', name: 'Other company', people: 60 };

export const TODAY = new Date('2026-06-01T00:00:00Z');
