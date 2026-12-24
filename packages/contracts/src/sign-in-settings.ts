import { z } from 'zod';

const providers = z.strictObject({
  emailCode: z.boolean(),
  google: z.boolean(),
  sso: z.boolean(),
});
const policy = providers.extend({
  password: z.boolean(),
  adminMfa: z.boolean(),
  version: z.int().nonnegative(),
});

/** Accept only complete snapshots and leave at least one way in. */
export const UpdateSignInSettings = policy.refine(
  ({ password, emailCode, google, sso }) => password || emailCode || google || sso,
  'Keep at least one sign-in method enabled.',
);
export type UpdateSignInSettings = z.infer<typeof UpdateSignInSettings>;

export const SignInSettings = policy.extend({
  available: providers,
  editable: z.boolean(),
  mfaRequired: z.boolean(),
});
export type SignInSettings = z.infer<typeof SignInSettings>;
