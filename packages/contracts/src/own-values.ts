import { z } from 'zod';
import { NO_INVISIBLE_CHARACTERS } from './groups.js';
import { oneSpelling } from './one-spelling.js';
import { OWN_FIELD_LIMITS, PeopleHash } from './own-fields.js';
import { hasVisibleName } from './visible-name.js';
import { NO_HALF_CHARACTER, wholeCharacters } from './whole-characters.js';

export const OWN_VALUE_LIMITS = {
  text: 200,
  /** Digits a number can have before and after its point. */
  digits: { before: 11, after: 4 },
} as const;

/**
 * Why a value was not saved: the `path` of the last detail of the 409. The places of the values come
 * before it, except when two people saved at one moment: then it is not known which value it was.
 */
export const OWN_VALUE_PROBLEMS = {
  /** Somebody else has the same in a field where nobody may. It is not said who. */
  taken: 'own_value.taken',
  /** Somebody else changed it since the sender looked. */
  changedSince: 'own_value.changed_since',
  fieldGone: 'own_value.field_gone',
  choiceGone: 'own_value.choice_gone',
} as const;

const Id = z.guid().toLowerCase();

// One line in one spelling. Nothing, or only white space, takes the value away. What looks like
// nothing and is not, such as an empty braille cell, is refused as it is in a name.
const Text = z
  .string()
  .transform(oneSpelling)
  .pipe(
    z
      .string()
      .max(OWN_VALUE_LIMITS.text)
      .regex(/^[^\p{Cc}]*$/u, 'Control characters are not allowed')
      .regex(NO_INVISIBLE_CHARACTERS, 'Invisible characters are not allowed')
      .refine(wholeCharacters, NO_HALF_CHARACTER)
      .refine(
        (text) => text === '' || hasVisibleName(text),
        'Use at least one character that can be seen',
      ),
  )
  .transform((text) => (text === '' ? null : text));

/**
 * What a person has in one field: a number for a number, a day such as `2026-12-28` for a date, the
 * id of the choice for a list, and text for a text. Null takes it away.
 */
const NewValue = z.union([Text, z.number(), z.null()]);

export const OwnValueChanges = z
  .array(z.strictObject({ id: Id, value: NewValue }))
  .min(1)
  .max(OWN_FIELD_LIMITS.fields)
  .refine(
    (changes) => new Set(changes.map(({ id }) => id)).size === changes.length,
    'Name each field once',
  );
export type OwnValueChanges = z.infer<typeof OwnValueChanges>;

/** What the sender saw in fields before changing them. Null for one that had nothing. */
export const OwnValuesSeen = z
  .array(z.strictObject({ id: Id, value: z.union([z.string(), z.number(), z.null()]) }))
  .max(OWN_FIELD_LIMITS.fields);

/** A value of a person, by the id of its field. `GET /own-fields` says what each field is. */
export const OwnValue = z.object({ id: z.guid(), value: z.union([z.string(), z.number()]) });
export type OwnValue = z.infer<typeof OwnValue>;

const People = z.number().int().min(0);
/** How many people would lose something if a field, or one of its choices, went. */
export const OwnFieldUse = z.object({
  people: People,
  /** Stands for exactly these people: what a deletion sends back. Null for nobody. */
  peopleHash: PeopleHash.nullable(),
  /** Choices that somebody has. */
  options: z.array(z.object({ id: z.guid(), people: People })),
});
export type OwnFieldUse = z.infer<typeof OwnFieldUse>;
