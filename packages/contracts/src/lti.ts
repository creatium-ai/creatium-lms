import { z } from 'zod';
import { ContentUrl } from './courses/content.js';
import { manyLines, NO_CONTROL, oneLine } from './courses/course.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';

const Timestamp = z.iso.datetime();

/** What an LTI tool may be told about the person, each only when an admin allows it. */
export const LTI_FIELDS = ['name', 'email', 'roles'] as const;
export const LtiField = z.enum(LTI_FIELDS);
export type LtiField = z.infer<typeof LtiField>;

/**
 * Whether a tool may read who is in a course it is used in: not at all, names only, or names and
 * email addresses.
 */
export const LtiRoster = z.enum(['off', 'names', 'emails']);
export type LtiRoster = z.infer<typeof LtiRoster>;

const MAX_REDIRECT_URIS = 10;
const MAX_CUSTOM = 50;
// A PEM or JWK public key is well under this; a pasted certificate chain would not be.
const MAX_PASTED_KEY = 16_384;

const unique = <T>(values: T[]) => new Set(values).size === values.length;

/** How the tool proves itself to the token endpoint: its key set address, or a pasted key. */
export const LtiToolKeyInput = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('jwks_url'), url: ContentUrl }),
  z.strictObject({ kind: z.literal('public_key'), key: z.string().min(1).max(MAX_PASTED_KEY) }),
]);

const Custom = z
  .record(
    // Sent as they are: some tools ask for names like courseId, and courseid is another one.
    z.string().regex(/^[A-Za-z0-9_]{1,64}$/, 'Use letters from A to Z, 0-9 and _'),
    z.string().max(1024).refine(manyLines, NO_CONTROL),
  )
  .refine((custom) => Object.keys(custom).length <= MAX_CUSTOM, `At most ${MAX_CUSTOM}`);

const toolFields = {
  name: z.string().trim().min(1).max(200).refine(oneLine, NO_CONTROL),
  /** The tool's OIDC login initiation address. */
  loginUrl: ContentUrl,
  /** Where the tool takes the launch; each is matched exactly. */
  redirectUris: z.array(ContentUrl).min(1).max(MAX_REDIRECT_URIS).refine(unique, 'Each once'),
  /** Where a course of this tool starts unless the course says otherwise. */
  targetLinkUri: ContentUrl,
  /** Optional Deep Linking target. Without it the tool accepts pasted addresses only. */
  deepLinkUrl: ContentUrl.nullish(),
  key: LtiToolKeyInput,
  /** Sent to the tool with every launch, as LTI custom parameters. */
  custom: Custom,
  allowedFields: z.array(LtiField).refine(unique, 'Each once'),
  /** Left out: off for a new tool, and as it is for one that is changed. */
  roster: LtiRoster.optional(),
};

export const LtiToolInput = z.strictObject({
  ...toolFields,
  name: toolFields.name.refine(canBeSeen, NOT_SEEN),
  custom: toolFields.custom.default({}),
  allowedFields: toolFields.allowedFields.default([]),
});
export type LtiToolInput = z.infer<typeof LtiToolInput>;

export const AddLtiToolBody = LtiToolInput.extend({
  /** Made by the page for one tool. Sent again, no second tool is registered. */
  addKey: z.guid().toLowerCase().optional(),
});
export type AddLtiToolBody = z.infer<typeof AddLtiToolBody>;

export const LtiToolChange = z
  .strictObject({
    ...toolFields,
    /** What the caller saw before: if a changed field no longer matches, nothing is saved (409). */
    was: z
      .strictObject({
        allowedFields: toolFields.allowedFields,
        redirectUris: toolFields.redirectUris,
        custom: toolFields.custom,
        loginUrl: toolFields.loginUrl,
        targetLinkUri: toolFields.targetLinkUri,
        deepLinkUrl: toolFields.deepLinkUrl,
        roster: toolFields.roster,
      })
      .partial()
      .refine(
        (was) => Object.values(was).some((value) => value !== undefined),
        'Include at least one previously seen field',
      ),
  })
  .partial()
  .refine(
    (change) => Object.keys(change).some((field) => field !== 'was'),
    'Change at least one field',
  );
export type LtiToolChange = z.infer<typeof LtiToolChange>;

export const LtiToolParams = z.object({ toolId: z.guid() });

/** What the admin enters at the tool so it knows this LMS. */
export const LtiPlatformDetails = z.object({
  issuer: z.string(),
  clientId: z.guid(),
  deploymentId: z.guid(),
  authenticationUrl: z.string(),
  tokenUrl: z.string(),
  jwksUrl: z.string(),
});

export const LtiTool = z.object({
  id: z.guid(),
  name: z.string(),
  loginUrl: z.string(),
  redirectUris: z.array(z.string()),
  targetLinkUri: z.string(),
  /** Optional Deep Linking target. Without it the tool accepts pasted addresses only. */
  deepLinkUrl: z.string().nullish(),
  key: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('jwks_url'), url: z.string() }),
    z.object({ kind: z.literal('public_key'), key: z.record(z.string(), z.string()) }),
  ]),
  custom: z.record(z.string(), z.string()),
  allowedFields: z.array(LtiField),
  /** An older API leaves it out. */
  roster: LtiRoster.optional(),
  /** It was installed from a file, which gives its addresses. Said only in the list. */
  addon: z
    .object({
      maker: z.string(),
      domain: z.string(),
      /** Nothing of it works now: an admin paused it, or the server no longer allows its hosts. */
      stopped: z.enum(['paused', 'not_listed']).optional(),
    })
    .optional(),
  platform: LtiPlatformDetails,
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type LtiTool = z.infer<typeof LtiTool>;

export const LtiToolList = z.object({
  items: z.array(LtiTool),
  /**
   * Whether this install sends anything about a person to a tool at all. Where it does not, a
   * tool's `allowedFields` change nothing.
   */
  sharesPersonData: z.boolean(),
  /** Whoever runs the server allows add-ons, so one can be installed from a file. */
  takesAddons: z.literal(true).optional(),
});
export type LtiToolList = z.infer<typeof LtiToolList>;

/**
 * What calling a saved tool's addresses showed. `answers`: also when it was with an error, as many
 * tools do without a learner. `not_allowed`: the address leads to the LMS server itself.
 */
export const LtiToolCheck = z.object({
  login: z.enum(['answers', 'not_found', 'unreachable', 'not_allowed']),
  key: z.enum(['usable', 'pasted', 'no_usable_key', 'unreachable', 'not_allowed']),
});
export type LtiToolCheck = z.infer<typeof LtiToolCheck>;

/**
 * A tool as a course author picks it: only its name. `isOff`: this install opens no tools now, so
 * the names are only for what is in a course already. An older API leaves it out.
 */
export const LtiToolChoices = z.object({
  items: z.array(
    z.object({
      id: z.guid(),
      name: z.string(),
      /** Whether it ever sent this company a finished result. An older API leaves it out. */
      hasResults: z.boolean().optional(),
      /** Whether this tool offers a content picker to authors. */
      canChoose: z.boolean().optional(),
      /** An add-on that is stopped: nobody can open it now. */
      isStopped: z.literal(true).optional(),
    }),
  ),
  isOff: z.boolean().optional(),
});
export type LtiToolChoices = z.infer<typeof LtiToolChoices>;

export const LtiPlatformKey = z.object({
  kid: z.guid(),
  createdAt: Timestamp,
  signsFrom: Timestamp,
  signsUntil: Timestamp.nullable(),
  publishedUntil: Timestamp.nullable(),
});
export type LtiPlatformKey = z.infer<typeof LtiPlatformKey>;

export const LtiPlatformKeyList = z.object({ items: z.array(LtiPlatformKey) });

export const ChoiceParams = z.object({ choiceId: z.guid() });
export const ChoiceStart = z.object({
  launchId: z.guid(),
  startUrl: ContentUrl,
  startKey: z.string().min(1),
});
export type ChoiceStart = z.infer<typeof ChoiceStart>;
export const ChoiceResult = z.discriminatedUnion('status', [
  z.object({ status: z.literal('chosen'), title: z.string(), url: ContentUrl }),
  z.object({ status: z.enum(['waiting', 'empty', 'error', 'expired']) }),
]);
export type ChoiceResult = z.infer<typeof ChoiceResult>;

export const CHOICE_EXPIRED = 'The time to use this choice ran out. Choose the content again.';
