import { z } from 'zod';
import { ContentUrl } from './courses/content.js';
import { NO_CONTROL, oneLine } from './courses/course.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';

/** LTI 1.3 Core caps these ids at 255 characters. */
const MAX_ID = 255;
const Id = z.string().trim().min(1).max(MAX_ID).refine(oneLine, NO_CONTROL);

/** What an admin copies from the other LMS. Everything it sends is checked against these. */
export const LtiOtherLms = z.strictObject({
  /** Compared as it is, so it is never rewritten. */
  issuer: Id,
  clientId: Id,
  deploymentId: Id,
  authenticationUrl: ContentUrl,
  tokenUrl: ContentUrl,
  jwksUrl: ContentUrl,
});
export type LtiOtherLms = z.infer<typeof LtiOtherLms>;

const Name = z.string().trim().min(1).max(200).refine(oneLine, NO_CONTROL);

export const AddLtiSharedCourse = z.strictObject({
  /** What the other LMS is called here. */
  name: Name.refine(canBeSeen, NOT_SEEN),
  courseId: z.guid(),
  /** Made by the page for one try. Sent again, nothing is added twice. */
  addKey: z.guid().toLowerCase().optional(),
});
export type AddLtiSharedCourse = z.infer<typeof AddLtiSharedCourse>;

/** The course stays: the accounts made for it can open no other. */
export const ChangeLtiSharedCourse = z
  .strictObject({
    name: Name,
    otherLms: LtiOtherLms,
    sendScores: z.boolean(),
    /** `updatedAt` as the page showed it. When it moved since, nothing is saved (409). */
    was: z.iso.datetime(),
  })
  .partial()
  .refine(
    ({ name, otherLms, sendScores }) =>
      name !== undefined || otherLms !== undefined || sendScores !== undefined,
    'Change at least one field',
  );
export type ChangeLtiSharedCourse = z.infer<typeof ChangeLtiSharedCourse>;

export const LtiSharedCourseParams = z.object({ sharedId: z.guid() });

/** The same as it is saved, for an answer. */
const SavedOtherLms = z.object({
  issuer: z.string(),
  clientId: z.string(),
  deploymentId: z.string(),
  authenticationUrl: z.string(),
  tokenUrl: z.string(),
  jwksUrl: z.string(),
});

/** A course of ours that people open from another LMS. */
export const LtiSharedCourse = z.object({
  id: z.guid(),
  name: z.string(),
  course: z.object({ id: z.guid(), title: z.string() }),
  /** Null until the other LMS is filled in. Until then nobody can come from there. */
  otherLms: SavedOtherLms.nullable(),
  sendScores: z.boolean(),
  /** What the admin enters at the other LMS. None of it is secret. */
  ours: z.object({ loginUrl: z.string(), launchUrl: z.string(), jwksUrl: z.string() }),
  updatedAt: z.iso.datetime(),
});
export type LtiSharedCourse = z.infer<typeof LtiSharedCourse>;

export const LtiSharedCourseList = z.object({ items: z.array(LtiSharedCourse) });
export type LtiSharedCourseList = z.infer<typeof LtiSharedCourseList>;

const MAX_HINT = 4096;
/** An id_token holds a few KB; one of a person in many groups some more. */
const MAX_ID_TOKEN = 32_768;
const Secret = z.string().regex(/^[\w-]{43}$/);
const Hint = z.string().min(1).max(MAX_HINT);

/** The other LMS asks to sign somebody in (OpenID Connect, third-party initiated login). */
export const StartLtiVisit = z.strictObject({
  issuer: z.string().min(1).max(MAX_HINT),
  loginHint: Hint,
  messageHint: Hint.optional(),
  clientId: z.string().max(MAX_HINT).optional(),
  deploymentId: z.string().max(MAX_HINT).optional(),
});
export type StartLtiVisit = z.infer<typeof StartLtiVisit>;

/** `browserKey` stays in a cookie, so only the browser that started can finish. */
export const LtiVisitStarted = z.object({ location: z.string(), browserKey: Secret });
export type LtiVisitStarted = z.infer<typeof LtiVisitStarted>;

export const FinishLtiVisit = z.strictObject({
  idToken: z.string().min(1).max(MAX_ID_TOKEN),
  state: Secret,
  browserKey: Secret,
});
export type FinishLtiVisit = z.infer<typeof FinishLtiVisit>;

/** Opens this one course for a few hours, as the learner who came from the other LMS. */
export const LtiVisit = z.object({ token: z.string().min(1), courseId: z.guid() });
export type LtiVisit = z.infer<typeof LtiVisit>;
