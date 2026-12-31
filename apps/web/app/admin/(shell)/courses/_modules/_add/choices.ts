import type { LinkActivity } from '@open-lms/contracts';

/** What is somewhere already, and goes in by its link or embed code. */
export type LinkedKind = LinkActivity | 'link';

/** What the first step asks. */
export type Choice = LinkedKind | 'page' | 'file' | 'package' | 'tool' | 'assignment' | 'library';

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

export type Tiled = (typeof TO_READ | typeof TO_PRACTICE)[number] | 'assignment';

const OTHERS: readonly Choice[] = ['page', 'file', 'package', 'tool', 'assignment', 'library'];

export const isLinked = (choice: Choice | null): choice is LinkedKind =>
  choice !== null && !OTHERS.includes(choice);
