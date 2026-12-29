import { expect, type APIRequestContext } from '@playwright/test';
import type { AiCoachBody, PictureBody } from '@open-lms/contracts';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Someone else saves the coach of the organization. */
export async function saveCoachElsewhere(
  request: APIRequestContext,
  token: string,
  data: AiCoachBody,
): Promise<void> {
  await putElsewhere(request, token, '', data);
}

/** Someone else sets another picture. */
export async function saveCoachPictureElsewhere(
  request: APIRequestContext,
  token: string,
  data: PictureBody,
): Promise<void> {
  await putElsewhere(request, token, '/picture', data);
}

async function putElsewhere(
  request: APIRequestContext,
  token: string,
  part: '' | '/picture',
  data: AiCoachBody | PictureBody,
): Promise<void> {
  const response = await request.put(`http://localhost:${MOCK_API_PORT}/admin/ai-coach${part}`, {
    headers: { authorization: `Bearer ${token}` },
    data,
  });
  expect(response.ok(), 'mock API saved the coach').toBe(true);
}
