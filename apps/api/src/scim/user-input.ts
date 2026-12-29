import { z } from 'zod';
import { NewPersonBody, wholeCharacters } from '@open-lms/contracts';
import { type ScimAttributes } from '@open-lms/db';
import { attributeValue } from './invalid-values.js';
import {
  checkDisplayName,
  fullName,
  type NameCheck,
  NameParts,
  patchedName,
  PersonName,
  PersonNameIfAny,
} from './names.js';
import {
  attributePath,
  attributes,
  ExternalId,
  patchOperations,
  ScimError,
  USER_SCHEMA,
} from './protocol.js';

// Identifiers are never repaired, since that could combine distinct accounts.
const Address = NewPersonBody.shape.email.refine(wholeCharacters);
const UserName = z
  .string()
  .refine(wholeCharacters)
  .trim()
  .min(1)
  .max(512)
  .regex(/^[^\p{Cc}]*$/u);
const Active = z.union([
  z.boolean(),
  z
    .string()
    .toLowerCase()
    .pipe(z.enum(['true', 'false']))
    .transform((value) => value === 'true'),
]);
const Email = attributes({
  value: Address,
  type: z.string().toLowerCase().optional(),
  primary: z.boolean().optional(),
});
const MAX_EMAILS = 20;
const Emails = z.array(Email).max(MAX_EMAILS);
const Input = attributes({
  schemas: z
    .array(z.string())
    .refine((values) => values.includes(USER_SCHEMA))
    .optional(),
  userName: UserName,
  externalId: ExternalId.nullish(),
  displayName: PersonNameIfAny,
  name: NameParts.nullish(),
  emails: Emails.nullish(),
  active: Active.optional(),
});

function workEmail(emails: z.infer<typeof Emails>, userName: string) {
  const work = emails.find((email) => email.type === 'work');
  const primary = emails.find((email) => email.primary);
  return (work ?? primary ?? emails[0])?.value ?? attributeValue('emails', Address, userName);
}

function userAttributes(input: z.infer<typeof Input>, defaultActive: boolean): ScimAttributes {
  return {
    userName: input.userName,
    email: workEmail(input.emails ?? [], input.userName),
    name: input.name && Object.keys(input.name).length ? input.name : null,
    displayName: input.displayName ?? null,
    externalId: input.externalId ?? null,
    active: input.active ?? defaultActive,
  };
}

// Only POST and PUT infer a display name. PATCH must preserve unassigned values.
export function userInput(body: unknown, defaultActive = true): ScimAttributes {
  const input = Input.parse(body);
  input.displayName ??= attributeValue('name', PersonName.nullable(), fullName(input.name ?? null));
  return userAttributes(input, defaultActive);
}

const EMAIL_PATH = /^emails(?:\[\s*type\s+eq\s*"work"\s*\])?(?:\.value)?$/;
const invalidPath = () => new ScimError(400, 'invalidPath', 'Unsupported User attribute path');

type Draft = z.infer<typeof Input> & NameCheck & { displayNameCheck: NameCheck };
type Op = ReturnType<typeof patchOperations>[number]['op'];

function setName(draft: Draft, path: string, op: Op, value: unknown) {
  const parts = { ...draft.name };
  const key = (['givenName', 'familyName', 'formatted'] as const).find(
    (field) => path === `name.${field.toLowerCase()}`,
  );
  if (key) {
    if (op === 'remove') {
      delete parts[key];
    } else {
      const next = patchedName(draft, `name.${key}`, value, parts[key]);
      if (next !== undefined) {
        parts[key] = next;
      }
    }
    draft.name = parts;
  } else if (path === 'name') {
    // A PATCH replacement leaves omitted sub-attributes intact (RFC 7644 §3.5.2.3).
    draft.name = op === 'remove' ? null : { ...parts, ...attributeValue('name', NameParts, value) };
  } else {
    throw invalidPath();
  }
}

// The first occurrence wins, except that the untyped stored address takes the type
// of a repeated entry, so an explicit work entry keeps it the sign-in email.
function uniqueEmails(emails: z.infer<typeof Emails>) {
  const seen = new Map<string, z.infer<typeof Email>>();
  for (const email of emails) {
    const kept = seen.get(email.value.toLowerCase());
    if (!kept) {
      seen.set(email.value.toLowerCase(), { ...email });
    } else if (kept.type === undefined && email.type !== undefined) {
      kept.type = email.type;
    }
  }
  if (seen.size > MAX_EMAILS) {
    throw new ScimError(400, 'invalidValue', `A User may have at most ${MAX_EMAILS} emails`);
  }
  return [...seen.values()];
}

function setEmail(draft: Draft, key: string, op: Op, value: unknown) {
  if (op === 'remove') {
    draft.emails = [];
  } else if (key === 'emails') {
    const emails = attributeValue('emails', Emails, value);
    draft.emails = op === 'add' ? uniqueEmails([...(draft.emails ?? []), ...emails]) : emails;
  } else {
    const address =
      key.endsWith('.value') || typeof value === 'string'
        ? attributeValue('emails.value', Address, value)
        : attributeValue('emails', Email, value).value;
    draft.emails = [{ type: 'work', value: address }];
  }
  if (!draft.emails.length) {
    throw new ScimError(400, 'mutability', 'A User must have a work email');
  }
}

function requiredLogin(op: Op, value: unknown) {
  if (op === 'remove') {
    throw new ScimError(400, 'mutability', 'A User must have a userName');
  }
  return attributeValue('userName', UserName, value);
}

function apply(draft: Draft, op: Op, path: string, value: unknown) {
  const remove = op === 'remove';
  const key = attributePath(path, USER_SCHEMA);
  if (EMAIL_PATH.test(key)) {
    return setEmail(draft, key, op, value);
  }
  switch (key) {
    case 'username':
      draft.userName = requiredLogin(op, value);
      return;
    case 'externalid':
      draft.externalId = remove ? null : attributeValue('externalId', ExternalId, value);
      return;
    case 'displayname':
      draft.displayName = remove
        ? null
        : patchedName(draft.displayNameCheck, 'displayName', value, draft.displayName);
      return;
    case 'active':
      // Taking the flag away says neither on nor off, so it turns nobody on or off.
      draft.active = remove ? draft.active : attributeValue('active', Active, value);
      return;
    default:
      setName(draft, key, op, value);
  }
}

const Values = z.record(z.string(), z.unknown());

// Entra sends a pathless object, even for a single active flag. Validate each edit
// on a private draft without normalising stored fields that the PATCH didn't touch.
export function userPatch(existing: ScimAttributes, body: unknown): ScimAttributes {
  const draft: Draft = {
    userName: existing.userName,
    externalId: existing.externalId,
    name: existing.name,
    // Keep the stored address ahead of added primary addresses unless a work email is supplied.
    emails: [{ value: existing.email, primary: true }],
    displayName: existing.displayName,
    displayNameCheck: {},
  };
  for (const { op, path, value } of patchOperations(body)) {
    if (path) {
      apply(draft, op, path, value);
      continue;
    }
    const fields = Object.entries(Values.parse(value)).filter(
      ([key]) => key.toLowerCase() !== 'id',
    );
    if (!fields.length) {
      throw invalidPath();
    }
    for (const [field, data] of fields) {
      apply(draft, op, field, data);
    }
  }
  if (draft.active === false) {
    return userAttributes(draft, existing.active);
  }
  draft.checkName?.();
  const changed = userAttributes(draft, existing.active);
  checkDisplayName(draft.displayNameCheck, changed, existing);
  return changed;
}
