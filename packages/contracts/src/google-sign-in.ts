import { z } from 'zod';
import { CompanySignUpBody } from './company-sign-up.js';
import { InviteOpenParams } from './invites.js';

/** What a page needs to send someone to Google. The secret never leaves the API. */
export const GoogleSignInStatus = z.object({ clientId: z.string(), authorizeUrl: z.url() });
export type GoogleSignInStatus = z.infer<typeof GoogleSignInStatus>;

const Random = z.string().regex(/^[\w-]{43,128}$/);

/**
 * What Google sent back, with what only the browser that started kept. `signUp` and `invite` say
 * where the person pressed the button: on the sign-up page, or on the page of that invite.
 */
export const GoogleSignInBody = z
  .strictObject({
    code: z.string().min(1).max(2048),
    verifier: Random,
    nonce: Random,
    signUp: z.literal(true).optional(),
    invite: InviteOpenParams.shape.token.optional(),
  })
  .refine(({ signUp, invite }) => !signUp || invite === undefined, 'Give only one of the two');
export type GoogleSignInBody = z.infer<typeof GoogleSignInBody>;

/** Signed by the API. It says whose address Google proved, for the last step of a sign-up. */
const GoogleTicket = z
  .string()
  .max(1500)
  .regex(/^[\w-]+\.[\w-]{43}$/);

/** The same answer as a right emailed code gives: a pass for this one sign-in. */
const SignedIn = z.object({
  kind: z.literal('sign_in'),
  email: z.string(),
  signInPass: z.string().optional(),
});

/**
 * `code`: this account needs an emailed code or its password. `use_email`: Google does not look
 * after this address, so its word is not enough. `no_account`: nobody here has it. `refused`: a
 * company's own sign-in decides, or an invite waits. `other_email`: the invite is somebody else's.
 */
export const GoogleSignInResponse = z.discriminatedUnion('kind', [
  SignedIn,
  z.object({ kind: z.literal('code'), email: z.string() }),
  z.object({ kind: z.literal('company'), email: z.string(), ticket: GoogleTicket }),
  z.object({ kind: z.enum(['use_email', 'no_account', 'refused', 'other_email']) }),
]);
export type GoogleSignInResponse = z.infer<typeof GoogleSignInResponse>;

/** The company of someone new, whose address Google has proved. */
export const GoogleCompanyBody = CompanySignUpBody.pick({ name: true, slug: true }).extend({
  ticket: GoogleTicket,
});
export type GoogleCompanyBody = z.infer<typeof GoogleCompanyBody>;

export const GoogleCompanyResponse = SignedIn;
export type GoogleCompanyResponse = z.infer<typeof GoogleCompanyResponse>;
