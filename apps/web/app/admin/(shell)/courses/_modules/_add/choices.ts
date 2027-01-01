import type { LinkActivity } from '@open-lms/contracts';

/** What is somewhere already, and goes in by its link or embed code. */
export type LinkedKind = LinkActivity | 'link';

/** What the first step asks. */
export type Choice =
  LinkedKind | Filled | 'page' | 'file' | 'package' | 'tool' | 'library' | 'course';

export const TO_READ = [
  'page',
  'video',
  'file',
  'link',
  'package',
] as const satisfies readonly Choice[];

export const TO_PRACTICE = [
  'coach',
  'roleplay',
  'assessment',
  'simulation',
] as const satisfies readonly Choice[];

/** What is filled in here, without a link and without a file. */
export const FILLED = ['session', 'questions', 'collection'] as const;
export type Filled = (typeof FILLED)[number];

export const isFilled = (choice: Choice | null): choice is Filled =>
  FILLED.some((filled) => filled === choice);

export type Tiled = (typeof TO_READ | typeof TO_PRACTICE)[number] | Filled;

const OTHERS: readonly Choice[] = [
  ...FILLED,
  'page',
  'file',
  'package',
  'tool',
  'library',
  'course',
];

export const isLinked = (choice: Choice | null): choice is LinkedKind =>
  choice !== null && !OTHERS.includes(choice);
