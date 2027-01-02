import 'server-only';
import type { SaveModulesBody } from '@open-lms/contracts';
import { reasonOf, type ApiFailure, type ApiSession } from './admin-call';
import { callApi, type ApiCall, type ApiFailure as CallFailure } from './call';
import { CourseModules } from './course-shape';

export type ModulesResult =
  | { ok: true; data: CourseModules }
  /** Someone else changed the modules since they were read. Nothing was saved. */
  | { ok: false; kind: 'modules_changed' }
  /** The page showed a draft, and learners would get this at once by now. Nothing was saved. */
  | { ok: false; kind: 'published_meanwhile' }
  /** The library no longer offers something that was picked from it. `path` says where it is sent. */
  | { ok: false; kind: 'not_in_library'; path: string }
  /** This server opens no outside tools. `path` says where the lesson that has one is sent. */
  | { ok: false; kind: 'tools_off'; path: string }
  /** Someone wrote on the page at `path` after the file that would replace it was uploaded. */
  | { ok: false; kind: 'page_changed'; path: string }
  | ({ ok: false } & ApiFailure);

const CONFLICT = 409;
/** Where the API says that a draft is published by now. */
export const WAS_PUBLISHED = 'wasPublished' satisfies keyof SaveModulesBody;
const pathOf = (courseId: string): string => `/courses/${encodeURIComponent(courseId)}/modules`;

type OwnRefusal = Exclude<ModulesResult, { ok: true } | ({ ok: false } & ApiFailure)>;

const AT_A_LESSON: Partial<Record<CallFailure['code'], 'not_in_library' | 'page_changed'>> = {
  library_item_unavailable: 'not_in_library',
  // Not `modules_changed`: the revision is the same, so catching up would be refused again.
  item_changed: 'page_changed',
};

/** The refusals that only a save of modules has, or null for any other. */
function ownRefusalOf({ status, code, paths }: CallFailure): OwnRefusal | null {
  const path = paths?.[0] ?? '';
  if (code === 'lti_unavailable') {
    return { ok: false, kind: 'tools_off', path };
  }
  if (status !== CONFLICT) {
    return null;
  }
  if (code === 'modules_changed') {
    return { ok: false, kind: 'modules_changed' };
  }
  if (code === 'conflict' && path === WAS_PUBLISHED) {
    return { ok: false, kind: 'published_meanwhile' };
  }
  const kind = AT_A_LESSON[code];
  return kind ? { ok: false, kind, path } : null;
}

async function call(
  request: ApiCall<CourseModules>,
  session: ApiSession | undefined,
): Promise<ModulesResult> {
  const answer = await callApi(request, session);
  if (answer.ok) {
    return answer;
  }
  const { failure } = answer;
  return ownRefusalOf(failure) ?? { ok: false, ...reasonOf(failure, request.method) };
}

/** What a course is made of. One that was never divided answers as one module without a name. */
export const fetchModules = (courseId: string, session?: ApiSession): Promise<ModulesResult> =>
  call({ method: 'GET', path: pathOf(courseId), shape: CourseModules }, session);

/** An API from before modules has no such list. Any other failure says nothing about the course. */
export const hasNoModules = (answer: ModulesResult): boolean =>
  !answer.ok && answer.kind === 'not_found';

/**
 * A save counts everyone's progress again before it answers, which takes longer in a large course. It
 * is saved all the same when nobody waits, and then the next save from that page is refused.
 */
const SAVE_TIMEOUT_MS = 30_000;

/** Saves the whole list. Items left out are removed. */
export const saveModules = (
  courseId: string,
  body: SaveModulesBody,
  session?: ApiSession,
): Promise<ModulesResult> =>
  call(
    {
      method: 'PUT',
      path: pathOf(courseId),
      body,
      shape: CourseModules,
      timeoutMs: SAVE_TIMEOUT_MS,
    },
    session,
  );
