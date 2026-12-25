import process from 'node:process';
import { expect, test } from '../../fixtures/test';
import { FRONT_PAGE_URL } from '../../helpers/ports';

test('no other site may show a page of the app in a frame', async ({ request }) => {
  const headers = (await request.get('/sign-in')).headers();
  expect(headers['content-security-policy']).toBe("frame-ancestors 'self'");
  expect(headers['x-frame-options']).toBe('SAMEORIGIN');
  expect(headers['x-content-type-options']).toBe('nosniff');
});

test('the front page keeps its own, stricter policy', async ({ request }) => {
  test.skip(!!process.env.E2E_BASE_URL, 'A deployed LMS has its own front page setting.');
  const headers = (await request.get(FRONT_PAGE_URL)).headers();
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['content-security-policy']).not.toContain("frame-ancestors 'self'");
  expect(headers['x-frame-options']).toBe('DENY');
});
