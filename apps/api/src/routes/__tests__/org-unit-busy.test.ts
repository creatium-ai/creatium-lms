import { expect, it } from 'vitest';
import { ErrorBody } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { localRequest } from '../../__tests__/local-request.js';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { registerOrgTreeRoutes } from '../org-tree.js';

const UNIT = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a0a';
const SOMEONE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a0b';

const deadlocked = {
  transaction: () =>
    Promise.reject(
      new Error('Failed query: insert', {
        cause: Object.assign(new Error('deadlock detected'), { code: '40P01' }),
      }),
    ),
} as unknown as Database;

it.each([
  ['put', `/org-units/${UNIT}/members/${SOMEONE}`],
  ['delete', `/org-units/${UNIT}/members/${SOMEONE}`],
  ['put', `/org-units/${UNIT}/roles/manager/people/${SOMEONE}`],
  ['delete', `/org-units/${UNIT}/roles/manager/people/${SOMEONE}`],
] as const)(
  '%s %s answers 409 when someone else is changing the same rows',
  async (method, path) => {
    const admin = { ...PERSON, permissions: ['people.manage' as const, 'roles.manage' as const] };
    const { app } = testApp(
      (api) => registerOrgTreeRoutes(api, () => deadlocked),
      signedInAs(admin),
    );

    const res = await localRequest(app, method, path);

    expect(res.status).toBe(409);
    expect(ErrorBody.parse(res.body).error).toMatchObject({
      code: 'conflict',
      message: 'Someone else is changing this unit or person right now. Try again.',
    });
  },
);
