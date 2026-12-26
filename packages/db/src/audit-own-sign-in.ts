/** Records of how a person signs in say who and when. No password, code or email is kept in them. */
export interface OwnSignInAudit {
  'person.password_created': Record<string, never>;
  'person.password_changed': Record<string, never>;
  'person.two_step_on': Record<string, never>;
  'person.two_step_off': Record<string, never>;
  'person.google_linked': Record<string, never>;
  'person.google_unlinked': Record<string, never>;
}

/** The changes a person makes on the page of their own account. Each is mailed to them too. */
export type OwnSignInAction = Exclude<keyof OwnSignInAudit, 'person.google_linked'>;

const none = (): Record<string, never> => ({});

export const OWN_SIGN_IN_DETAILS = {
  'person.password_created': none,
  'person.password_changed': none,
  'person.two_step_on': none,
  'person.two_step_off': none,
  'person.google_linked': none,
  'person.google_unlinked': none,
};

export const OWN_SIGN_IN_TARGETS = {
  'person.password_created': 'person',
  'person.password_changed': 'person',
  'person.two_step_on': 'person',
  'person.two_step_off': 'person',
  'person.google_linked': 'person',
  'person.google_unlinked': 'person',
} as const satisfies Record<keyof OwnSignInAudit, string>;
