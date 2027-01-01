import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { SentMessage } from '@open-lms/contracts';
import { expect } from '../../../fixtures/test';
import { MOCK_API_PORT, PEOPLE } from '../../../mock-api/personas';

const API = `http://localhost:${MOCK_API_PORT}`;
const as = (token: string) => ({ authorization: `Bearer ${token}` });

/** Turns messages on for the company. `token` is that of the admin. */
export async function turnOn(request: APIRequestContext, token: string): Promise<void> {
  const data = { enabled: true, version: 0 };
  const saved = await request.put(`${API}/admin/messages`, { headers: as(token), data });
  expect(saved.ok()).toBe(true);
}

/** The learner and the author of their course are the two who can write here. */
export async function write(
  request: APIRequestContext,
  token: string,
  to: 'learner' | 'author',
  text: string,
): Promise<SentMessage> {
  const data = { id: randomUUID(), personId: PEOPLE[to].id, text };
  const sent = await request.post(`${API}/me/messages`, { headers: as(token), data });
  expect(sent.ok()).toBe(true);
  return SentMessage.parse(await sent.json());
}

/** Reports a message of the other person. */
export async function report(
  request: APIRequestContext,
  token: string,
  { conversationId, id }: SentMessage,
): Promise<void> {
  const path = `/me/messages/${conversationId}/messages/${id}/report`;
  const told = await request.post(API + path, { headers: as(token) });
  expect(told.ok()).toBe(true);
}
