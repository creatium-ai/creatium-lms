import { type Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { PERSON } from '../../__tests__/test-app.js';
import { ApiError } from '../../errors.js';
import { createAuthenticate } from '../authenticate.js';

const CLAIMS = { subject: 'subject-1', emailVerified: true };
const requestWith = (authorization?: string, more: Record<string, string> = {}) =>
  ({
    method: 'POST',
    headers: { authorization },
    get: (name: string) => more[name],
  }) as unknown as Request;

function setup() {
  const verify = vi.fn(() => Promise.resolve(CLAIMS));
  const load = vi.fn(() => Promise.resolve(PERSON));
  return { verify, load, authenticate: createAuthenticate(verify, load) };
}

describe('createAuthenticate', () => {
  it.each(['Bearer abc.def.ghi', 'bearer abc.def.ghi', 'BEARER abc.def.ghi'])(
    'checks the token from %j and loads the person',
    async (header) => {
      const { verify, load, authenticate } = setup();

      expect(await authenticate(requestWith(header))).toBe(PERSON);

      expect(verify).toHaveBeenCalledWith('abc.def.ghi');
      expect(load).toHaveBeenCalledWith(CLAIMS, { writes: true });
    },
  );

  it('hands over which company the request is for, and nothing it made up', async () => {
    const { load, authenticate } = setup();
    const company = { [COMPANY_HEADERS.open]: 'ORG-1', [COMPANY_HEADERS.page]: 'org-2' };
    await authenticate(requestWith('Bearer abc', company));
    expect(load).toHaveBeenCalledWith(CLAIMS, { opened: 'org-1', page: 'org-2', writes: true });
  });

  it.each([undefined, '', 'Bearer', 'Bearer ', 'Basic dXNlcjpwYXNz', 'abc.def.ghi', 'Bearer a b'])(
    'asks to sign in for the header %j without checking anything',
    async (header) => {
      const { verify, authenticate } = setup();

      const failure = await authenticate(requestWith(header)).catch((err: unknown) => err);

      expect(failure).toBeInstanceOf(ApiError);
      expect((failure as ApiError).code).toBe('unauthenticated');
      expect(verify).not.toHaveBeenCalled();
    },
  );

  it('does not load anyone when the token is refused', async () => {
    const { verify, load, authenticate } = setup();
    verify.mockRejectedValueOnce(new ApiError('unauthenticated', 'no'));

    await expect(authenticate(requestWith('Bearer abc'))).rejects.toThrow('no');
    expect(load).not.toHaveBeenCalled();
  });
});
