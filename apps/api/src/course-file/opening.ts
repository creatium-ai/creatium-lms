import { randomUUID } from 'node:crypto';
import { LessonOpening, MAX_OPENING_CONDITIONS, OpensWhen } from '@open-lms/contracts';
import {
  hasCircle,
  namesUnknown,
  type OpeningCondition,
  type OpensWhen as Stored,
  type Opening,
  type WaitingModules,
} from '@open-lms/db';
import { z } from 'zod';
import { sentOpening, shownOpening } from '../routes/lesson-opening.js';

const [ON_A_DAY, AFTER_DAYS] = LessonOpening.options;
const percent = z.int().min(1).max(100).optional();
const Place = z.int().min(1);

/** As in the API, but lessons and modules are named by their number in the course, from 1. */
const When = OpensWhen.extend({
  conditions: z
    .array(z.union([z.strictObject({ lesson: Place, percent }), z.strictObject({ module: Place })]))
    .min(1)
    .max(MAX_OPENING_CONDITIONS),
});
type When = z.infer<typeof When>;

export const OpeningInFile = z.union([
  ON_A_DAY.extend({ when: When.optional() }),
  AFTER_DAYS.extend({ when: When.optional() }),
  z.strictObject({ when: When }),
]);
export type OpeningInFile = z.infer<typeof OpeningInFile>;

/** The lessons of a course in their order, and its modules. */
export interface Numbered {
  lessons: readonly string[];
  modules: readonly string[];
}

/** A new id for each lesson and module of a file, by its number there. */
export const newlyNumbered = (modules: readonly { lessons: readonly unknown[] }[]): Numbered => ({
  lessons: modules.flatMap(({ lessons }) => lessons).map(() => randomUUID()),
  modules: modules.map(() => randomUUID()),
});

function whenInFile(when: Stored | null | undefined, { lessons, modules }: Numbered) {
  const conditions = (when?.conditions ?? []).flatMap((condition): When['conditions'] => {
    const isLesson = 'lesson' in condition;
    const place = isLesson ? lessons.indexOf(condition.lesson) : modules.indexOf(condition.module);
    // What was taken out is not in the file, and nothing waits for it any more.
    if (place < 0) {
      return [];
    }
    return [isLesson ? { ...condition, lesson: place + 1 } : { module: place + 1 }];
  });
  return when && conditions.length > 0 ? { when: { ...when, conditions } } : undefined;
}

/** When something opens, as the file says it. */
export function openingToFile(
  { opensWhen, ...dates }: Partial<Opening>,
  numbered: Numbered,
): { opens?: OpeningInFile } {
  const { opens } = shownOpening(dates);
  const when = whenInFile(opensWhen, numbered);
  return opens || when ? { opens: { ...opens, ...when } as OpeningInFile } : {};
}

function whenOf({ match, conditions }: When, { lessons, modules }: Numbered): Stored {
  return {
    match,
    conditions: conditions.map((condition): OpeningCondition =>
      'lesson' in condition
        ? { ...condition, lesson: lessons[condition.lesson - 1] }
        : { module: modules[condition.module - 1] },
    ),
  };
}

/** The same for a course that is made of the file. */
export function openingFromFile(
  opens: OpeningInFile | undefined,
  numbered: Numbered,
): Partial<Opening> {
  if (!opens) {
    return {};
  }
  const { when, ...dates } = opens;
  const isDated = 'at' in dates || 'afterDays' in dates;
  return {
    ...sentOpening(isDated ? (dates as LessonOpening) : null),
    opensWhen: when ? whenOf(when, numbered) : null,
  };
}

interface Opens {
  opens?: OpeningInFile;
}
type FileModules = readonly (Opens & { lessons: readonly (Opens & { optional?: boolean })[] })[];

const numbersOf = (count: number): string[] =>
  Array.from({ length: count }, (_, at) => String(at + 1));

/** Whether each condition names something in the file, and nothing waits for itself. */
export function canOpen(modules: FileModules): boolean {
  const count = modules.reduce((sum, { lessons }) => sum + lessons.length, 0);
  // A number that is not there stays undefined, which is no name of anything.
  const numbered = { lessons: numbersOf(count), modules: numbersOf(modules.length) };
  let number = 0;
  const waiting: WaitingModules = modules.map(({ opens, lessons }, at) => ({
    ...{ id: String(at + 1), ...openingFromFile(opens, numbered) },
    items: lessons.map(({ opens: own, optional }) => ({
      ...{ id: String((number += 1)), optional, ...openingFromFile(own, numbered) },
    })),
  }));
  return !namesUnknown(waiting, []) && !hasCircle(waiting);
}
