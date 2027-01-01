import 'server-only';
import type { ApiFailure } from '../../../../_api/admin-call';
import { WAS_PUBLISHED } from '../../../../_api/course-modules';
import type { SeenForm } from '../_form/seen-form';

/** Why an action did not happen, in the few words the screens have for it. */
export type Failure =
  /** Signed out, or the account changed, since the page was drawn. */
  | { kind: 'signed_out' }
  /** The person may no longer do this: a role was taken away since the page was drawn. */
  | { kind: 'forbidden' }
  | { kind: 'gone' }
  /** The API said no for a reason of the course's state (409). */
  | { kind: 'conflict' }
  /** The page showed a draft, and learners would get what was sent at once by now. */
  | { kind: 'published_meanwhile' }
  | { kind: 'no_such_skill' }
  /** A lesson is for a set of groups that this course has no more. */
  | { kind: 'no_such_group_set' }
  | { kind: 'required_lesson' }
  /** People answered a poll whose answers or names setting would change. */
  | { kind: 'poll_answered' }
  /** Learners review each other for an assignment, and how they do that would change. */
  | { kind: 'reviews_begun' }
  /** The course is published, or would be, and all its lessons are hidden. */
  | { kind: 'nothing_shown' }
  /** Lessons or modules would wait for each other, so nobody could open them. */
  | { kind: 'waits_in_circle' }
  /** A group or field it would open for is gone, or not for this author to see. */
  | { kind: 'people_gone' }
  /** The library no longer offers something the author added. Null: which one is not known. */
  | { kind: 'not_in_library'; title: string | null }
  /** An uploaded file is no longer kept. Null: which lesson it is of is not known. */
  | { kind: 'file_gone'; title: string | null }
  /** Someone wrote on the page after the file that would replace it was uploaded. */
  | { kind: 'page_changed'; title: string | null }
  /** What the author chose in the tool's own window can no longer be saved. */
  | { kind: 'choice_expired' }
  /** A lesson, by its title, opens a tool that is gone, or at an address that is not allowed. */
  | { kind: 'tool_refused'; title: string | null }
  /** This server opens no outside tools. `title`: the lesson that would open one, when known. */
  | { kind: 'tools_off'; title: string | null }
  /**
   * Everything was saved but the picture of the course. `why` when trying again cannot help.
   * `updatedAt` is that of the rest, when it was saved with it.
   */
  | { kind: 'no_picture'; why?: string; updatedAt?: string }
  /** The course has another category by now than the form showed, and nothing was saved. */
  | { kind: 'category_moved'; category: string }
  /** Someone else changed the same fields. `now`: the course as it is, null when it was not read. */
  | { kind: 'changed_meanwhile'; now: SeenForm | null; detailsSaved?: true }
  /** No clear answer. A request ID (or null) means the reply could not be read. */
  | { kind: 'unreachable'; requestId?: string | null }
  | { kind: 'failed'; requestId: string | null };

type OfOneScreen =
  | 'published_meanwhile'
  | 'no_such_skill'
  | 'no_such_group_set'
  | 'required_lesson'
  | 'poll_answered'
  | 'reviews_begun'
  | 'nothing_shown'
  | 'waits_in_circle'
  | 'people_gone'
  | 'not_in_library'
  | 'file_gone'
  | 'page_changed'
  | 'choice_expired'
  | 'tool_refused'
  | 'tools_off'
  | 'no_picture'
  | 'category_moved'
  | 'changed_meanwhile';

/** Whether the API refused it because learners would see no lesson. */
export const nothingShown = (failure: ApiFailure): boolean =>
  failure.kind === 'conflict' && failure.paths?.includes('hidden') === true;

/** The path of the uploaded file the API no longer has, when that is why a save was refused. */
export const goneFile = (failure: ApiFailure): string | undefined =>
  failure.kind === 'not_found'
    ? failure.paths?.find((path) => path.endsWith('content.fileId'))
    : undefined;

/** Every reason but those that only a save of some content, of a tool, or of the picture, has. */
export function failureOf(failure: ApiFailure): Exclude<Failure, { kind: OfOneScreen }> {
  switch (failure.kind) {
    case 'signed_out':
    case 'account':
      return { kind: 'signed_out' };
    case 'forbidden':
      return { kind: 'forbidden' };
    case 'not_found':
      return { kind: 'gone' };
    case 'conflict':
      return { kind: 'conflict' };
    case 'unavailable':
      return { kind: 'unreachable' };
    case 'unreadable':
      return { kind: 'unreachable', requestId: failure.requestId };
    case 'error':
      return { kind: 'failed', requestId: failure.requestId };
    default:
      return { kind: 'failed', requestId: null };
  }
}

/** The page said that the course is a draft, and somebody has published it since. */
export const isPublishedMeanwhile = (failure: ApiFailure): boolean =>
  failure.kind === 'conflict' && (failure.paths?.includes(WAS_PUBLISHED) ?? false);

export function expiredChoice(answer: ApiFailure): boolean {
  return answer.kind === 'invalid' && answer.paths.some((path) => path.endsWith('.choiceId'));
}
