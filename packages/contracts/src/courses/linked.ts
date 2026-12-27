import { z } from 'zod';
import { canRecord, ContentUrl, LINK_ACTIVITIES, LinkOpening } from './content.js';
import { CreateCourseBody, NewTitle } from './course.js';
import {
  ItemDescription,
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_MODULE_ITEMS,
} from './modules.js';

/** A lesson of a course written down in a file: always a link, and always https. */
export const LinkedLesson = z
  .strictObject({
    /** What someone does there; `link` is a web page. */
    type: z.enum(['link', ...LINK_ACTIVITIES]),
    title: NewTitle,
    description: ItemDescription.default(null),
    url: ContentUrl.refine((url) => url.startsWith('https:'), 'Give an https address'),
    openIn: LinkOpening.optional(),
    mayRecord: z.boolean().optional(),
  })
  .refine(
    ({ type, openIn, mayRecord }) =>
      !mayRecord || (type !== 'link' && canRecord({ activity: type, openIn })),
    { path: ['mayRecord'], message: 'Only a coach, roleplay or simulation in a frame can record' },
  );
export type LinkedLesson = z.infer<typeof LinkedLesson>;

const { description, category, objectives } = CreateCourseBody.shape;

/** The fields of a course written down in a file. An object of them still needs `fitsInCourse`. */
export const linkedCourseFields = {
  title: NewTitle,
  description: description.transform((text) => text || null),
  category: category.transform((text) => text || null),
  objectives: objectives.transform((lines) => lines ?? []),
  modules: z
    .array(
      z.strictObject({
        title: NewTitle,
        items: z.array(LinkedLesson).min(1).max(MAX_MODULE_ITEMS),
      }),
    )
    .min(1)
    .max(MAX_COURSE_MODULES),
};

type HoldsItems = z.ZodType<{ modules: readonly { items: readonly unknown[] }[] }>;

/** Adds the rule on how many items a course holds: no list can count what is in the lists it has. */
export const fitsInCourse = <Course extends HoldsItems>(course: Course) =>
  course.refine(({ modules }) => modules.flatMap(({ items }) => items).length <= MAX_COURSE_ITEMS, {
    path: ['modules'],
    message: `A course holds at most ${MAX_COURSE_ITEMS} items`,
  });
