import { z } from 'zod';

/**
 * How the groups of a course do one lesson. `apart`: each by itself. `visible`: they can look at
 * each other's. Everybody together is said by saying nothing.
 */
export const GROUP_MODES = ['apart', 'visible'] as const;
export const GroupMode = z.enum(GROUP_MODES);
export type GroupMode = z.infer<typeof GroupMode>;

/** What an author chose for a lesson: how, and which set of groups of the course it is about. */
export const LessonGroups = z.strictObject({ mode: GroupMode, setId: z.guid().toLowerCase() });
export type LessonGroups = z.infer<typeof LessonGroups>;

/** As it is read. `setId` is null when the set is gone: nobody has a group in the lesson then. */
export const ShownLessonGroups = z.object({ mode: GroupMode, setId: z.guid().nullable() });
export type ShownLessonGroups = z.infer<typeof ShownLessonGroups>;

/** A set of groups an author can choose for a lesson. */
export const GroupSetChoice = z.object({
  id: z.guid(),
  name: z.string(),
  /**
   * How many people of the course are in none of its groups. Each sees only what is their own. Only
   * for who may see how everyone in the company is doing.
   */
  withoutGroup: z.int().nonnegative().optional(),
});
export type GroupSetChoice = z.infer<typeof GroupSetChoice>;

export const GroupSetChoices = z.object({ items: z.array(GroupSetChoice) });
export type GroupSetChoices = z.infer<typeof GroupSetChoices>;

/** What a learner is told of the groups in a lesson. */
export const MyLessonGroups = z.object({
  mode: GroupMode,
  /** The set they are in, which goes along with what the caller writes. Null for one that is gone. */
  setId: z.guid().nullable(),
  /**
   * The groups whose work the caller may see, by name. `mine`: the caller is in it. Empty for
   * somebody without a group, who sees only their own.
   */
  items: z.array(z.object({ id: z.guid(), name: z.string(), mine: z.literal(true).optional() })),
});
export type MyLessonGroups = z.infer<typeof MyLessonGroups>;
