import { z } from 'zod';
import { CompanySlug } from './company-sign-in.js';
import { CheckCompanySignUpBody, CompanySignUpResponse } from './company-sign-up.js';
import { InviteOpenParams, MailOutcome } from './invites.js';
import { NewPersonBody } from './people.js';
import { isPublicMail } from './public-mail.js';

export const REGISTRATION_LIMITS = {
  domains: 20,
  /** How long somebody waits for an admin. After it they ask again. */
  waitingDays: 30,
  /** The most that are shown at once. */
  shown: 100,
} as const;

/** A part of a name on the internet, and the last one, which is never a number. */
const PART = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const DOMAIN = new RegExp(`^(?:${PART}\\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])$`);

/** What comes after the @ of a work address. */
export const WorkDomain = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(DOMAIN)
  .refine((domain) => !isPublicMail(domain), 'Anybody can have an address there');

const Choices = z.object({
  /** Whether people may join by themselves. */
  enabled: z.boolean(),
  /** Whether an admin says yes to each of them first. */
  needsApproval: z.boolean(),
  /** A work address at one of these is needed. A name under a domain is a domain of its own. */
  domains: z.array(z.string()),
  /** One more after each change. */
  revision: z.int().nonnegative(),
});

export const CompanyRegistration = Choices.extend({
  /** What keeps it from being turned on here. `own_sign_in`: people come in through that service. */
  blocked: z.enum(['not_set_up', 'own_sign_in']).nullable(),
  /** What comes after the @ of whoever asks. With any other domain, an admin approves each person. */
  ownDomain: z.string(),
});
export type CompanyRegistration = z.infer<typeof CompanyRegistration>;

/** `revision` is the one the sender saw: a save from an older page is refused. */
export const CompanyRegistrationBody = z
  .strictObject({
    ...Choices.shape,
    domains: z.array(WorkDomain).max(REGISTRATION_LIMITS.domains),
  })
  .refine(({ enabled, domains }) => !enabled || domains.length > 0, {
    path: ['domains'],
    message: 'Add a domain first',
  });
export type CompanyRegistrationBody = z.infer<typeof CompanyRegistrationBody>;

export const WaitingToJoin = z.object({
  id: z.uuid(),
  email: z.string(),
  askedAt: z.iso.datetime(),
});
export type WaitingToJoin = z.infer<typeof WaitingToJoin>;

export const WaitingToJoinList = z.object({
  /** The longest wait first. */
  items: z.array(WaitingToJoin),
  total: z.int().nonnegative(),
});
export type WaitingToJoinList = z.infer<typeof WaitingToJoinList>;

export const WaitingToJoinParams = z.object({ id: z.uuid() });

/** `mail`: how the invite went. Null for somebody who was in already. */
export const ApproveJoinResponse = z.object({ mail: MailOutcome.nullable() });
export type ApproveJoinResponse = z.infer<typeof ApproveJoinResponse>;

/** From somebody who is not signed in. */
export const JoinCompanyBody = z.strictObject({
  company: CompanySlug,
  email: NewPersonBody.shape.email,
});
export type JoinCompanyBody = z.infer<typeof JoinCompanyBody>;

/** Always the same: nobody learns from it whether the company or the person is here. */
export const JoinCompanyResponse = CompanySignUpResponse;
export type JoinCompanyResponse = z.infer<typeof JoinCompanyResponse>;

const LONG_FIRST = 'BCDFGHJKMNPQRSTVWXYZ';
/**
 * The longer code after several wrong tries. It has no characters that look alike, and starts with
 * a letter, so its first characters are never a whole code of six digits.
 */
export const LONG_CODE = {
  length: 10,
  first: LONG_FIRST,
  others: `${LONG_FIRST}23456789`,
} as const;
const JOIN_CODE = new RegExp(
  `^(?:[0-9]{6}|[${LONG_CODE.first}][${LONG_CODE.others}]{${LONG_CODE.length - 1}})$`,
);

/** Six digits, or the longer code. */
export const CheckJoinBody = CheckCompanySignUpBody.extend({
  code: z.string().trim().toUpperCase().regex(JOIN_CODE),
});
export type CheckJoinBody = z.infer<typeof CheckJoinBody>;

/** For a right code only. `token` opens the same page as the link of an invite. */
export const CheckJoinResponse = z.union([
  z.object({ token: InviteOpenParams.shape.token }),
  z.object({ waiting: z.literal(true) }),
]);
export type CheckJoinResponse = z.infer<typeof CheckJoinResponse>;
