import 'server-only';
import type { CourseSessions } from '@open-lms/contracts';
import { fetchSessions } from '../../../../_api/sessions';
import type { ModulesView } from '../_modules/load';

/** `null`: the dates could not be read, which the section says with a way to try again. */
export type SessionsView = CourseSessions | null;

const UNREAD: readonly string[] = ['error', 'unavailable', 'unreadable'];

/** The dates of a course, or undefined where it has no classroom session. */
export async function loadSessions(courseId: string): Promise<SessionsView | undefined> {
  const found = await fetchSessions(courseId);
  if (!found.ok) {
    // The rest of the page says what is wrong with a course or a sign-in that is gone.
    return UNREAD.includes(found.kind) ? null : undefined;
  }
  return found.data.lessons.length > 0 ? found.data : undefined;
}

export const hasSession = (content: ModulesView): boolean =>
  content.kind === 'modules' &&
  content.modules.modules.some(({ items }) =>
    items.some((item) => item.content.kind === 'session'),
  );
