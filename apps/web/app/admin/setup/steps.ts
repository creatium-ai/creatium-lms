import type { Setup } from '@open-lms/contracts';

const STEPS = ['brand', 'content', 'people'] as const;
const NEW_LMS_STEPS = ['company', ...STEPS] as const;
export type Step = (typeof NEW_LMS_STEPS)[number];
export type Screen = Step | 'ready';

/** Someone who makes one more LMS names it first. Who signed up has done that already. */
export const stepsOf = (isNew: boolean): readonly Step[] => (isNew ? NEW_LMS_STEPS : STEPS);

/** How the company starts: with the sample, or by making its own course once setup is done. */
export const STARTS = ['sample', 'create'] as const;
export type Start = (typeof STARTS)[number];

/** The choice of the content step, and the sample course to open once it was added. */
export interface Kept {
  start: Start;
  course: string | null;
}
export const NOTHING_KEPT: Kept = { start: 'sample', course: null };

/** Where setup goes on once "New LMS" has made one. The address names it: see `newLmsIn`. */
export const newLmsSetup = (id: string): string => `/admin/setup?step=brand&new=${id}`;

interface Address {
  getAll: (name: string) => string[];
}
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const only = (address: Address, name: string): string | undefined => {
  const values = address.getAll(name);
  return values.length === 1 ? values[0] : undefined;
};

/**
 * The LMS that setup goes on with after "New LMS". It stays in the address, so a page read again
 * can tell when another LMS was opened meanwhile.
 */
export function newLmsIn(address: Address): string | undefined {
  const id = only(address, 'new');
  return id !== undefined && ID.test(id) ? id : undefined;
}

/** It is kept in the address, so a reload finds it again. */
export function keptFrom(address: Address): Kept {
  if (only(address, 'start') === 'create') {
    return { start: 'create', course: null };
  }
  const course = only(address, 'course');
  return { start: 'sample', course: course && ID.test(course) ? course : null };
}

function addressOf(step: Screen, { start, course }: Kept): string {
  const query = new URLSearchParams({ step });
  if (start === 'create') {
    query.set('start', start);
  } else if (course) {
    query.set('course', course);
  }
  const made = newLmsIn(new URLSearchParams(window.location.search));
  if (made) {
    query.set('new', made);
  }
  return `/admin/setup?${query}`;
}

export function screenFrom(address: Address, saved: Setup): Screen {
  const screens: readonly Screen[] = [...stepsOf(newLmsIn(address) !== undefined), 'ready'];
  const asked = screens.find((screen) => screen === only(address, 'step'));
  const early = asked === 'ready' && saved.completedAt === null;
  return asked === undefined || early ? STEPS[0] : asked;
}

// As on New course, moving within setup must not read the page again.
export function goTo(screen: Screen, kept: Kept): void {
  window.history.pushState(null, '', addressOf(screen, kept));
}

/** Writes a new choice into the address of the step it is made on. */
export function keepStart(start: Start): void {
  window.history.replaceState(null, '', addressOf('content', { start, course: null }));
}
