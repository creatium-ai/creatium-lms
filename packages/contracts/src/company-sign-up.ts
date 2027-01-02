import { z } from 'zod';
import { CompanySlug } from './company-sign-in.js';
import { NO_INVISIBLE_CHARACTERS } from './groups.js';
import { InvitePasswordBody } from './invites.js';
import { NewPersonBody } from './people.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';
import { CompleteSetup } from './setup.js';

export const CompanySignUpStatus = z.object({
  enabled: z.literal(true),
  /** True when nobody could sign in by emailed code here. Hide "Skip for now" then. */
  passwordRequired: z.boolean(),
});
export type CompanySignUpStatus = z.infer<typeof CompanySignUpStatus>;

export const CompanyAddressSuggestion = z.object({ slug: CompanySlug });
export type CompanyAddressSuggestion = z.infer<typeof CompanyAddressSuggestion>;

/** A password never travels with the request for a code, including a resend. */
export const CompanySignUpBody = z.strictObject({
  name: CompleteSetup.shape.name
    .regex(NO_INVISIBLE_CHARACTERS)
    .regex(/^[^\p{Zl}\p{Zp}]*$/u)
    .refine(canBeSeen, NOT_SEEN),
  email: NewPersonBody.shape.email,
  slug: CompanySlug,
});
export type CompanySignUpBody = z.infer<typeof CompanySignUpBody>;

/** A fresh id for every request, including when the email already belongs to someone. */
export const CompanySignUpResponse = z.object({ id: z.uuid() });
export type CompanySignUpResponse = z.infer<typeof CompanySignUpResponse>;

/** Asked before the password screen, so a wrong code shows at once. */
export const CheckCompanySignUpBody = z.strictObject({
  id: CompanySignUpResponse.shape.id.toLowerCase(),
  code: z.string().regex(/^[0-9]{6}$/),
});
export type CheckCompanySignUpBody = z.infer<typeof CheckCompanySignUpBody>;

/** A right code is used up by the check. This long secret takes its place, and works once. */
const SignUpProof = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/**
 * Said only for a right code. `existing`: the email has an account, so they sign in. When it was in
 * no LMS, the company they typed is made by then. A missing or unusable pass can still fall back to ordinary sign-in.
 */
export const CheckCompanySignUpResponse = z.union([
  z.object({ proof: SignUpProof }),
  z.object({ existing: z.literal(true), signInPass: z.string().optional() }),
]);
export type CheckCompanySignUpResponse = z.infer<typeof CheckCompanySignUpResponse>;

/** `proof` from the check, or the `code` itself when it was never checked. Exactly one of them. */
export const ConfirmCompanySignUpBody = CheckCompanySignUpBody.partial({ code: true })
  .extend({
    proof: SignUpProof.optional(),
    /** Left out, the person signs in with a code sent to their email. */
    password: InvitePasswordBody.shape.password.optional(),
  })
  .refine(({ code, proof }) => (code === undefined) !== (proof === undefined), {
    path: ['code'],
    message: 'Give either the code or the proof',
  });
export type ConfirmCompanySignUpBody = z.infer<typeof ConfirmCompanySignUpBody>;

/** Wire format only. Keycloak verifies and consumes the pass. Keep it within 255 characters. */
export const CompanySignInPass = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,176}\.\d{10}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/);

/** A missing or unusable pass can still fall back to ordinary sign-in. */
export const ConfirmCompanySignUpResponse = z.object({
  ok: z.literal(true),
  signInPass: z.string().optional(),
});
export type ConfirmCompanySignUpResponse = z.infer<typeof ConfirmCompanySignUpResponse>;
