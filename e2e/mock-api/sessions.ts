// What the mock API remembers for one signed-in test: its enrolments, and what the test has
// asked to go wrong. Each test signs in with a token of its own, so tests never share this.
import type { CoachMemory, LearnerProfile, NoticeChoices } from '@open-lms/contracts';
import { newChoice, type MockChoice } from './choice.ts';
import type { MockConnection } from './connections.ts';
import { enrolmentsOf, withItems, type MockEnrolment } from './courses.ts';
import { REPORT_EVERY_SECONDS } from './learning.ts';
import { pathsOf, type MockPath } from './my-paths-data.ts';
import { newNotices } from './notice-choices.ts';
import { profileOf } from './profiles.ts';
import { FAILURES, PEOPLE, UNREACHABLE, type MockFailure, type PersonKey } from './personas.ts';

export type CallName =
  | 'list'
  | 'read'
  | 'outline'
  | 'lessonSearch'
  | 'launch'
  | 'progress'
  | 'complete'
  | 'classroom'
  | 'questions'
  | 'entries'
  | 'explain'
  | 'poll'
  | 'handIns'
  | 'coach'
  | 'coachMemory'
  | 'result'
  | 'paths'
  | 'playback'
  | 'profile'
  | 'skillCourses'
  | 'skillPlan'
  | 'summary'
  | 'calendarLink'
  | 'priorLearning'
  | 'noticeChoices'
  | 'certificate'
  | 'grades'
  | 'readName'
  | 'saveName'
  | 'ownSignIn'
  | 'choice'
  | 'connections';

export interface Session {
  paths: MockPath[];
  /** True for a server that cannot say which paths someone is on. */
  pathsDown: boolean;
  enrolments: MockEnrolment[];
  connection: MockConnection;
  choice: MockChoice;
  profile: LearnerProfile;
  coachMemory: CoachMemory;
  displayName: string | null;
  /** When their calendar link was made. */
  calendarSince: string | null;
  /** The emails and alerts they get, and which of them are on. */
  notices: NoticeChoices['items'];
  /** True for someone a directory added: only the directory changes their name. */
  nameFromDirectory: boolean;
  expired: boolean;
  deactivated: boolean;
  /** What a launch asks for; a test can make it as slow as the real API's. */
  reportEverySeconds: number;
  /** How long every answer about this learner takes, besides who they are. */
  answerAfterMs: number;
  /** How many of the next reads of the profile fail with a server error. */
  failProfiles: number;
  /** How many of the next progress reports fail with a server error. */
  failReports: number;
  /** How many of the next lists of courses fail with a server error. */
  failLists: number;
  /** How many of the next outlines fail with a server error. */
  failOutlines: number;
  /** How many of the next launches fail with a server error. */
  failLaunches: number;
  /** How many of the next progress reports are saved, but answered with a server error. */
  loseAnswers: number;
  /** How long the next addresses of an uploaded video work. */
  playbackSeconds: number;
  /** How many of the next saves of a package's content fail with a server error. */
  failSaves: number;
  /** How many of the next saves of the person's own name fail with a server error. */
  failNames: number;
  /** How many of the next reads of the person's calendar link fail with a server error. */
  failCalendar: number;
  /** How many of the next choices of a notice fail with a server error. */
  failNotices: number;
  /** How long a launched package can save. */
  launchLastsSeconds: number;
  /** True for a server that is not set up to play packages. */
  packagesOff: boolean;
  /** The company's AI provider can explain a written lesson. */
  explains: boolean;
  calls: Record<CallName, number>;
}

export type Caller = { session: Session } | { failure: MockFailure } | { dropped: true };

export const UNAUTHENTICATED: MockFailure = { status: 401, code: 'unauthenticated' };
const DEACTIVATED: MockFailure = { status: 403, code: 'deactivated' };
const BEARER = /^Bearer (.+)$/;
const NONCE = /~.*$/;
const PLAYBACK_SECONDS = 1800;
const TWELVE_HOURS = 12 * 60 * 60;
const sessions = new Map<string, Session>();

export const tokenOf = (authorization: string | undefined): string =>
  BEARER.exec(authorization ?? '')?.[1] ?? '';

function newSession(person: PersonKey): Session {
  return {
    enrolments: enrolmentsOf(person),
    connection: {
      offered: true,
      connected: false,
      coachesMayUse: false,
      state: null,
      reading: false,
      failReads: 0,
    },
    choice: newChoice(),
    paths: pathsOf(person),
    pathsDown: false,
    profile: profileOf(person),
    coachMemory: { available: true, isOn: true },
    displayName: PEOPLE[person].displayName,
    calendarSince: null,
    notices: newNotices(),
    nameFromDirectory: person === 'directory-learner',
    expired: false,
    deactivated: false,
    reportEverySeconds: REPORT_EVERY_SECONDS,
    answerAfterMs: 0,
    failProfiles: 0,
    failReports: 0,
    failLists: 0,
    failOutlines: 0,
    failLaunches: 0,
    loseAnswers: 0,
    playbackSeconds: PLAYBACK_SECONDS,
    failSaves: 0,
    failNames: 0,
    failCalendar: 0,
    failNotices: 0,
    launchLastsSeconds: TWELVE_HOURS,
    packagesOff: false,
    explains: false,
    calls: {
      list: 0,
      read: 0,
      outline: 0,
      lessonSearch: 0,
      launch: 0,
      progress: 0,
      complete: 0,
      classroom: 0,
      questions: 0,
      entries: 0,
      explain: 0,
      poll: 0,
      handIns: 0,
      choice: 0,
      connections: 0,
      certificate: 0,
      grades: 0,
      skillCourses: 0,
      paths: 0,
      playback: 0,
      profile: 0,
      summary: 0,
      calendarLink: 0,
      priorLearning: 0,
      skillPlan: 0,
      noticeChoices: 0,
      readName: 0,
      ownSignIn: 0,
      saveName: 0,
      coach: 0,
      coachMemory: 0,
      result: 0,
    },
  };
}

function stopped(session: Session): MockFailure | null {
  if (session.expired) {
    return UNAUTHENTICATED;
  }
  return session.deactivated ? DEACTIVATED : null;
}

/** The session a test turned off, if this token has one. `/me` asks before answering. */
export function stoppedSession(token: string): MockFailure | null {
  const session = sessions.get(token);
  return session ? stopped(session) : null;
}

/** The session behind a token, made on first use; null for a token that is no person. */
export function sessionFor(token: string): Session | null {
  const key = token.replace(NONCE, '');
  if (!Object.hasOwn(PEOPLE, key)) {
    return null;
  }
  const session = sessions.get(token) ?? newSession(key as PersonKey);
  sessions.set(token, session);
  return session;
}

/** Whose launch this is; null once that course was launched again. */
export function launchedAs(
  launchId: string,
): { session: Session; enrolment: MockEnrolment } | null {
  for (const session of sessions.values()) {
    const enrolment = withItems(session.enrolments).find(
      (one) => one.attempt?.launchId === launchId,
    );
    if (enrolment) {
      return { session, enrolment };
    }
  }
  return null;
}

/** Who is calling, answered the way `/me` answers the same token. */
export function callerOf(token: string): Caller {
  const key = token.replace(NONCE, '');
  if (key === UNREACHABLE) {
    return { dropped: true };
  }
  if (Object.hasOwn(FAILURES, key)) {
    return { failure: FAILURES[key as keyof typeof FAILURES] };
  }
  const session = sessionFor(token);
  if (session === null) {
    return { failure: UNAUTHENTICATED };
  }
  const failure = stopped(session);
  return failure ? { failure } : { session };
}
