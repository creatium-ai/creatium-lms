import type { Setup } from '@open-lms/contracts';

const STEPS = ['brand', 'content', 'email', 'people'] as const;
export type Step = (typeof STEPS)[number];
export type Screen = Step | 'ready';

/** Email is asked for only where the company may set it up itself. */
export const stepsFor = (email: boolean): readonly Step[] =>
  STEPS.filter((step) => step !== 'email' || email);

/** How the company starts: with the sample, or by making its own course once setup is done. */
export const STARTS = ['sample', 'create'] as const;
export type Start = (typeof STARTS)[number];

/** The choice of the content step, and the sample course to open once it was added. */
export interface Kept {
  start: Start;
  course: string | null;
}
export const NOTHING_KEPT: Kept = { start: 'sample', course: null };

interface Address {
  getAll: (name: string) => string[];
}
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const only = (address: Address, name: string): string | undefined => {
  const values = address.getAll(name);
  return values.length === 1 ? values[0] : undefined;
};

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
  return `/admin/setup?${query}`;
}

export function screenFrom(address: Address, saved: Setup, steps: readonly Step[]): Screen {
  const screens: readonly Screen[] = [...steps, 'ready'];
  const asked = screens.find((screen) => screen === only(address, 'step'));
  const early = asked === 'ready' && saved.completedAt === null;
  return asked === undefined || early ? 'brand' : asked;
}

// As on New course, moving within setup must not read the page again.
export function goTo(screen: Screen, kept: Kept): void {
  window.history.pushState(null, '', addressOf(screen, kept));
}

/** Writes a new choice into the address of the step it is made on. */
export function keepStart(start: Start): void {
  window.history.replaceState(null, '', addressOf('content', { start, course: null }));
}
