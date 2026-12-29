import 'server-only';
import type { Course } from '../../../../_api/course-shape';
import { fetchMcpConnection } from '../../../../_api/mcp-connection';
import { offerOf, type ConnectOffer } from '../../../../_mcp/offer';

/** What an assistant would be refused is never offered: its tools change drafts only. */
export const assistantsCanChange = ({ published }: Pick<Course, 'published'>): boolean =>
  !published;

/** Null where no assistant can change the course, or when that could not be read. */
export async function loadAssistants(
  course: Pick<Course, 'published'>,
): Promise<ConnectOffer | null> {
  if (!assistantsCanChange(course)) {
    return null;
  }
  const answer = await fetchMcpConnection();
  if (!answer.ok) {
    return null;
  }
  return answer.data.writes === true ? offerOf(answer.data) : null;
}
