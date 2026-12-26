import { expect, type APIRequestContext } from '@playwright/test';
import type { LtiToolInput } from '@open-lms/contracts';
import { MOCK_API_PORT } from '../mock-api/personas';

const MOCK_API_URL = `http://localhost:${MOCK_API_PORT}`;

const LAUNCH_URL = 'https://quiz.example.org/lti/launch';

/** Registers an outside tool, as an admin does in Settings. */
const toolNamed = (name: string): LtiToolInput => ({
  name,
  loginUrl: 'https://quiz.example.org/lti/login',
  redirectUris: [LAUNCH_URL],
  targetLinkUri: LAUNCH_URL,
  key: { kind: 'jwks_url', url: 'https://quiz.example.org/lti/jwks' },
  custom: {},
  allowedFields: [],
});

/** The admin area of one token, asked directly: the pages these tests are not about are skipped. */
export function toolCourses(request: APIRequestContext, token: string) {
  const send = async (method: 'POST' | 'PUT' | 'DELETE', path: string, data: object = {}) => {
    const headers = { authorization: `Bearer ${token}` };
    const answer = await request.fetch(`${MOCK_API_URL}${path}`, { method, headers, data });
    expect(answer.ok(), `mock API took ${method} ${path}`).toBe(true);
    return (method === 'DELETE' ? {} : await answer.json()) as { id: string };
  };
  return {
    addTool: (name: string) => send('POST', '/admin/lti/tools', toolNamed(name)),
    removeTool: (id: string) => send('DELETE', `/admin/lti/tools/${id}`),
    /** A course that opens the tool. With people given it is published, and they are enrolled. */
    addCourse: async (toolId: string, title: string, userIds: readonly string[] = []) => {
      const { id } = await send('POST', '/courses', {
        title,
        content: { kind: 'lti', toolId, url: LAUNCH_URL },
      });
      if (userIds.length > 0) {
        await send('POST', `/courses/${id}/publish`);
        for (const userId of userIds) {
          await send('PUT', `/courses/${id}/enrolments/${userId}`);
        }
      }
      return id;
    },
  };
}
