import type { WayNow } from '../_courses/offers';

const ASK_FOR_CODE = 'Ask the person who runs your courses for it.';

const WAYS: Readonly<Record<WayNow, (title: string) => string>> = {
  open: (title) => `You can enroll in “${title}” yourself.`,
  code: (title) => `You can join “${title}” with its code. ${ASK_FOR_CODE}`,
  ask: (title) => `You can ask to join “${title}”. You get a notification when someone answers.`,
  waitlist: (title) => `“${title}” is full. Join the waitlist to get the next free place.`,
  requested: (title) =>
    `You asked to join “${title}”. You get a notification when someone answers.`,
  waitlisted: (title) => `“${title}” is full. You are on the waitlist and get the next free place.`,
};

/** How a person gets into a course whose link they opened, and which they do not have. */
export const JOIN_COPY = {
  ...WAYS,
  /** The course is not listed, so its name is not said. */
  unlisted: `You can join it with its code. ${ASK_FOR_CODE}`,
};
