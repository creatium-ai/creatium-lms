import { KEPT, nameOf, ROWS } from './alike.js';
import { type SeededRows } from './company.js';

/** A filter, and the rows it finds: by what they were made with, not by what the answer says. */
interface Selected {
  route: string;
  filter: string;
  rows: keyof SeededRows;
  /** Whether it finds the row with this number. */
  finds: (index: number) => boolean;
}

const named =
  (...names: string[]) =>
  (index: number): boolean =>
    names.includes(nameOf(index));

const ASHA = named('Asha', 'asha', 'ASHA');
const ZOE = named('Zoe', 'Zoë', 'zoé');
/** Every ninth person has no name. */
const personNamed = (finds: Selected['finds']) => (index: number) =>
  index % 9 !== 8 && finds(index);

/** One or more for each list that takes a filter. */
export const SELECTED: readonly Selected[] = [
  {
    route: '/admin/notifications/people',
    filter: 'search=asha',
    rows: 'people',
    finds: (i) => i % 2 === 0 && personNamed(ASHA)(i),
  },
  { route: '/admin/notifications', filter: 'search=asha', rows: 'notifications', finds: ASHA },
  { route: '/me/notifications', filter: 'search=asha', rows: 'notifications', finds: ASHA },
  {
    route: '/me/community',
    filter: 'search=asha',
    rows: 'posts',
    // The one with replies is found by the words of a reply.
    finds: (index) => index === KEPT || ASHA(index),
  },
  {
    route: '/audit-events',
    filter: 'action=person.created',
    rows: 'events',
    finds: (index) => index % 2 === 0,
  },
  {
    route: '/company-policies/:id/people',
    filter: 'accepted=yes',
    rows: 'people',
    finds: (index) => index % 2 === 0,
  },
  { route: '/course-backups', filter: 'search=zoe', rows: 'backups', finds: ZOE },
  { route: '/courses/:courseId/entries', filter: 'search=zoe', rows: 'entries', finds: ZOE },
  { route: '/me/attempts/:attemptId/entries', filter: 'search=zoe', rows: 'entries', finds: ZOE },
  { route: '/courses', filter: 'search=asha', rows: 'courses', finds: ASHA },
  { route: '/courses', filter: 'search=आशा', rows: 'courses', finds: named('आशा') },
  { route: '/deleted-courses', filter: 'search=zoe', rows: 'deleted', finds: ZOE },
  { route: '/groups', filter: 'q=asha', rows: 'groups', finds: ASHA },
  { route: '/groups', filter: 'q=अनिता', rows: 'groups', finds: named('अनिता') },
  { route: '/groups/:id/members', filter: 'q=asha', rows: 'people', finds: personNamed(ASHA) },
  {
    route: '/learning-events',
    filter: 'kind=started',
    rows: 'steps',
    finds: (index) => index % 2 === 0,
  },
  { route: '/learning-paths', filter: 'search=emile', rows: 'paths', finds: named('Émile') },
  { route: '/library-items', filter: 'search=asha', rows: 'items', finds: ASHA },
  { route: '/questions', filter: 'search=asha', rows: 'questions', finds: ASHA },
  { route: '/org-units/:id/members', filter: 'q=zoe', rows: 'people', finds: personNamed(ZOE) },
  { route: '/people', filter: 'q=zoe', rows: 'people', finds: personNamed(ZOE) },
  { route: '/people', filter: 'status=invited', rows: 'people', finds: (index) => index % 2 === 1 },
  { route: '/progress/courses', filter: 'search=asha', rows: 'courses', finds: ASHA },
  {
    route: '/progress/courses/:courseId/gradebook',
    filter: 'search=asha',
    rows: 'enrolled',
    finds: (index) => index < ROWS && personNamed(ASHA)(index),
  },
  {
    route: '/progress/courses/:courseId/learners',
    filter: 'status=finished',
    rows: 'enrolled',
    finds: (index) => index < ROWS && index % 4 === 0,
  },
  {
    route: '/progress/courses/:courseId/learners',
    filter: 'status=late',
    rows: 'enrolled',
    // The last enrollment belongs to the learner whose deadline follows the course index.
    finds: (index) => (index === ROWS ? KEPT % 3 === 0 : index % 3 === 0 && index % 4 !== 0),
  },
  {
    route: '/progress/learning-paths/:pathId/learners',
    filter: 'status=overdue',
    rows: 'people',
    finds: (index) => index < ROWS / 2 && index % 4 !== 0,
  },
];
