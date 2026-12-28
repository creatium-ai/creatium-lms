import {
  ActiveCourse,
  AttemptProgress,
  type CaptionLanguage,
  CoachMemory,
  ConnectorSignIn,
  ContextLaunchResponse,
  FinishedSignIn,
  type FinishSignInBody,
  ItemLaunchResponse,
  ItemPage,
  LaunchResponse,
  type LaunchResultBody,
  LaunchResultResponse,
  type LinkOpening,
  MyName,
  Playback,
  type ProgressReportBody,
} from '@open-lms/contracts';
import { z, type ZodType } from 'zod';
import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';
import { MyCourse, MyCourseList } from '../../_api/my-course';
import { MyOutline } from '../../_api/my-outline';
import { keepaliveResult } from '../_practice/skills';

/**
 * The browser's calls for a learner. Each goes to this site's own `/learner-api` handlers, which
 * add the sign-in on the web server; nothing here knows the API's address or holds a token.
 */

export interface ClientFailure {
  /** The API's error code, `offline` when no answer came, else `unexpected`. */
  code: string;
  /** The HTTP status; 0 when no answer came. */
  status: number;
  requestId: string | null;
}

export type ClientResult<T> = { ok: true; data: T } | { ok: false; failure: ClientFailure };

export const OFFLINE = 'offline';
const UNEXPECTED = 'unexpected';
const BAD_GATEWAY = 502;
const TIMEOUT_MS = 12_000;
// Its web server waits 30 seconds for the last step of connecting an account.
const FINISH_TIMEOUT_MS = 35_000;
const ROOT = '/learner-api';

interface ClientCall<T> {
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  body?: unknown;
  shape: ZodType<T>;
  /** Lets the request finish after the page has gone. */
  keepalive?: boolean;
  /** For a call the server works on for longer; twelve seconds otherwise. */
  timeoutMs?: number;
}

const SERVER_ERROR = 500;
const RETRY_STATUSES = new Set([0, 408, 429]);

/** True for a failure that may pass by itself: no answer, a busy server, a server fault. */
export const isTransient = ({ status }: Pick<ClientFailure, 'status'>): boolean =>
  status >= SERVER_ERROR || RETRY_STATUSES.has(status);

const failed = <T>(code: string, status: number, requestId: string | null): ClientResult<T> => ({
  ok: false,
  failure: { code, status, requestId },
});

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

function refusal<T>(status: number, body: unknown): ClientResult<T> {
  const error = (body as { error?: { code?: unknown; requestId?: unknown } } | null)?.error;
  return failed(text(error?.code) ?? UNEXPECTED, status, text(error?.requestId));
}

function send(call: ClientCall<unknown>): Promise<Response> {
  const hasBody = call.body !== undefined;
  return fetch(`${ROOT}${call.path}`, {
    method: call.method,
    headers: hasBody
      ? { accept: 'application/json', 'content-type': 'application/json' }
      : { accept: 'application/json' },
    body: hasBody ? JSON.stringify(call.body) : undefined,
    credentials: 'same-origin',
    cache: 'no-store',
    keepalive: call.keepalive,
    signal: AbortSignal.timeout(call.timeoutMs ?? TIMEOUT_MS),
  });
}

/** For the calls that have a file of their own. */
export async function callLearnerApi<T>(call: ClientCall<T>): Promise<ClientResult<T>> {
  let response: Response;
  try {
    response = await send(call);
  } catch {
    return failed(OFFLINE, 0, null);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    return refusal(response.status, body);
  }
  const parsed = call.shape.safeParse(body);
  return parsed.success ? { ok: true, data: parsed.data } : failed(UNEXPECTED, BAD_GATEWAY, null);
}

export const fetchCourses = (cursor: string): Promise<ClientResult<MyCourseList>> =>
  callLearnerApi({
    method: 'GET',
    path: `/me/courses?cursor=${encodeURIComponent(cursor)}`,
    shape: MyCourseList,
  });

export const readCourse = (courseId: string): Promise<ClientResult<MyCourse>> =>
  callLearnerApi({ method: 'GET', path: `/me/courses/${courseId}`, shape: MyCourse });

export const launch = (courseId: string): Promise<ClientResult<LaunchResponse>> =>
  callLearnerApi({ method: 'POST', path: `/me/courses/${courseId}/launch`, shape: LaunchResponse });

export const readOutline = (courseId: string): Promise<ClientResult<MyOutline>> =>
  callLearnerApi({ method: 'GET', path: `/me/courses/${courseId}/outline`, shape: MyOutline });

/** The words around the package of an item. `at` is the item's address under `/me/courses/`. */
export const readItemPage = (at: string): Promise<ClientResult<ItemPage>> =>
  callLearnerApi({ method: 'GET', path: `/me/courses/${at}/page`, shape: ItemPage });

export const launchItem = (
  courseId: string,
  itemId: string,
  openIn?: LinkOpening,
): Promise<ClientResult<ItemLaunchResponse>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/courses/${courseId}/items/${itemId}/launch${openIn ? `?openIn=${openIn}` : ''}`,
    shape: ItemLaunchResponse,
  });

export const sendProgress = (
  attemptId: string,
  report: ProgressReportBody,
): Promise<ClientResult<AttemptProgress>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/attempts/${attemptId}/progress`,
    body: report,
    shape: AttemptProgress,
    keepalive: true,
  });

/** Where this site passes an uploaded video on from. */
export const mediaAddress = (playback: Playback): string => `${ROOT}${playback.url}`;

/** Where the player loads captions. It sends no header of ours, so the address names the LMS. */
export const captionsAddress = (videoId: string, language: CaptionLanguage): string =>
  forLms(`${ROOT}/me/videos/${videoId}/captions/${language}`, pageLms());

/** A new address for the uploaded video of the player with this launch. */
export const renewPlayback = (
  attemptId: string,
  launchId: string,
): Promise<ClientResult<Playback>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/attempts/${attemptId}/playback`,
    body: { launchId },
    shape: Playback,
  });

export const confirmFinished = (attemptId: string): Promise<ClientResult<AttemptProgress>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/attempts/${attemptId}/complete`,
    shape: AttemptProgress,
  });

/** Opens a coach or roleplay: its address, and my signed context for it. */
export const launchPractice = (courseId: string): Promise<ClientResult<ContextLaunchResponse>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/courses/${courseId}/context-launch`,
    shape: ContextLaunchResponse,
  });

/** The session of that launch is over. It still arrives when the page is being left. */
export const sendLaunchResult = (launchId: string, body: LaunchResultBody) =>
  callLearnerApi({
    method: 'POST',
    path: `/me/launches/${launchId}/result`,
    body: keepaliveResult(body),
    shape: LaunchResultResponse,
    keepalive: true,
  });

/** `coachesNotice` is the version of the line about coaches that the person saw beside Connect. */
export const startSignIn = (
  provider: string,
  coachesNotice?: string,
): Promise<ClientResult<ConnectorSignIn>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/connectors/${encodeURIComponent(provider)}/sign-in${coachesNotice ? `?coachesNotice=${coachesNotice}` : ''}`,
    // The browser goes to this address, so it has to be a web page and nothing else.
    shape: ConnectorSignIn.extend({ url: z.url({ protocol: /^https?$/ }) }),
  });

export const finishSignIn = (answer: FinishSignInBody): Promise<ClientResult<FinishedSignIn>> =>
  callLearnerApi({
    method: 'POST',
    path: '/me/connectors/finish',
    body: answer,
    shape: FinishedSignIn,
    timeoutMs: FINISH_TIMEOUT_MS,
  });

export const disconnect = (provider: string): Promise<ClientResult<null>> =>
  callLearnerApi({
    method: 'DELETE',
    path: `/me/connectors/${encodeURIComponent(provider)}`,
    shape: z.null(),
  });

/** Whether coaches and roleplays may use what is read from this account. */
export const letCoachesUse = (provider: string, allowed: boolean): Promise<ClientResult<null>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/connectors/${encodeURIComponent(provider)}/coaches`,
    body: { allowed },
    shape: z.null(),
  });

/** The course the person made the active one. It still arrives when the page is being left. */
export const saveActiveCourse = (courseId: string): Promise<ClientResult<ActiveCourse>> =>
  callLearnerApi({
    method: 'POST',
    path: '/me/active-course',
    body: { courseId },
    shape: ActiveCourse,
    keepalive: true,
  });

export const saveMyName = (displayName: string): Promise<ClientResult<MyName>> =>
  callLearnerApi({ method: 'POST', path: '/me/name', body: { displayName }, shape: MyName });

/** Turns coach memory on or off for me. Off deletes what there is. */
export const switchCoachMemory = (isOn: boolean): Promise<ClientResult<CoachMemory>> =>
  callLearnerApi({ method: 'POST', path: '/me/coach-memory', body: { isOn }, shape: CoachMemory });

export const deleteCoachMemory = (): Promise<ClientResult<CoachMemory>> =>
  callLearnerApi({ method: 'DELETE', path: '/me/coach-memory', shape: CoachMemory });
