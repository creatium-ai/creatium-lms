import { z } from 'zod';

/**
 * `ims`: an IMS content package, which is uploaded and kept as SCORM is and reports nothing. `h5p`:
 * interactive content made with H5P. `h5p_silent`: the same, of a type that never says it is done.
 */
export const ScormVersion = z.enum(['1.2', '2004', 'ims', 'h5p', 'h5p_silent']);
export type ScormVersion = z.infer<typeof ScormVersion>;

/** An uploaded package, now the one its course plays. */
export const ScormPackage = z.object({
  id: z.guid(),
  courseId: z.guid(),
  /** 1 for a course's first package, one more for each that replaces it. */
  version: z.int().positive(),
  scormVersion: ScormVersion,
  title: z.string(),
  fileCount: z.int().positive(),
  totalBytes: z.int().min(0),
  /** What the manifest asks for and the LMS does not do, or had to guess, by code. */
  warnings: z.array(z.string()),
  createdAt: z.iso.datetime(),
});
export type ScormPackage = z.infer<typeof ScormPackage>;

/** Whether this install takes uploaded packages, SCORM and cmi5 alike. */
export const PackagesStatusResponse = z.object({
  configured: z.boolean(),
  /** Whether the library takes them too. A server of an earlier version leaves it out. */
  library: z.boolean().optional(),
});
export type PackagesStatusResponse = z.infer<typeof PackagesStatusResponse>;

/** One line of a content package's menu. */
export const PackagePage = z.object({
  title: z.string(),
  /** How deep it is, from 1. */
  level: z.int().positive(),
  /** Its address below `playerUrl`. Left out for a heading above other pages. */
  href: z.string().optional(),
  /** No browser shows it in a frame, such as a PDF: it opens in a tab. Left out for the others. */
  newTab: z.literal(true).optional(),
});
export type PackagePage = z.infer<typeof PackagePage>;

/** What the player page opens in its frame. */
export const ScormLaunch = z.object({
  scormVersion: ScormVersion,
  /**
   * On the content origin. It carries this launch's secret, so it is for the frame only. With a
   * `menu` it is the folder of the pages, and not a page itself.
   */
  playerUrl: z.url(),
  /** Only for a content package, which has no page of ours around it. */
  menu: z.array(PackagePage).optional(),
  /**
   * Its frame may use the microphone, for the spoken practice in a lesson that Creatium made. Left
   * out by an older API.
   */
  mayRecord: z.boolean().default(false),
  /** After this the address answers nothing: launch again. */
  expiresAt: z.iso.datetime(),
});
export type ScormLaunch = z.infer<typeof ScormLaunch>;

/** Why the content cannot save. `offline` and `too_large` can pass; the others are for good. */
export const SCORM_STOP_REASONS = [
  'superseded',
  'ended',
  'not_allowed',
  'refused',
  'offline',
  'too_large',
] as const;

const FROM_PLAYER = z.literal('open-lms-scorm');

/**
 * What the frame tells the player page with `postMessage`. A hint to read the course again,
 * never a result: the page must check that `event.source` is its own frame.
 */
export const ScormPlayerMessage = z.discriminatedUnion('event', [
  z.object({ source: FROM_PLAYER, event: z.literal('ready') }),
  z.object({
    source: FROM_PLAYER,
    event: z.enum(['saved', 'finished']),
    /** Only the earlier part is saved: what came after it was too much and is held back. */
    unsaved: z.literal(true).optional(),
    /** Only a part is saved of what could not be sent before: the rest is still on its way. */
    waiting: z.literal(true).optional(),
    /** The course counts as done now. Said once. An older player leaves it out. */
    completed: z.literal(true).optional(),
  }),
  // Work could not be sent and will be tried again; `saved` without `waiting` ends it.
  z.object({ source: FROM_PLAYER, event: z.literal('waiting') }),
  z.object({
    source: FROM_PLAYER,
    event: z.literal('stopped'),
    reason: z.enum(SCORM_STOP_REASONS),
    /** Work was refused, so the latest of it is not saved. */
    unsaved: z.literal(true).optional(),
  }),
]);
export type ScormPlayerMessage = z.infer<typeof ScormPlayerMessage>;
