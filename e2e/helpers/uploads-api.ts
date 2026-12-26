import { expect, type APIRequestContext } from '@playwright/test';
import { MOCK_API_PORT } from '../mock-api/personas';
import type { PartSeen, UploadsControl } from '../mock-api/video-uploads';

const MOCK_API_URL = `http://localhost:${MOCK_API_PORT}`;

/** Holds back, breaks or refuses the uploads of one test. */
export async function controlUploads(
  request: APIRequestContext,
  token: string,
  command: UploadsControl,
): Promise<void> {
  const response = await request.post(`${MOCK_API_URL}/__uploads/control`, {
    params: { token },
    data: command,
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}

interface UploadsLog {
  seen: PartSeen[];
  held: number;
}

async function uploadsLog(request: APIRequestContext, token: string): Promise<UploadsLog> {
  const response = await request.get(`${MOCK_API_URL}/__uploads/log`, { params: { token } });
  expect(response.ok(), 'mock API answered').toBe(true);
  return (await response.json()) as UploadsLog;
}

/** Every part that reached the API whole, in order. */
export async function partsSeen(request: APIRequestContext, token: string): Promise<PartSeen[]> {
  return (await uploadsLog(request, token)).seen;
}

/** How many parts have reached the API and are held back, their senders still there. */
export async function partsHeld(request: APIRequestContext, token: string): Promise<number> {
  return (await uploadsLog(request, token)).held;
}
