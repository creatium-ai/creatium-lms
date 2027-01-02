import { z } from 'zod';
import {
  AttemptProgress,
  CompletedByHand,
  ItemCounts,
  LaunchResponse,
  LearnerCompletion,
  SeenAddon,
} from './attempt.js';
import { Renewing } from './certificate-renewal.js';
import { OutlineLayout } from './outline-layout.js';
import { CompletedDay } from './completion-mark.js';
import { CourseKind, LinkActivity, LinkOpening } from './content.js';
import { CourseCover } from './cover.js';
import { PageDoc } from './page.js';
import { VideoBefore } from './video.js';

export const LearnerState = z.enum(['not_started', 'in_progress', 'completed']);
export type LearnerState = z.infer<typeof LearnerState>;

/** An item as its learner sees it before opening it. The address comes only with a launch. */
export const MyItem = z.object({
  optional: z.boolean().optional(),
  id: z.guid(),
  title: z.string(),
  description: z.string().nullable(),
  /** A text of the author that is shown before it. It is no lesson, and nothing counts it. */
  textAbove: z.string().optional(),
  kind: CourseKind,
  durationSeconds: z.int().nullable(),
  /** The site a link opens, for the page to name before the click. Null for other kinds. */
  linkHost: z.string().nullable(),
  addon: SeenAddon.optional(),
  /** What a link is, and where it opens. Left out for a plain web page in a new tab. */
  activity: LinkActivity.optional(),
  openIn: LinkOpening.optional(),
  completion: LearnerCompletion,
  /** It has words around its package. They come with `ItemPage`, and reading them starts nothing. */
  hasPage: z.boolean().optional(),
  /** Only in the preview of a course: Creatium made its package, which plays from there. */
  atCreatium: z.boolean().optional(),
  /** The same: its content is not in its package, but on another site. */
  onOtherSite: z.boolean().optional(),
  /** Left out unless the item is a video. */
  video: VideoBefore.optional(),
  state: LearnerState,
  hasPrerequisites: z.boolean().optional(),
  /** An empty list means completion already excludes the learner. */
  opensAfter: z
    .object({
      id: z.guid(),
      title: z.string(),
      condition: z.string().optional(),
      alternatives: z.array(z.guid()).optional(),
      /**
       * Only in the preview of a course: sets of lessons, one of which is enough. Left out when all
       * of `alternatives` are needed.
       */
      enough: z.array(z.array(z.guid())).optional(),
      /**
       * It waits for this moment: its own, and then `id` is the item itself, or that of a lesson
       * before it. Nothing the learner does opens it sooner.
       */
      opensAt: z.iso.datetime().optional(),
    })
    .optional(),
  /** Only in the preview of a course, where it opens all the same: when it does for who starts now. */
  opensAt: z.iso.datetime().optional(),
  /** The person's own attempt at this item. Reports and "I have finished" go to its id. */
  attempt: AttemptProgress.nullable(),
});
export type MyItem = z.infer<typeof MyItem>;

export const MyModule = z.object({
  id: z.guid(),
  /** Null for the one part of a course that was never divided. */
  title: z.string().nullable(),
  /** The same, shown after its last item. */
  textBelow: z.string().optional(),
  items: z.array(MyItem),
});
export type MyModule = z.infer<typeof MyModule>;

/**
 * What one of my courses is made of and how far I am in each item. Any course has one: a course
 * that was never divided answers as one module with one item, both with the course's own id. It
 * only reads: nothing starts and nothing completes.
 */
export const MyOutline = z.object({
  courseId: z.guid(),
  title: z.string(),
  /** What people learn in the course, a short line each. Empty when the author gave none. */
  objectives: z.array(z.string()),
  ...CourseCover.shape,
  state: LearnerState,
  renewing: Renewing,
  /** Kept from the first time every required item was done, also when an item is added later. */
  completedAt: z.iso.datetime().nullable(),
  completedByHand: CompletedByHand,
  completedDay: CompletedDay,
  /** As in `MyCourse`. */
  dueAt: z.iso.datetime().nullable(),
  pathDueAt: z.iso.datetime().optional(),
  endsAt: z.iso.datetime().optional(),
  ended: z.boolean().optional(),
  /** Whether its items can be opened now. False once unpublished, and once access ended. */
  available: z.boolean(),
  itemCounts: ItemCounts,
  /**
   * Only in the preview of a course whose lessons open in order. There `opensAfter` has the rules of
   * packages alone: the page works out the order from what was done in it.
   */
  inOrder: z.boolean().optional(),
  /** How its author wants the modules and lessons shown. Left out: a list of modules. */
  outlineLayout: OutlineLayout.optional().catch(undefined),
  /** The course as a whole: the average of its required items. Nothing is reported to its id. */
  attempt: AttemptProgress.nullable(),
  modules: z.array(MyModule),
});
export type MyOutline = z.infer<typeof MyOutline>;

/** As for a course, but `attempt` is the item's own. `course` is the course the item is in. */
/** Where the caller is about to open a link. If that changed since it was read, nothing starts. */
export const ItemLaunchQuery = z.strictObject({ openIn: LinkOpening.optional() });
export type ItemLaunchQuery = z.infer<typeof ItemLaunchQuery>;

export const ItemLaunchResponse = LaunchResponse.extend({
  item: z.object({ id: z.guid(), title: z.string() }),
});
export type ItemLaunchResponse = z.infer<typeof ItemLaunchResponse>;

/** The words around the package of an item. */
export const ItemPage = z.object({ page: PageDoc });
export type ItemPage = z.infer<typeof ItemPage>;

/** A picture in a page of one of my courses. */
export const ItemPictureParams = z.object({
  courseId: z.guid(),
  itemId: z.guid(),
  pictureId: z.guid(),
});
export type ItemPictureParams = z.infer<typeof ItemPictureParams>;
