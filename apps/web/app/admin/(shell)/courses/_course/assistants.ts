import 'server-only';
import type { McpProvider } from '@open-lms/contracts';
import type { Course } from '../../../../_api/course-shape';
import { fetchMcpConnection } from '../../../../_api/mcp-connection';

/** The assistants a course can be changed with: at least one, and the address that connects them. */
export interface AssistantOffer {
  url: string;
  assistants: readonly McpProvider[];
}

/** What an assistant would be refused is never offered: its tools change drafts only. */
export const assistantsCanChange = ({ published }: Pick<Course, 'published'>): boolean =>
  !published;

/** Null where no assistant can change the course, or when that could not be read. */
export async function loadAssistants(
  course: Pick<Course, 'published'>,
): Promise<AssistantOffer | null> {
  if (!assistantsCanChange(course)) {
    return null;
  }
  const answer = await fetchMcpConnection();
  if (!answer.ok) {
    return null;
  }
  const { enabled, url, providers } = answer.data;
  return enabled && url !== null && providers.length > 0 ? { url, assistants: providers } : null;
}
