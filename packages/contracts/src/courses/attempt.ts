import { z } from 'zod';
import { AUDIT_LIMITS } from '../audit.js';
import { PersonStatus } from '../people.js';
import { Renewing } from './certificate-renewal.js';
import { Cmi5Launch } from './cmi5.js';
import { CompletedDay, CompletionMark } from './completion-mark.js';
import { CourseContent, CourseKind, MAX_VIDEO_SECONDS } from './content.js';
import { CourseCover } from './cover.js';
import { EnrolmentRemovalReview } from './enrolment.js';
import { LearnerFileFields } from './learner-file-fields.js';
import { PageDoc } from './page.js';
import { pageOf, PageQuery } from './paging.js';
import { MyPoll } from './poll.js';
import { ScormLaunch } from './scorm.js';
import { Stretch } from './seen.js';
import { Playback, VideoBefore } from './video.js';

export {
  DEFAULT_LEARNER_FIELDS,
  LEARNER_FIELD_LABELS,
  LearnerFileField,
} from './learner-file-fields.js';

const Timestamp = z.iso.datetime();

export const AttemptParams = z.object({ attemptId: z.guid() });
export type AttemptParams = z.infer<typeof AttemptParams>;

/** One sitting of a course. `attemptId` is the id other parts of the LMS hang results on. */
export const AttemptProgress = z.object({
  attemptId: z.guid(),
  progress: z.number().min(0).max(1),
  timeSpentSeconds: z.number().min(0),
  startedAt: Timestamp,
  lastActivityAt: Timestamp,
  completedAt: Timestamp.nullable(),
  /**
   * Only in what the staff read: marks by hand alone say how far the person is, who never opened the
   * course. `startedAt` and `lastActivityAt` are then no start and no visit.
   */
  unopened: z.literal(true).optional(),
});
export type AttemptProgress = z.infer<typeof AttemptProgress>;

/** What to open, where to carry on from, and how often a video player should report. */
export const LaunchResponse = z.object({
  attempt: AttemptProgress,
  course: z.object({ id: z.guid(), title: z.string() }),
  content: CourseContent,
  resumePositionSeconds: z.number().min(0),
  reportEverySeconds: z.int().positive(),
  /** Older APIs reject extra report fields. Only send a sequence when advertised. */
  supportsReportSequence: z.literal(true).optional(),
  /** New on every launch. Reports carry it; those of an earlier launch are refused. */
  launchId: z.guid(),
  /**
   * For an LTI course: the browser posts a form to `startUrl` with `launchId` as `launch` and
   * `startKey` as `key`, in the window or frame the tool opens in. The key works once, for a few
   * minutes, and only from an origin the API allows (`LTI_FRAME_ANCESTORS`).
   */
  lti: z.object({ startUrl: z.url(), launchId: z.guid(), startKey: z.string() }).optional(),
  /**
   * Set for a video whose source is an uploaded file. A new file since the last launch starts
   * the video from 0; time already credited still counts toward completion.
   */
  playback: Playback.nullable(),
  /** What to open for a SCORM course; null for any other kind. */
  scorm: ScormLaunch.nullable(),
  /** What to open for a cmi5 course; null for any other kind. */
  cmi5: Cmi5Launch.nullable(),
  /** What is written in a page. Left out for any other kind. */
  page: PageDoc.optional(),
  /** What the learner answered in a poll before. Left out for any other kind. */
  poll: MyPoll.optional(),
});
export type LaunchResponse = z.infer<typeof LaunchResponse>;

// Well over what a player keeps: a report is joined, never refused, for a few too many.
const MAX_SENT_STRETCHES = 1000;

/** The attempt a poll's answer finished, with what the learner sees after it. */
export const AnswerPollResponse = z.object({ attempt: AttemptProgress, poll: MyPoll });
export type AnswerPollResponse = z.infer<typeof AnswerPollResponse>;

/** `watchedSeconds` is the player's running total, counted on from the launch's `timeSpentSeconds`. */
export const ProgressReportBody = z.strictObject({
  /** The `launchId` of the launch that started this player. */
  launchId: z.guid(),
  /** Orders resume positions within this launch. Never used to award watch time. */
  reportSequence: z.int().positive().optional(),
  positionSeconds: z.number().min(0).max(MAX_VIDEO_SECONDS),
  watchedSeconds: z.number().min(0).max(MAX_VIDEO_SECONDS),
  /**
   * The parts of the video this player has shown so far. Only parts not seen before add to the
   * progress. A page from before this leaves it out, and then all its play time counts.
   */
  seen: z.array(Stretch).max(MAX_SENT_STRETCHES).optional(),
  /**
   * The `playback.videoId` this player shows. A report of a file the attempt no longer plays counts
   * for nothing, and is answered with the attempt as it is. So is one that leaves this out, once
   * the file was replaced since the launch: it could be of either.
   */
  videoId: z.guid().optional(),
});
export type ProgressReportBody = z.infer<typeof ProgressReportBody>;

/** How a course is completed, in a form a page can explain to the learner. */
export const LearnerCompletion = z.discriminatedUnion('rule', [
  z.object({
    rule: z.enum(['on_open', 'on_confirm', 'on_result', 'content_reports', 'on_answer']),
  }),
  z.object({ rule: z.literal('watched_share'), percent: z.int().min(1).max(100) }),
  z.object({ rule: z.literal('tool_reports') }),
]);
export type LearnerCompletion = z.infer<typeof LearnerCompletion>;

/** Required lessons in the course now and how many the learner has completed. */
export const ItemCounts = z.object({
  total: z.int().min(0),
  completed: z.int().min(0),
  /** In a list of courses: how many more are optional. Left out when none are. */
  optional: z.int().min(1).optional(),
});
export type ItemCounts = z.infer<typeof ItemCounts>;

/**
 * True while the course is completed only because somebody marked it so by hand: then lessons not
 * done are not new ones. Left out otherwise.
 */
export const CompletedByHand = z.boolean().optional();

/** A course as its learner sees it before opening it. The address comes only with a launch. */
export const MyCourse = z.object({
  enrolmentId: z.guid(),
  enrolledAt: Timestamp,
  completedAt: Timestamp.nullable(),
  completedByHand: CompletedByHand,
  completedDay: CompletedDay,
  /** The earliest due date of what gives them the course. Kept once completed; then never late. */
  dueAt: Timestamp.nullable(),
  /**
   * The soonest day a learning path that holds the course asks for, while it is not completed.
   * Left out when none does, and in the list, where it is not looked up.
   */
  pathDueAt: Timestamp.optional(),
  /** From then on nothing of the course opens. Left out without such a day. */
  endsAt: Timestamp.optional(),
  /** True once `endsAt` has passed, by the server's clock. */
  ended: z.boolean().optional(),
  /** `in_progress` while the certificate is renewed, though `completedAt` is set. */
  state: z.enum(['not_started', 'in_progress', 'completed']),
  renewing: Renewing,
  /**
   * Which figure of `MyLearningSummary` and `MyProgress` counts it, and so which filter of a list
   * shows it: `ended` for a course whose access ended before it was completed. An API from before
   * this leaves it out: then it is the `state`.
   */
  countedAs: z.enum(['not_started', 'in_progress', 'completed', 'ended']).optional(),
  /**
   * Whether it can be launched now. False once unpublished, when it is shown because it was
   * completed, and once the person's access ended (`ended`).
   */
  available: z.boolean(),
  course: z.object({
    id: z.guid(),
    title: z.string(),
    description: z.string().nullable(),
    /** What people learn in it, a short line each. Empty when the author gave none. */
    objectives: z.array(z.string()),
    ...CourseCover.shape,
    /**
     * Null for a course made of modules, which has `itemCounts`. Otherwise null only for a course
     * from before courses had content, shown because it was completed.
     */
    kind: CourseKind.nullable(),
    durationSeconds: z.number().int().nullable(),
    /** The site a link or LTI tool opens, for the page to name before the click. Null for other kinds. */
    linkHost: z.string().nullable(),
    completion: LearnerCompletion.nullable(),
    /** Left out unless the course is a video. */
    video: VideoBefore.optional(),
  }),
  /** How far the person is, for the course as a whole. */
  attempt: AttemptProgress.nullable(),
  /** Left out unless the course is made of modules. */
  itemCounts: ItemCounts.optional(),
});
export type MyCourse = z.infer<typeof MyCourse>;

const count = z.int().nonnegative();
/**
 * How many courses the person has, by `countedAs`. `total` is all of them. Never work it out from
 * the others: they add up to it only together with `ended`, which an older API leaves out.
 */
export const MyCourseFigures = z.object({
  total: count,
  notStarted: count,
  inProgress: count,
  completed: count,
  /** Their access ended before they completed it. */
  ended: count.optional(),
});
export type MyCourseFigures = z.infer<typeof MyCourseFigures>;

export const MyProgress = z.union([
  MyCourseFigures,
  MyCourse.pick({
    state: true,
    completedAt: true,
    completedByHand: true,
    completedDay: true,
    attempt: true,
    itemCounts: true,
  }).extend({ courseId: z.guid() }),
]);
export type MyProgress = z.infer<typeof MyProgress>;

export const MyCourseList = pageOf(MyCourse).extend({
  /**
   * On the first page: the course the person picked as the active one, also when it is on a later
   * page. Null when they picked none, or none that they still have to do.
   */
  activeCourseId: z.guid().nullable().optional(),
});
export type MyCourseList = z.infer<typeof MyCourseList>;

/** A course as a progress reader sees it: none of what its author edits. */
export const ReportCourse = z.object({
  id: z.guid(),
  title: z.string(),
  published: z.boolean(),
  ...CourseCover.shape,
  /**
   * People enrolled now, in an unpublished course too. Leaves out removed enrolments and
   * deactivated people.
   */
  learners: z.int().min(0),
  /** How many of `learners` completed it. */
  completed: z.int().min(0),
});
export type ReportCourse = z.infer<typeof ReportCourse>;

export const ReportCourseList = pageOf(ReportCourse);
export type ReportCourseList = z.infer<typeof ReportCourseList>;

export const CourseProgressQuery = PageQuery;
export type CourseProgressQuery = z.infer<typeof CourseProgressQuery>;

/**
 * Which people of a course. `late`: past their due date now. `not_finished`: every other than the
 * finished, the late ones too. `not_started`: unfinished with no course attempt.
 * Only `all` includes people removed from the course.
 */
export const LearnerStatus = z.enum(['all', 'finished', 'late', 'not_finished', 'not_started']);
export type LearnerStatus = z.infer<typeof LearnerStatus>;

/**
 * Which people of one course, and of them only those of a team with the teams below it, or only
 * those of a group. A person reads about teams and groups they may see, and no others.
 */
const LEARNER_FILTER = {
  status: LearnerStatus.default('all'),
  unitId: z.guid().optional(),
  groupId: z.guid().optional(),
};
interface OneOf {
  unitId?: string;
  groupId?: string;
}
const notBoth = ({ unitId, groupId }: OneOf): boolean =>
  unitId === undefined || groupId === undefined;
const NOT_BOTH = { path: ['groupId'], error: 'Choose a team or a group, not both' };

/** The filter alone, for a change of everyone it leaves. */
export const LearnersWho = z.strictObject(LEARNER_FILTER).refine(notBoth, NOT_BOTH);

export const CourseLearnersQuery = PageQuery.extend(LEARNER_FILTER).refine(notBoth, NOT_BOTH);
export type CourseLearnersQuery = z.infer<typeof CourseLearnersQuery>;

/** The list's filters without its pages, and optional columns in file order. */
export const LearnersFileQuery = z
  .strictObject({
    ...LEARNER_FILTER,
    fields: LearnerFileFields.optional(),
  })
  .refine(notBoth, NOT_BOTH);
export type LearnersFileQuery = z.infer<typeof LearnersFileQuery>;

/** The most people one CSV file holds, as in the audit log's. More are refused, never cut short. */
export const LEARNERS_FILE_ROWS = AUDIT_LIMITS.exportRows;

/** What content reported about how well someone did. A course that reports nothing has none. */
export const ReportedScore = z.object({
  /** Null for a course that is not made of modules. */
  item: z.object({ id: z.guid(), title: z.string() }).nullable(),
  /** 1 is 100%. SCORM 2004 allows less than 0, and an LTI tool more than 1 for extra credit. */
  scaled: z.number().nullable(),
  /** The points as the content gave them. Without `scaled` nobody knows out of how many. */
  raw: z.number().nullable(),
  /** Null when the content does not say, which is always so for an LTI tool. */
  verdict: z.enum(['passed', 'failed']).nullable(),
  /** False while the score may still change on its own: not finished, or not fully graded. */
  final: z.boolean(),
  /** A trainer set it by hand, in the place of what the content reported. Left out otherwise. */
  corrected: z.literal(true).optional(),
});
export type ReportedScore = z.infer<typeof ReportedScore>;

const WHOLE = 100;
/** Digits a fraction is good for: 0.29 * 100 is 28.999999999999996. */
const SURE_DIGITS = 12;

/** The percent a score is said as. Rounded down, so 100 is only said of all of it. */
export const scorePercent = (scaled: number): number =>
  Math.floor(Number((scaled * WHOLE).toPrecision(SURE_DIGITS)));

/** One enrolled person and how far they are. A removed enrolment keeps what it had recorded. */
export const LearnerProgress = z.object({
  enrolmentId: z.guid(),
  userId: z.guid(),
  displayName: z.string().nullable(),
  /** Only for someone without a name, to tell them apart. Null for everyone else. */
  email: z.string().nullable(),
  /** Someone deactivated is still listed, though no count has them. */
  status: PersonStatus.optional(),
  enrolledAt: Timestamp,
  removedAt: Timestamp.nullable(),
  completedAt: Timestamp.nullable(),
  /** Left out unless somebody marked them as completed by hand. */
  completionMark: CompletionMark.optional(),
  renewing: Renewing,
  /** The earliest due date of what gives them the course. Null for a removed enrolment. */
  dueAt: Timestamp.nullable(),
  /** Past `dueAt` and not completed, in a published course. */
  overdue: z.boolean(),
  /** False while only a rule or a learning path keeps them enrolled. */
  byHand: z.boolean(),
  /** The due date given to this person alone, which can be changed while `byHand` is true. */
  ownDueAt: Timestamp.nullable(),
  /** Opaque version of the individual enrollment reviewed in this roster. */
  removalReview: EnrolmentRemovalReview.optional(),
  /** When their access ends, null for no end or for a removed person. */
  endsAt: Timestamp.nullable().optional(),
  attempt: AttemptProgress.nullable(),
  /** One for the course, or one for each item that reported any, in the order of the course. */
  scores: z.array(ReportedScore),
});
export type LearnerProgress = z.infer<typeof LearnerProgress>;

export const CourseProgress = pageOf(LearnerProgress);
export type CourseProgress = z.infer<typeof CourseProgress>;
