export const TITLE = 'Ways to sign in';

export const LIST_LABEL = 'Ways to sign in';
/** Beside the closed row. */
export const countText = (count: number): string => `${count} on`;
/** Beside each way: the list holds only the ones that are switched on. */
export const ON = 'On';
export const PASSWORD = 'Email and password';
export const PASSWORD_NOTE = 'An account made for the person, or one from your directory';
export const EMAIL_CODE = 'Emailed code';
export const EMAIL_CODE_NOTE = 'A 6-digit code to the email of an account that has a password here';
export const STRAIGHT = 'Everyone goes straight here, without a sign-in page';
export const shortName = (alias: string): string => `Short name: ${alias}`;

export const UNKNOWN =
  'The list could not be read from the sign-in page. This does not mean sign-in is down: open the LMS in a private window to check.';

/** The row that says how to change the list. */
export const ADD_TITLE = 'Add Google, Microsoft or Okta';
export const WHERE =
  "Ways to sign in are added, changed and turned off in this install's identity provider (Keycloak), not in the LMS.";
export const ALSO_THERE =
  'Two-step sign-in for admins and how long people stay signed in are set there too.';
export const NOTES = 'What is on now';
export const GUIDE = 'How to add Google, Microsoft Entra or Okta';
export const GUIDE_URL =
  'https://github.com/creatium-ai/creatium-lms/blob/main/docs/sign-in-providers.md';
export const NEW_TAB = '(opens in a new tab)';
