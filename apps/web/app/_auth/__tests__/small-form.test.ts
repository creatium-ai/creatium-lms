// @vitest-environment node
import { expect, it } from 'vitest';
import { smallForm } from '../small-form';

const post = (body: BodyInit | null, headers: Record<string, string> = {}) =>
  new Request('https://learn.example.test/auth/sign-in', {
    method: 'POST',
    body,
    headers,
    ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
  });

it('reads both kinds of form', async () => {
  const typed = await smallForm(post(new URLSearchParams({ email: 'ada+1@example.test' })));
  expect(typed?.get('email')).toBe('ada+1@example.test');
  const parts = new FormData();
  parts.set('returnTo', '/learner');
  expect((await smallForm(post(parts)))?.get('returnTo')).toBe('/learner');
});

it('reads nothing from no body, or from one that is no form', async () => {
  expect(await smallForm(post(null))).toBeNull();
  expect(await smallForm(post('{}', { 'content-type': 'application/json' }))).toBeNull();
});

it('stops reading one that is too large', async () => {
  let given = 0;
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      given += 1024;
      controller.enqueue(new Uint8Array(1024).fill(97));
    },
  });
  const type = { 'content-type': 'application/x-www-form-urlencoded' };
  expect(await smallForm(post(endless, type))).toBeNull();
  expect(given).toBeLessThan(64 * 1024);
});
