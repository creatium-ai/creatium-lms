/** Why Google did not sign somebody in, as the page about it names them. */
export const GOOGLE_PROBLEMS = [
  'no_account',
  'refused',
  'use_email',
  'other_email',
  'unavailable',
  'wait',
  'failed',
] as const;
export type GoogleProblem = (typeof GOOGLE_PROBLEMS)[number];

export const googleProblemPath = (reason: GoogleProblem, from: string): string =>
  `/auth/google/problem?${new URLSearchParams({ reason, from })}`;
