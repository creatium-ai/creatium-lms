import { z } from 'zod';
import { NO_INVISIBLE_CHARACTERS } from './groups.js';
import { oneSpelling } from './one-spelling.js';
import { NO_HALF_CHARACTER, wholeCharacters } from './whole-characters.js';

export const OWN_FIELD_LIMITS = {
  /** Fields a company can have about people. */
  fields: 20,
  name: 60,
  /** Choices of one list: enough for the cost centers of a large company. */
  options: 200,
  optionName: 100,
} as const;

/** What a field is about. */
export const OwnFieldAbout = z.enum(['person']);
export type OwnFieldAbout = z.infer<typeof OwnFieldAbout>;

/** What a field holds. `choice` is one of a list. It never changes once the field is made. */
export const OWN_FIELD_KINDS = ['text', 'number', 'date', 'choice'] as const;
export const OwnFieldKind = z.enum(OWN_FIELD_KINDS);
export type OwnFieldKind = z.infer<typeof OwnFieldKind>;

// A name is told apart by eye, so it is stored one way.
const nameUpTo = (max: number) =>
  z
    .string()
    .transform(oneSpelling)
    .pipe(
      z
        .string()
        .min(1, 'Give it a name')
        .max(max)
        .regex(/^[^\p{Cc}]*$/u, 'Control characters are not allowed')
        .regex(NO_INVISIBLE_CHARACTERS, 'Invisible characters are not allowed')
        .regex(/\P{Default_Ignorable_Code_Point}/u, 'Use at least one character that can be seen')
        .refine(wholeCharacters, NO_HALF_CHARACTER),
    );
const Name = nameUpTo(OWN_FIELD_LIMITS.name);
const OptionName = nameUpTo(OWN_FIELD_LIMITS.optionName);

// Any id Postgres can hold, in lower case so the same row is the same id however it was typed.
const Id = z.guid().toLowerCase();
const Revision = z.int().min(0);
const About = OwnFieldAbout.default('person');

const isEachOnce = (words: readonly string[]): boolean => new Set(words).size === words.length;
const TWICE = 'Each choice is in the list once';

const NewOptions = z
  .array(OptionName)
  .min(1, 'A list has at least one choice')
  .max(OWN_FIELD_LIMITS.options)
  .refine((names) => isEachOnce(names.map((name) => name.toLowerCase())), TWICE);

/** The whole list, in order. A choice with its id stays, and one that is left out is deleted. */
const Options = z
  .array(z.strictObject({ id: Id.optional(), name: OptionName }))
  .min(1, 'A list has at least one choice')
  .max(OWN_FIELD_LIMITS.options)
  .refine((options) => isEachOnce(options.map(({ name }) => name.toLowerCase())), TWICE)
  .refine((options) => isEachOnce(options.flatMap(({ id }) => id ?? [])), TWICE);

export const NewOwnFieldBody = z
  .strictObject({
    about: About,
    name: Name,
    kind: OwnFieldKind,
    /** For a list, and nothing else. */
    options: NewOptions.optional(),
    /** No two people can have the same. For text only, and it can only be turned off later. */
    isUnique: z.boolean().default(false),
    /** Whether people who may read others but not change them, such as team managers, see it. */
    managersSee: z.boolean().default(false),
    /** Send the same one again after a lost answer, and the answer is the field already made. */
    key: z.guid().optional(),
  })
  .refine(({ kind, options }) => (kind === 'choice') === (options !== undefined), {
    path: ['options'],
    message: 'A list needs its choices, and nothing else has any',
  })
  .refine(({ kind, isUnique }) => !isUnique || kind === 'text', {
    path: ['isUnique'],
    message: 'Only text can be unique',
  });
export type NewOwnFieldBody = z.infer<typeof NewOwnFieldBody>;

export const OwnFieldChangesBody = z
  .strictObject({
    /** The `revision` that was seen. The change is refused (409) when the field is another by now. */
    revision: Revision,
    name: Name.optional(),
    options: Options.optional(),
    isUnique: z.literal(false).optional(),
    managersSee: z.boolean().optional(),
    /**
     * For a choice that is left out of `options` and that people have: takes it from them too. It is
     * how many people the sender was told, and nothing is saved (409) when it is another number.
     */
    removeFromPeople: z.int().min(0).optional(),
  })
  .refine(
    ({ revision: _revision, removeFromPeople: _people, ...changes }) =>
      Object.values(changes).some((value) => value !== undefined),
    'Nothing to change',
  );
export type OwnFieldChangesBody = z.infer<typeof OwnFieldChangesBody>;

/** Every field there is, in the order pages show them. */
export const OwnFieldOrderBody = z.strictObject({
  about: About,
  ids: z.array(Id).min(1).max(OWN_FIELD_LIMITS.fields).refine(isEachOnce, 'Name each field once'),
});
export type OwnFieldOrderBody = z.infer<typeof OwnFieldOrderBody>;

export const OwnFieldParams = z.object({ id: Id });
export const OwnFieldsQuery = z.strictObject({ about: About });
const Count = z.coerce.number().int().min(0).optional();
export const OwnFieldSeen = z.strictObject({
  /** The `revision` the sender saw. Left out, the field goes whatever it is by now. */
  revision: Count,
  /**
   * How many people the sender was told would lose their value. When it is another number, or when
   * it is left out and anybody has one, nothing is deleted (409).
   */
  people: Count,
});

export const OwnField = z.object({
  id: z.guid(),
  about: OwnFieldAbout,
  name: z.string(),
  kind: OwnFieldKind,
  /** The choices of a list, in order. Empty for the other kinds. */
  options: z.array(z.object({ id: z.guid(), name: z.string() })),
  isUnique: z.boolean(),
  managersSee: z.boolean(),
  /** One more after each change. */
  revision: Revision,
});
export type OwnField = z.infer<typeof OwnField>;

export const OwnFieldList = z.object({ items: z.array(OwnField) });
export type OwnFieldList = z.infer<typeof OwnFieldList>;

// What the LMS keeps about a person by itself, and what a file of people calls it. A second place
// for one of these would soon say something else than the first.
const RESERVED: Readonly<Record<OwnFieldAbout, ReadonlySet<string>>> = {
  person: new Set([
    ...['name', 'full name', 'display name'],
    ...['email', 'e mail', 'email address', 'e mail address'],
    ...['status', 'role', 'roles', 'manager', 'managers'],
    ...['team', 'teams', 'division', 'divisions', 'group', 'groups'],
    ...['job title', 'job titles', 'job role', 'job roles'],
  ]),
};

/** Whether the LMS has something of this name itself, in any letter case and with `_` or `-`. */
export const isReservedOwnFieldName = (about: OwnFieldAbout, name: string): boolean =>
  RESERVED[about].has(
    name
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, ' '),
  );
