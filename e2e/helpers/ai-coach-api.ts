import { expect, type APIRequestContext } from '@playwright/test';
import type { AiCoachBody } from '@open-lms/contracts';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Someone else saves the coach of the organization. */
export async function saveCoachElsewhere(
  request: APIRequestContext,
  token: string,
  data: AiCoachBody,
): Promise<void> {
  const response = await request.put(`http://localhost:${MOCK_API_PORT}/admin/ai-coach`, {
    headers: { authorization: `Bearer ${token}` },
    data,
  });
  expect(response.ok(), 'mock API saved the coach').toBe(true);
}
