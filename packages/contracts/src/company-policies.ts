import { z } from 'zod';
import { CoachUrl } from './ai-coach.js';
import { NO_CONTROL, oneLine } from './courses/course.js';
import { ListTotal } from './list-total.js';
import { MAX_POLICY_TEXT, PolicyDoc, PolicyDocInput } from './policy-page.js';
import { searchText } from './search-text.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';
import { NO_HALF_CHARACTER, wholeCharacters } from './whole-characters.js';

export const COMPANY_POLICY_LIMITS = {
  /** Policies one company can have, without those it no longer uses. */
  policies: 20,
  title: 120,
  text: MAX_POLICY_TEXT,
  pageSize: 50,
  maxPageSize: 100,
  cursor: 512,
} as const;

/** The `path` of the 400 when a new version does not say whether people have to accept it again. */
export const SAY_ACCEPT_AGAIN = 'body.acceptAgain';

const Id = z.guid().toLowerCase();
const Count = z.int().nonnegative();
const Time = z.iso.datetime({ offset: true });
/** 0 is a draft. */
const Version = z.int().nonnegative();

const Title = z
  .string()
  .trim()
  .min(1, 'Give it a title')
  .max(COMPANY_POLICY_LIMITS.title)
  .refine(oneLine, NO_CONTROL)
  .refine(wholeCharacters, NO_HALF_CHARACTER)
  .refine(canBeSeen, NOT_SEEN);

const LINE_ENDS = /\r\n?/g;
// Everything but the end of a line and a tab.
const CONTROL = /[^\P{Cc}\n\t]/u;

/** Plain text, shown as it is typed. */
const Text = z
  .string()
  .transform((text) => text.replace(LINE_ENDS, '\n').trim())
  .pipe(
    z
      .string()
      .min(1, 'Write the policy')
      .max(COMPANY_POLICY_LIMITS.text)
      .refine((text) => !CONTROL.test(text), 'Control characters are not allowed')
      .refine(wholeCharacters, NO_HALF_CHARACTER)
      .refine(canBeSeen, NOT_SEEN),
  );

/** The words themselves, written as a page or as plain text, or the page of the company that has them. */
export const CompanyPolicyContent = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('page'), doc: PolicyDocInput }),
  z.strictObject({ kind: z.literal('text'), text: Text }),
  z.strictObject({ kind: z.literal('link'), url: CoachUrl }),
]);
export type CompanyPolicyContent = z.infer<typeof CompanyPolicyContent>;

const Given = {
  title: Title,
  content: CompanyPolicyContent,
  /** Whether people have to accept it before they go on. */
  mustAccept: z.boolean(),
  /** A draft that is not published stays unseen. One that is published stays published. */
  publish: z.boolean(),
};

export const NewCompanyPolicyBody = z.strictObject({
  ...Given,
  /** Send the same one again after a lost answer, and the answer is the policy already made. */
  key: Id,
});
export type NewCompanyPolicyBody = z.infer<typeof NewCompanyPolicyBody>;

export const CompanyPolicyChangesBody = z.strictObject({
  ...Given,
  /** What the sender saw. Refused (409) when it is another by now. */
  revision: Count,
  /** Asked for when the title or the words of a published policy change: that is a new version. */
  acceptAgain: z.boolean().optional(),
});
export type CompanyPolicyChangesBody = z.infer<typeof CompanyPolicyChangesBody>;

/** The draft its sender saw. Refused (409) when it is another by now. */
export const CompanyPolicySeen = z.strictObject({
  revision: z
    .string()
    .regex(/^\d{1,9}$/, 'A whole number')
    .transform(Number),
});

/** The published policy its sender saw, which nobody reads or accepts from now on. */
export const StopPolicyBody = z.strictObject({ revision: Count });
export type StopPolicyBody = z.infer<typeof StopPolicyBody>;

export const CompanyPolicyParams = z.object({ id: Id });

export const CompanyPolicySummary = z.object({
  id: z.guid(),
  title: z.string(),
  mustAccept: z.boolean(),
  version: Version,
  publishedAt: Time.nullable(),
  /** Since when it is no longer used: nobody reads or accepts it, and it stays as it is. */
  stoppedAt: Time.nullable(),
  /** People who need not accept it (again), of all who can sign in. */
  accepted: Count,
  people: Count,
});
export type CompanyPolicySummary = z.infer<typeof CompanyPolicySummary>;

const StoredContent = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('page'), doc: PolicyDoc }),
  z.object({ kind: z.literal('text'), text: z.string() }),
  z.object({ kind: z.literal('link'), url: z.string() }),
]);

export const CompanyPolicy = CompanyPolicySummary.extend({
  content: StoredContent,
  revision: Count,
});
export type CompanyPolicy = z.infer<typeof CompanyPolicy>;

export const CompanyPolicies = z.object({ items: z.array(CompanyPolicySummary) });
export type CompanyPolicies = z.infer<typeof CompanyPolicies>;

/** Left out: everybody. */
export const PolicyPeopleShown = z.enum(['yes', 'no']);
export type PolicyPeopleShown = z.infer<typeof PolicyPeopleShown>;

export const PolicyPeopleQuery = z.strictObject({
  accepted: PolicyPeopleShown.optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(COMPANY_POLICY_LIMITS.maxPageSize)
    .default(COMPANY_POLICY_LIMITS.pageSize),
  cursor: z.string().min(1).max(COMPANY_POLICY_LIMITS.cursor).optional(),
});
export type PolicyPeopleQuery = z.infer<typeof PolicyPeopleQuery>;

const Accepted = {
  /** Null: not yet, or not since people had to accept it again. */
  acceptedAt: Time.nullable(),
  acceptedVersion: Version.nullable(),
};

export const PolicyPerson = z.object({
  id: z.guid(),
  name: z.string().nullable(),
  email: z.string(),
  ...Accepted,
});
export type PolicyPerson = z.infer<typeof PolicyPerson>;

export const PolicyPeople = z.object({
  items: z.array(PolicyPerson),
  nextCursor: z.string().nullable(),
  total: ListTotal,
});
export type PolicyPeople = z.infer<typeof PolicyPeople>;

/** The next policy the caller has to accept, and how many there are with it. */
export const OpenCompanyPolicy = z.object({
  policy: z
    .object({
      id: z.guid(),
      title: z.string(),
      version: Version,
      content: StoredContent,
    })
    .nullable(),
  left: Count,
});
export type OpenCompanyPolicy = z.infer<typeof OpenCompanyPolicy>;

/** The version the person read. Refused (409) when there is a newer one. */
export const AcceptPolicyBody = z.strictObject({ version: z.int().positive() });
export type AcceptPolicyBody = z.infer<typeof AcceptPolicyBody>;

export const MyCompanyPolicy = z.object({
  id: z.guid(),
  title: z.string(),
  /** Null: it has words of its own, which are asked for when it is opened. */
  url: z.string().nullable(),
  /** The one people read now. It can be newer than the one that was accepted. */
  version: Version,
  ...Accepted,
});
export type MyCompanyPolicy = z.infer<typeof MyCompanyPolicy>;

/** `search` finds a few letters anywhere in the title or the words. */
export const MyCompanyPoliciesQuery = z.object({ search: searchText(100).optional() });
export type MyCompanyPoliciesQuery = z.infer<typeof MyCompanyPoliciesQuery>;

export const MyCompanyPolicies = z.object({ items: z.array(MyCompanyPolicy) });
export type MyCompanyPolicies = z.infer<typeof MyCompanyPolicies>;

export const CompanyPolicyText = z.object({
  title: z.string(),
  version: Version,
  content: StoredContent,
});
export type CompanyPolicyText = z.infer<typeof CompanyPolicyText>;
