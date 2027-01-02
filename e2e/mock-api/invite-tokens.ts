// The invite links that always answer the same way, for a journey that starts at the page behind
// one. This module imports nothing: the specs read it when they are listed, which CI does before
// anything is built.
export const INVITE_TOKENS = {
  /** From before accounts were made with an invite: the answer does not mention one. */
  learner: 'mock-invite-learner',
  admin: 'mock-invite-admin',
  /** Any token the mock never made answers like this one. */
  stale: 'mock-invite-stale',
  /** The person already came in through it. */
  joined: 'mock-invite-joined',
  ready: 'mock-invite-ready',
  none: 'mock-invite-none',
  /** The account waits for its person: it asks for a name, and a password if they want one. */
  password: 'mock-invite-password',
  /** The LMS has the name, and no code can be emailed there: only a password is asked for. */
  passwordRequired: 'mock-invite-password-required',
  /** From a company with an address and a photo of its own (see company.ts). */
  company: 'mock-invite-company',
  /** From the company that people join by themselves. */
  joining: 'mock-invite-joining',
  // Each of these opens like `password`; something happens before the password is sent.
  passwordSet: 'mock-invite-password-set',
  passwordNone: 'mock-invite-password-none',
  passwordExpired: 'mock-invite-password-expired',
  passwordJoined: 'mock-invite-password-joined',
  passwordBusy: 'mock-invite-password-busy',
  /** Fails once for each `~<anything>` a test adds to it, then takes the password. */
  passwordDown: 'mock-invite-password-down',
} as const;
