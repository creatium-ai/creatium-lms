import { z } from 'zod';
import { hasUsualYear, USUAL_YEARS } from '../due-date.js';
import { Cmi5Package } from './cmi5.js';
import { canBeSeen, NOT_SEEN } from '../seen-name.js';
import { CourseContent, ItemContentInput } from './content.js';
import { Course, CourseParams, manyLines, NO_CONTROL, oneLine, Title, YesOrNo } from './course.js';
import { ItemPackage } from './item-package.js';
import { OpensFor, ShownOpensFor } from './opens-for.js';
import { ScormPackage } from './scorm.js';

export const MAX_COURSE_MODULES = 50;
export const MAX_MODULE_ITEMS = 100;
/** Over all modules together. */
export const MAX_COURSE_ITEMS = 200;
export const MAX_ITEM_DESCRIPTION_LENGTH = 500;
export const MAX_OUTLINE_TEXT_LENGTH = 1000;

/** One or two plain lines, for an item of a course and of the library. */
export const ItemDescription = z
  .string()
  .trim()
  .max(MAX_ITEM_DESCRIPTION_LENGTH)
  .refine(oneLine, NO_CONTROL)
  .nullable();

/**
 * A plain text between two lessons of the outline, with its line breaks. It is no lesson: nobody
 * finishes it and nothing counts it.
 */
export const OutlineText = z
  .string()
  .trim()
  .min(1)
  .max(MAX_OUTLINE_TEXT_LENGTH)
  .refine(manyLines, NO_CONTROL)
  .refine(canBeSeen, NOT_SEEN)
  .nullable();

const Revision = z.int().min(0);

/** What the author reviewed before appending a ZIP. Older clients may omit either field. */
export const AppendModulePackageQuery = z.object({
  revision: z.string().regex(/^\d+$/).transform(Number).pipe(Revision).optional(),
  wasPublished: YesOrNo.optional(),
});
export type AppendModulePackageQuery = z.infer<typeof AppendModulePackageQuery>;

export const ModuleParams = CourseParams.extend({ moduleId: z.guid() });
export type ModuleParams = z.infer<typeof ModuleParams>;

/** Attach to the exact course revision the author reviewed, including its publication state. */
export const AttachLibraryPackageBody = z.strictObject({
  libraryItemId: z.guid().toLowerCase(),
  revision: Revision,
  wasPublished: z.boolean(),
});
export type AttachLibraryPackageBody = z.infer<typeof AttachLibraryPackageBody>;

export const ItemParams = CourseParams.extend({ itemId: z.guid() });
export type ItemParams = z.infer<typeof ItemParams>;

/** The longest a lesson can stay closed after someone starts the course: two years. */
export const MAX_OPENS_AFTER_DAYS = 730;

/** The most things one lesson or module can wait for. */
export const MAX_OPENING_CONDITIONS = 10;

/** One thing of the same course that is done first. What is not there any more asks for nothing. */
export const OpeningCondition = z.union([
  /** A lesson is completed, or its score is at least so many percent. Then it need not be done. */
  z.strictObject({ lesson: z.guid(), percent: z.int().min(1).max(100).optional() }),
  /** Every required lesson of a module is completed. */
  z.strictObject({ module: z.guid() }),
]);
export type OpeningCondition = z.infer<typeof OpeningCondition>;

export const OpensWhen = z.strictObject({
  /** All of the conditions, or any one of them. */
  match: z.enum(['all', 'any']),
  conditions: z.array(OpeningCondition).min(1).max(MAX_OPENING_CONDITIONS),
});
export type OpensWhen = z.infer<typeof OpensWhen>;

const when = { when: OpensWhen.optional() };

/**
 * When learners can open a lesson, or those of a module: after a day, and when other things are
 * done. What both the lesson and its module say must be met. Who started a lesson keeps it open.
 */
export const LessonOpening = z.union([
  /** From this moment, for everyone. */
  z.strictObject({
    at: z.iso.datetime().refine(hasUsualYear, `The day has to be ${USUAL_YEARS}`),
    ...when,
  }),
  /** So many days of 24 hours after the learner was enrolled. */
  z.strictObject({ afterDays: z.int().min(0).max(MAX_OPENS_AFTER_DAYS), ...when }),
  z.strictObject({ when: OpensWhen }),
]);
export type LessonOpening = z.infer<typeof LessonOpening>;

/** One thing to do in a module. Its id stays the same for as long as it is kept, wherever it moves. */
export const CourseItem = z.object({
  optional: z.boolean().optional(),
  /** Learners do not see it. Left out when they do. */
  hidden: z.boolean().optional(),
  /** Left out when it is open from the start. */
  opens: LessonOpening.optional(),
  /** Left out when it is for everyone in the course. */
  opensFor: ShownOpensFor.optional(),
  id: z.guid(),
  title: z.string(),
  description: z.string().nullable(),
  /** A text that is shown before it. Left out when there is none. */
  textAbove: z.string().optional(),
  content: CourseContent,
  /** Someone has opened it: its kind is then fixed. */
  started: z.boolean(),
  /** People answered this poll: its answers and what they were told about names are then fixed. */
  answered: z.literal(true).optional(),
  /** Null when it plays none. An API from before this leaves it out. */
  package: ItemPackage.nullable().optional(),
});
export type CourseItem = z.infer<typeof CourseItem>;

export const CourseModule = z.object({
  id: z.guid(),
  /** Null for the one part of a course that was never divided. */
  title: z.string().nullable(),
  /** Learners see neither it nor the items in it. Left out when they do. */
  hidden: z.boolean().optional(),
  opens: LessonOpening.optional(),
  opensFor: ShownOpensFor.optional(),
  /** A text that is shown after its last item. Left out when there is none. */
  textBelow: z.string().optional(),
  items: z.array(CourseItem),
});
export type CourseModule = z.infer<typeof CourseModule>;

interface Hideable {
  hidden?: boolean;
}

/** The modules as learners get them: without the hidden ones and the hidden items in the others. */
export const shownModules = <M extends Hideable & { items: readonly Hideable[] }>(
  modules: readonly M[],
): M[] =>
  modules
    .filter((module) => !module.hidden)
    .map((module) => ({ ...module, items: module.items.filter((item) => !item.hidden) }));

/**
 * What any course is made of, in order. A course that was never divided answers as one module with
 * one item, or with no modules when it is empty. That module and that item have the course's own id,
 * and keep it when the course is first saved with modules.
 */
export const CourseModules = z.object({
  courseId: z.guid(),
  /** One more after each change. A save sends back the one it started from. */
  revision: Revision,
  modules: z.array(CourseModule),
  /**
   * False while a save is refused, for a course that was never divided: people have started it, or
   * it plays something that cannot become an item, such as a course that is an LTI tool as a whole.
   */
  canChange: z.boolean(),
});
export type CourseModules = z.infer<typeof CourseModules>;

/**
 * With `id`, an item the course has; without, a new one. `content` is needed for a new item, and
 * left out it stays as it is. An uploaded package changes by an upload: only its page is sent. An
 * uploaded video is sent without `url`, to change only the share to watch.
 */
export const SavedItem = z
  .strictObject({
    optional: z.boolean().optional(),
    /** Left out, it stays as it is. The same for a module. */
    hidden: z.boolean().optional(),
    /** The same. Null, it is open from the start. */
    opens: LessonOpening.nullable().optional(),
    /** The same. Null, it is for everyone. */
    opensFor: OpensFor.nullable().optional(),
    id: z.guid().optional(),
    /** Only a copy from the library can leave it out: it is then called what it is called there. */
    title: Title.optional(),
    /** Left out, an item has none, and a copy from the library has the one from there. */
    description: ItemDescription.optional(),
    /** Left out, it stays as it is. Null takes it away. The same for `textBelow` of a module. */
    textAbove: OutlineText.optional(),
    content: ItemContentInput.optional(),
    /**
     * For a new item, in place of `content`: this item of the library is copied into the course.
     * An uploaded video in the library is copied too. Both then play the same stored file.
     * A later change in the library does not reach it.
     */
    libraryItemId: z.guid().optional(),
  })
  .refine(({ id, content, libraryItemId }) => !libraryItemId || (id === undefined && !content), {
    path: ['libraryItemId'],
    message: 'Only a new item without content comes from the library',
  })
  .refine((item) => item.title !== undefined || item.libraryItemId !== undefined, {
    path: ['title'],
    message: 'An item needs a title',
  })
  .refine(
    ({ id, content, libraryItemId }) =>
      id !== undefined || content !== undefined || libraryItemId !== undefined,
    { path: ['content'], message: 'A new item needs content' },
  )
  .refine(
    ({ id, content }) => id !== undefined || content?.kind !== 'video' || content.url !== undefined,
    { path: ['content', 'url'], message: 'Give an address, or upload the video' },
  );
export type SavedItem = z.infer<typeof SavedItem>;

export const SavedModule = z.strictObject({
  id: z.guid().optional(),
  title: Title,
  hidden: z.boolean().optional(),
  opens: LessonOpening.nullable().optional(),
  opensFor: OpensFor.nullable().optional(),
  textBelow: OutlineText.optional(),
  items: z.array(SavedItem).max(MAX_MODULE_ITEMS),
});
export type SavedModule = z.infer<typeof SavedModule>;

const isRepeated = (ids: readonly (string | undefined)[]): boolean => {
  const given = ids.filter((id) => id !== undefined).map((id) => id.toLowerCase());
  return new Set(given).size < given.length;
};

/**
 * The whole list as it should be: what is left out is removed, and the order is the order here.
 * Answers 409 `modules_changed`, with nothing saved, when `revision` is not the current one.
 */
export const SaveModulesBody = z
  .strictObject({
    revision: Revision,
    modules: z.array(SavedModule).max(MAX_COURSE_MODULES),
    /**
     * Whether learners could see the course when the caller read it. False is refused (409, at
     * `wasPublished`) once it is published. Left out, what is saved then goes live at once.
     */
    wasPublished: z.boolean().optional(),
  })
  .refine(
    ({ modules }) =>
      modules.reduce((count, { items }) => count + items.length, 0) <= MAX_COURSE_ITEMS,
    { path: ['modules'], message: `A course holds at most ${MAX_COURSE_ITEMS} items` },
  )
  .refine(({ modules }) => !isRepeated(modules.map(({ id }) => id)), {
    path: ['modules'],
    message: 'A module is in the list twice',
  })
  .refine(({ modules }) => !isRepeated(modules.flatMap(({ items }) => items.map(({ id }) => id))), {
    path: ['modules'],
    message: 'An item is in the list twice',
  });
export type SaveModulesBody = z.infer<typeof SaveModulesBody>;

/**
 * `revision` is that of the modules the caller looked at. Answers 409 `modules_changed`, with
 * nothing published, when it is not the current one. Left out, what is there now goes live.
 */
export const PublishCourseBody = z.strictObject({ revision: Revision.optional() });
export type PublishCourseBody = z.infer<typeof PublishCourseBody>;

const uploadedTo = <Package extends z.ZodType>(uploaded: Package) =>
  z.object({
    /**
     * The item that plays it: the one it was sent to, or a new one at the end of the module, which
     * is called what the package is called.
     */
    itemId: z.guid(),
    package: uploaded,
    /** The course after the upload, with its new revision. It can hold others' changes too. */
    course: CourseModules,
  });

/** A package with several lessons, sent to a module, becomes an item for each of them. */
export const UploadedScormItem = uploadedTo(ScormPackage).extend({
  /**
   * Only for a package with several lessons: the items it became, in its order. `itemId` and
   * `package` are those of the first. They can be in new modules after the one it was sent to.
   */
  itemIds: z.array(z.guid()).optional(),
});
export type UploadedScormItem = z.infer<typeof UploadedScormItem>;

export const UploadedCmi5Item = uploadedTo(Cmi5Package);
export type UploadedCmi5Item = z.infer<typeof UploadedCmi5Item>;

/** What a completed video upload became, when it was sent to a module or an item. */
export const UploadedVideoItem = z.object({
  /** The item that plays it: the one it was sent to, or a new one at the end of the module. */
  itemId: z.guid(),
  /** The course after the upload, with its new revision. It can hold others' changes too. */
  course: CourseModules,
});
export type UploadedVideoItem = z.infer<typeof UploadedVideoItem>;

/** The course, and the item when the upload was for one. A new item is called what the file is. */
export const CompletedVideoUpload = Course.extend({ uploaded: UploadedVideoItem.optional() });
export type CompletedVideoUpload = z.infer<typeof CompletedVideoUpload>;
