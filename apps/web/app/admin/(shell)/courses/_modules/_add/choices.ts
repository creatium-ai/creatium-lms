import type { LinkActivity } from '@open-lms/contracts';

/** What is somewhere already, and goes in by its link or embed code. */
export type LinkedKind = LinkActivity | 'link';

/** What the first step asks. */
export type Choice =
  LinkedKind | 'page' | 'file' | 'package' | 'tool' | 'poll' | 'assignment' | 'library' | 'course';

export const TO_READ = [
  'page',
  'video',
  'file',
  'link',
  'package',
] as const satisfies readonly Choice[];

/** Practice that an author adds by its link. */
export const PRACTICE_LINKS = [
  'coach',
  'roleplay',
  'assessment',
  'simulation',
] as const satisfies readonly LinkedKind[];

export const TO_PRACTICE = [...PRACTICE_LINKS, 'poll'] as const satisfies readonly Choice[];

export type Tiled = (typeof TO_READ | typeof TO_PRACTICE)[number] | 'assignment';

const OTHERS: readonly Choice[] = [
  'page',
  'file',
  'package',
  'tool',
  'poll',
  'assignment',
  'library',
  'course',
];

export const isLinked = (choice: Choice | null): choice is LinkedKind =>
  choice !== null && !OTHERS.includes(choice);
