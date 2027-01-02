import type { HitKind } from './types';

export const SEARCH_COPY = {
  open: 'Search everything',
  title: 'Search',
  placeholder: 'Courses, people, settings and more',
  results: 'Results',
  failed: 'Not everything could be searched.',
  again: 'Try again',
} as const;

export const KIND_NAMES: Readonly<Record<HitKind, string>> = {
  pages: 'Pages',
  courses: 'Courses',
  people: 'People',
  groups: 'Groups',
  teams: 'Teams',
  library: 'Library',
  notifications: 'Notifications',
};

export const seeAll = (kind: HitKind): string => `See all in ${KIND_NAMES[kind]}`;
export const nothingFor = (text: string): string => `Nothing found for \u201c${text}\u201d.`;
export const foundText = (count: number): string =>
  `${count} ${count === 1 ? 'result' : 'results'}.`;
