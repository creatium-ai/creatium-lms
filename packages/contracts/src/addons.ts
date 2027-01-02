import { z } from 'zod';
import { ContentUrl } from './courses/content.js';
import { oneLine, NO_CONTROL } from './courses/course.js';
import { LtiField, LtiRoster, LtiTool, LtiToolInput } from './lti.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';
import { WEBHOOK_EVENTS, WebhookEvent, WebhookUrl } from './webhooks.js';

export const ADDON_LIMITS = { file: 65_536, name: 200, description: 500, icon: 32_768 } as const;

/** The name LTI has for the part about the tool. */
export const TOOL_PART = 'https://purl.imsglobal.org/spec/lti-tool-configuration';
const ROSTER_SCOPE = 'https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly';
const ROLES_CLAIM = 'https://purl.imsglobal.org/spec/lti/claim/roles';
const NAME_CLAIMS: readonly string[] = ['name', 'given_name', 'family_name'];

const Name = z
  .string()
  .trim()
  .min(1)
  .max(ADDON_LIMITS.name)
  .refine(oneLine, NO_CONTROL)
  .refine(canBeSeen, NOT_SEEN);
/** A PNG in the file itself. An address would tell another site who looks at it. */
const Icon = z
  .string()
  .max(ADDON_LIMITS.icon)
  .regex(/^data:image\/png;base64,[A-Za-z\d+/]+={0,2}$/);
const Word = z.string().max(2048);
const ONCE = 'Each once';
const each = <T>(values: readonly T[]): boolean => new Set(values).size === values.length;

/**
 * An add-on as its maker describes it: the format LTI has for a tool, and a part of our own. It has
 * addresses and wishes, and nothing that runs. What we do not know is left out, so nothing in the
 * file is kept or used that the admin was not told of.
 */
export const AddonFile = z.object({
  client_name: Name,
  initiate_login_uri: ContentUrl,
  redirect_uris: LtiToolInput.shape.redirectUris,
  jwks_uri: ContentUrl,
  /** The services it wants, with a space between them. */
  scope: z.string().max(4096).default(''),
  [TOOL_PART]: z.object({
    /** What we know the add-on by: a company has one of each. */
    domain: z
      .string()
      .trim()
      .toLowerCase()
      .max(253)
      .regex(/^[a-z\d.-]+$/),
    description: z
      .string()
      .trim()
      .max(ADDON_LIMITS.description)
      .refine(oneLine, NO_CONTROL)
      .optional(),
    target_link_uri: ContentUrl,
    custom_parameters: LtiToolInput.shape.custom,
    claims: z.array(Word).max(50).default([]),
    messages: z
      .array(z.object({ type: Word, target_link_uri: ContentUrl.optional() }))
      .max(20)
      .default([]),
  }),
  open_lms_addon: z.object({
    /** Who makes it. Learners see this. */
    maker: Name,
    /** Shown where a lesson of it is added. */
    icon: Icon.optional(),
    webhook: z
      .object({
        url: WebhookUrl,
        events: z.array(WebhookEvent).min(1).max(WEBHOOK_EVENTS.length).refine(each, ONCE),
      })
      .optional(),
  }),
});
export type AddonFile = z.infer<typeof AddonFile>;

/** What it may be told and may read: what its file asks for, or what an admin allows of that. */
export const AddonAccess = z.strictObject({
  fields: z.array(LtiField).refine(each, ONCE),
  roster: LtiRoster,
  events: z.array(WebhookEvent).refine(each, ONCE),
});
export type AddonAccess = z.infer<typeof AddonAccess>;

const ROSTER_ORDER = LtiRoster.options;

/** What the file asks for, in the order the admin reads it. */
export function addonAsks(file: AddonFile): AddonAccess {
  const { claims } = file[TOOL_PART];
  const email = claims.includes('email');
  const readsPeople = file.scope.split(/\s+/).includes(ROSTER_SCOPE);
  // The service says nothing about emails, so they are asked for by asking for one's own.
  const people = email ? 'emails' : 'names';
  const wished = file.open_lms_addon.webhook?.events ?? [];
  return {
    fields: LtiField.options.filter(
      (field) =>
        ({
          name: claims.some((claim) => NAME_CLAIMS.includes(claim)),
          email,
          roles: claims.includes(ROLES_CLAIM),
        })[field],
    ),
    roster: readsPeople ? people : 'off',
    events: WEBHOOK_EVENTS.filter((event) => wished.includes(event)),
  };
}

/** Whether all that is allowed was asked for. */
export const isWithinAsks = (allowed: AddonAccess, asked: AddonAccess): boolean =>
  allowed.fields.every((field) => asked.fields.includes(field)) &&
  allowed.events.every((event) => asked.events.includes(event)) &&
  ROSTER_ORDER.indexOf(allowed.roster) <= ROSTER_ORDER.indexOf(asked.roster);

const lowestRoster = (one: LtiRoster, other: LtiRoster): LtiRoster =>
  ROSTER_ORDER.indexOf(one) <= ROSTER_ORDER.indexOf(other) ? one : other;

/** What is left of `allowed` when it can be no more than `asked`. */
export const cutToAsks = (allowed: AddonAccess, asked: AddonAccess): AddonAccess => ({
  fields: asked.fields.filter((field) => allowed.fields.includes(field)),
  roster: lowestRoster(allowed.roster, asked.roster),
  events: asked.events.filter((event) => allowed.events.includes(event)),
});

/** What `now` has that `before` had not. `roster` is the new choice as a whole. */
export const addedTo = (before: AddonAccess, now: AddonAccess): AddonAccess => ({
  fields: now.fields.filter((field) => !before.fields.includes(field)),
  roster: lowestRoster(now.roster, before.roster) === now.roster ? 'off' : now.roster,
  events: now.events.filter((event) => !before.events.includes(event)),
});

/** The part of an outside tool that its file gives. */
export function addonTool(file: AddonFile) {
  const part = file[TOOL_PART];
  const picker = part.messages.find(({ type }) => type === 'LtiDeepLinkingRequest');
  return {
    name: file.client_name,
    loginUrl: file.initiate_login_uri,
    redirectUris: file.redirect_uris,
    targetLinkUri: part.target_link_uri,
    deepLinkUrl: picker && (picker.target_link_uri ?? part.target_link_uri),
    key: { kind: 'jwks_url' as const, url: file.jwks_uri },
    custom: part.custom_parameters,
  };
}

/** What names the add-on: its domain, and what it says of itself. */
export const addonAbout = (file: AddonFile) => {
  const { domain, description } = file[TOOL_PART];
  return { domain, maker: file.open_lms_addon.maker, ...(description && { description }) };
};

/** The values of its maker that are kept and sent back. Nothing when it has none. */
export const addonCustom = (file: AddonFile) => {
  const { custom } = addonTool(file);
  return Object.keys(custom).length > 0 ? { custom } : {};
};

/** What a new file changes, apart from what the add-on may know. */
export const AddonChange = z.enum([
  'maker',
  'addresses',
  'key',
  'values',
  'look',
  'webhook_address',
  'webhook_gone',
]);
export type AddonChange = z.infer<typeof AddonChange>;

/** How the file differs from the add-on that is there. */
export const AddonUpdate = z.object({
  /** What it is called here, which the file does not change. */
  name: z.string(),
  /** What it may know now. */
  has: AddonAccess,
  /** What it did not ask for before. */
  wants: AddonAccess,
  changes: z.array(AddonChange),
  /** The hosts it opens at that it did not open at before. Left out when there are none. */
  opensAt: z.array(z.string()).optional(),
  /** How many lessons and library items do not move with it. Left out when all do. */
  staying: z.int().positive().optional(),
  /** The host its key is at now. Left out when it was at the same one. */
  keyAt: z.string().optional(),
  /** The host its webhook messages go to now. Left out when they went there before. */
  toldAt: z.string().optional(),
  /** Stands for all of this. Sent back with the update, which is refused if any of it changed. */
  seen: z.string(),
});
export type AddonUpdate = z.infer<typeof AddonUpdate>;

const FileText = z.string().min(1).max(ADDON_LIMITS.file);
export const ReadAddonBody = z.strictObject({ file: FileText });

/** What is in the file, before anything is added. */
export const AddonRead = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('addon'),
    name: z.string(),
    /** What the file calls it. Its addresses can be elsewhere. */
    domain: z.string(),
    /** The hosts it really runs at, as its addresses say. */
    runsAt: z.array(z.string()),
    /** The host its webhook messages go to. Left out when it has no webhook. */
    toldAt: z.string().optional(),
    maker: z.string(),
    description: z.string().optional(),
    /** As it will be shown: drawn anew, and small. */
    icon: z.string().optional(),
    asks: AddonAccess,
    /** What its file wants sent back each time it opens. Left out when there is nothing. */
    custom: z.record(z.string(), z.string()).optional(),
    /** This server tells add-ons nothing about people, so nothing of it can be allowed. */
    nothingShared: z.literal(true).optional(),
    /** The server has no key to keep the secret of a webhook with. */
    needsKey: z.literal(true).optional(),
    /** The add-on is there, and this is another file of it. */
    update: AddonUpdate.optional(),
  }),
  /** Not a file we can use. `parts`: where it is wrong, for its maker. */
  z.object({ kind: z.literal('wrong'), parts: z.array(z.string()) }),
  /** These parts have an address that does not start with https://. */
  z.object({ kind: z.literal('not_https'), parts: z.array(z.string()) }),
  /** Whoever runs the server has not listed one of its addresses. */
  z.object({ kind: z.literal('not_listed'), hosts: z.array(z.string()) }),
  /** It is there, and the file says nothing new. */
  z.object({ kind: z.literal('there'), name: z.string() }),
]);
export type AddonRead = z.infer<typeof AddonRead>;

/** `allow`: what the admin said yes to. Each is off unless it is here. */
export const InstallAddonBody = z.strictObject({ file: FileText, allow: AddonAccess });
export type InstallAddonBody = z.infer<typeof InstallAddonBody>;

/** `allow`: all that it may know from now on. */
export const UpdateAddonBody = InstallAddonBody.extend({ seen: z.string().min(1).max(100) });
export type UpdateAddonBody = z.infer<typeof UpdateAddonBody>;

/** `paused`: nothing of it works until an admin turns it back on. */
export const AddonPausedBody = z.strictObject({
  paused: z.boolean(),
  /** As it is turned back on: what waited for it is not sent. Left out: it is. */
  dropWaiting: z.boolean().optional(),
});
export type AddonPausedBody = z.infer<typeof AddonPausedBody>;

/** `secret`: of its webhook, when it has a new one. This is the only answer that holds it. */
export const InstalledAddon = z.object({ tool: LtiTool, secret: z.string().min(1).optional() });
export type InstalledAddon = z.infer<typeof InstalledAddon>;

/** The kinds of lesson that add-ons bring, for a course author. Those that are stopped only have a name. */
export const LessonAddons = z.object({
  items: z.array(
    z.object({
      toolId: z.guid(),
      name: z.string(),
      maker: z.string(),
      icon: z.string().optional(),
      /** Nobody can open it now, so no new lesson of it is offered. */
      isStopped: z.literal(true).optional(),
    }),
  ),
});
export type LessonAddons = z.infer<typeof LessonAddons>;
