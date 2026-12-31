import { schema } from '@open-lms/db';
import { openTestDb } from '@open-lms/db/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { localRequest } from '../../__tests__/local-request.js';
import { createApp } from '../../app.js';

afterEach(() => vi.unstubAllEnvs());

it('keeps the company sign-in address /notifications', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  const { db, close } = await openTestDb();
  try {
    const name = 'Sample school';
    await db.insert(schema.organisations).values({ name, slug: 'notifications' });
    const response = await localRequest(createApp({ db }), 'GET', '/companies/notifications');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name });
  } finally {
    await close();
  }
});
