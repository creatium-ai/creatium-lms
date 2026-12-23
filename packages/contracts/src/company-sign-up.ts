import { z } from 'zod';
import { CompanySlug } from './company-sign-in.js';
import { NO_INVISIBLE_CHARACTERS } from './groups.js';
import { InvitePasswordBody } from './invites.js';
import { NewPersonBody } from './people.js';
import { CompleteSetup } from './setup.js';

export const CompanySignUpStatus = z.object({ enabled: z.literal(true) });
export type CompanySignUpStatus = z.infer<typeof CompanySignUpStatus>;

export const CompanyAddressSuggestion = z.object({ slug: CompanySlug });
export type CompanyAddressSuggestion = z.infer<typeof CompanyAddressSuggestion>;

/** A password never travels with the request for a code, including a resend. */
export const CompanySignUpBody = z.strictObject({
  name: CompleteSetup.shape.name.regex(NO_INVISIBLE_CHARACTERS).regex(/^[^\p{Zl}\p{Zp}]*$/u),
  email: NewPersonBody.shape.email,
  slug: CompanySlug,
});
export type CompanySignUpBody = z.infer<typeof CompanySignUpBody>;

/** A fresh id for every request, including when the email already belongs to someone. */
export const CompanySignUpResponse = z.object({ id: z.uuid() });
export type CompanySignUpResponse = z.infer<typeof CompanySignUpResponse>;

export const ConfirmCompanySignUpBody = InvitePasswordBody.extend({
  id: CompanySignUpResponse.shape.id.toLowerCase(),
  code: z.string().regex(/^[0-9]{6}$/),
});
export type ConfirmCompanySignUpBody = z.infer<typeof ConfirmCompanySignUpBody>;

export const ConfirmCompanySignUpResponse = z.object({ ok: z.literal(true) });
export type ConfirmCompanySignUpResponse = z.infer<typeof ConfirmCompanySignUpResponse>;
