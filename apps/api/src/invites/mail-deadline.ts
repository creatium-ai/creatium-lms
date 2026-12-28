import { INVITE_LIMITS } from '@open-lms/contracts';

/** Both the sender and the people list count from the time the link was issued. */
export const mayStartMail = (sentAt: Date, now: number): boolean =>
  now < sentAt.getTime() + INVITE_LIMITS.answerSeconds * 1000;
