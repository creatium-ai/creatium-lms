export const METHODS = ['emailCode', 'password', 'google', 'sso'] as const;
export const LABELS = {
  emailCode: 'Email code',
  password: 'Email and password',
  google: 'Google',
  sso: 'Company SSO',
  adminMfa: 'Authenticator app',
};
export type Option = keyof typeof LABELS;
export const NOTES = {
  emailCode: 'A 6-digit code sent by email',
  password: 'A password each person chooses',
  google: 'People use their Google account',
  sso: 'Microsoft Entra, Okta or another provider',
  adminMfa: 'A second code for admins, IT admins and auditors',
};
export const ERRORS = {
  verification: 'Sign in with an authenticator code before enabling administrator MFA.',
  password: 'Keep email and password on when the authenticator app is required.',
  last: 'Keep at least one connected sign-in method on.',
  conflict: 'Another admin changed these settings. Reload to see the latest version.',
  refused: 'Access changed. Reload to check your permissions.',
  invalid: 'This combination is unavailable. Check your connections and try again.',
  failed: 'We could not confirm this change. Reload to check your settings.',
};
export const GUIDES = {
  emailCode: {
    title: 'Set up email codes',
    doc: 'deploy.md#sign-in-with-an-emailed-code',
    steps: [
      'Ask your server administrator to configure the sender and SMTP delivery in the LMS realm in Keycloak.',
      'Install the email code provider and set LMS_EMAIL_CODE=true. For invitations, also configure LMS_INVITE_EMAIL_CODE on Keycloak and the API.',
      'Reload these settings, enable email codes and test delivery with a test account.',
    ],
  },
  google: {
    title: 'Connect Google',
    doc: 'sign-in-providers.md#google',
    steps: [
      'In Keycloak, add Google under Identity providers in the LMS realm. Set LMS_SIGN_IN_GOOGLE_ALIAS to its alias.',
      'Register the redirect URI shown there in your Google OAuth web client.',
      'Save the client ID and secret in Keycloak. Select “LMS after SSO” as the post-login flow and reload these settings.',
    ],
  },
  sso: {
    title: 'Connect company SSO',
    doc: 'sign-in-providers.md',
    steps: [
      'Register the LMS with your company’s OpenID Connect or SAML provider.',
      'Add the provider in Keycloak, register its redirect address with your company and set LMS_SIGN_IN_SSO_ALIAS to its alias.',
      'Map the verified email and select “LMS after SSO” as the post-login flow. Reload these settings.',
    ],
  },
};
