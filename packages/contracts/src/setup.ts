import { z } from 'zod';

export const SetupChoices = z.strictObject({
  signIn: z.enum(['company', 'google', 'password']),
  people: z.enum(['sync', 'first-sign-in', 'csv']),
  content: z.enum(['bring', 'upload', 'empty']),
});
export type SetupChoices = z.infer<typeof SetupChoices>;

const Version = z.int().nonnegative();

/** What an install calls its organisation until someone names it. */
export const UNNAMED_ORGANISATION = 'My organization';

/** Installs from before the American spelling keep the name they were given until they are named. */
const UNNAMED = [UNNAMED_ORGANISATION, 'My organisation'];

export const isUnnamedOrganisation = (name: string): boolean => UNNAMED.includes(name);

/**
 * Saving finishes setup, whatever was skipped. `finish: false` only renames the organisation, so
 * someone who leaves halfway can still come back to the rest.
 */
export const CompleteSetup = z
  .strictObject({
    // Trimming first would hide tabs and line breaks at the ends.
    name: z
      .string()
      .regex(/^[^\p{Cc}\p{Cs}]*$/u)
      .trim()
      .min(1)
      .max(80),
    /** Left out, saved choices stay as they are. */
    choices: SetupChoices.optional(),
    finish: z.literal(false).optional(),
    /**
     * The name the sender last read. It is refused when that is no longer the name: until setup is
     * finished there is no version that tells two tabs apart.
     */
    previousName: z.string().optional(),
    version: Version,
  })
  .refine(({ choices, finish }) => finish === undefined || !choices, {
    path: ['choices'],
    message: 'Choices are saved when setup is finished',
  });
export type CompleteSetup = z.infer<typeof CompleteSetup>;

export const Setup = z.object({
  name: z.string(),
  choices: SetupChoices.nullable(),
  completedAt: z.iso.datetime().nullable(),
  version: Version,
  /** The company's own address on this site, when it has one. */
  slug: z.string().nullable(),
});
export type Setup = z.infer<typeof Setup>;
