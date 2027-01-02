import type { LinkActivity } from '@open-lms/contracts';

/** What is somewhere already, and goes in by its link or embed code. */
export type LinkedKind = LinkActivity | 'link';

/** A lesson of one add-on, by the id of its tool. */
export type AddonChoice = `addon:${string}`;

/** What the first step asks. */
export type Choice =
  AddonChoice | LinkedKind | Filled | 'page' | 'file' | 'package' | 'tool' | 'library' | 'course';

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
export const FILLED = ['session', 'questions', 'collection', 'poll', 'assignment'] as const;
export type Filled = (typeof FILLED)[number];

const ADDON = 'addon:';
export const addonChoice = (toolId: string): AddonChoice => `${ADDON}${toolId}`;

/** The tool of an add-on that was chosen. Undefined for any other choice. */
export const addonIdOf = (choice: Choice | null): string | undefined =>
  choice?.startsWith(ADDON) ? choice.slice(ADDON.length) : undefined;

/** Whether a lesson in an outside tool is added, which one of an add-on is too. */
export const opensTool = (choice: Choice | null): boolean =>
  choice === 'tool' || addonIdOf(choice) !== undefined;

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
  choice !== null && !OTHERS.includes(choice) && addonIdOf(choice) === undefined;
