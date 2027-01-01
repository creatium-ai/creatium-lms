import { createHmac } from 'node:crypto';
import { expect, it } from 'vitest';
import { newWebhookSecret, webhookBody, webhookHeaders } from '../message.js';

const ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const told = {
  id: ID,
  event: 'course.completed',
  personId: 'aaaaaaaa-0000-4000-8000-000000000002',
  courseId: 'aaaaaaaa-0000-4000-8000-000000000003',
  courseTitle: 'Fire safety',
  certificateId: null,
  happenedAt: '2027-01-01T10:00:00.000Z',
};

it('has ids, the course title and the time, and nothing else', () => {
  const userId = 'aaaaaaaa-0000-4000-8000-000000000009';
  const row = { ...told, userId, email: 'ada@example.test', url: 'https://hooks.example.test' };
  expect(JSON.parse(webhookBody(row))).toEqual({
    id: ID,
    type: 'course.completed',
    timestamp: told.happenedAt,
    data: { personId: told.personId, courseId: told.courseId, courseTitle: 'Fire safety' },
  });
});

it('is signed over its id, the time and the body, with the secret the admin was shown', () => {
  const secret = newWebhookSecret();
  expect(secret).toMatch(/^whsec_[A-Za-z0-9+/]{43}=$/);
  const body = webhookBody(told);
  const headers = webhookHeaders({ id: ID, body, secrets: [secret] }, 1_798_797_600_500);
  const key = Buffer.from(secret.replace('whsec_', ''), 'base64');
  const signature = createHmac('sha256', key).update(`${ID}.1798797600.${body}`).digest('base64');
  expect(headers).toMatchObject({
    'webhook-id': ID,
    'webhook-timestamp': '1798797600',
    'webhook-signature': `v1,${signature}`,
  });
  expect(newWebhookSecret()).not.toBe(secret);
});
