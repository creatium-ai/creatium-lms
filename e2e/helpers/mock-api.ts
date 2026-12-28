import process from 'node:process';
import { expect, type APIRequestContext } from '@playwright/test';
import { MOCK_API_PORT } from '../mock-api/personas';

const MOCK_API_URL = `http://localhost:${MOCK_API_PORT}`;

/** True against a deployed app: no mock API runs then, so tests that sign in cannot. */
export const noMockApi = !!process.env.E2E_BASE_URL;

export async function pendingReads(request: APIRequestContext, token: string): Promise<number> {
  const response = await request.get(MOCK_API_URL + '/__calls', { params: { token } });
  return ((await response.json()) as { pendingReads: number }).pendingReads;
}

/** How many times the web app has asked the mock API "who is this?" for one token. */
export async function meCalls(request: APIRequestContext, token: string): Promise<number> {
  const response = await request.get(`${MOCK_API_URL}/__calls`, { params: { token } });
  expect(response.ok(), 'mock API answered').toBe(true);
  return ((await response.json()) as { me: number }).me;
}
