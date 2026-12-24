/** Records of how a person signs in say who and when. No password, code or email is kept in them. */
export interface OwnSignInAudit {
  'person.password_created': Record<string, never>;
  'person.password_changed': Record<string, never>;
  'person.two_step_on': Record<string, never>;
  'person.two_step_off': Record<string, never>;
}

export type OwnSignInAction = keyof OwnSignInAudit;

const none = (): Record<string, never> => ({});

export const OWN_SIGN_IN_DETAILS = {
  'person.password_created': none,
  'person.password_changed': none,
  'person.two_step_on': none,
  'person.two_step_off': none,
};

export const OWN_SIGN_IN_TARGETS = {
  'person.password_created': 'person',
  'person.password_changed': 'person',
  'person.two_step_on': 'person',
  'person.two_step_off': 'person',
} as const satisfies Record<keyof OwnSignInAudit, string>;
