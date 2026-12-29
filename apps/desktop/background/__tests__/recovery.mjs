/* global window */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, expect } from '@playwright/test';
import { executablePath, openFixture } from '../../__tests__/runtime.mjs';
const profile = await mkdtemp(join(tmpdir(), 'lms-recovery-'));
const firstId = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
const secondId = '92e82ca8-98d9-435e-a496-4d0bd7e45bf0';
const course = '/courses/' + firstId;
const requests = [];
const courseReads = [];
let courseCookie = false;
const homes = new Map([
  ['/account/lms/open?id=' + firstId, '/one'],
  ['/account/lms/open?id=' + secondId, '/two'],
]);
const server = createServer((request, response) => {
  requests.push(request.url);
  if (request.url.startsWith('/learner-api/me/courses?')) {
    const send = courseReads.shift();
    return send ? send(response, request) : response.writeHead(401).end();
  }
  if (homes.has(request.url)) {
    return response.writeHead(302, { Location: homes.get(request.url) }).end();
  }
  if (request.url === '/admin/people') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return response.end('<title>People · Art school admin</title>');
  }
  if (request.url === '/again') {
    response.setHeader(
      'Set-Cookie',
      'lms_refresh_token=' + randomUUID() + '; HttpOnly; SameSite=Lax; Path=/',
    );
  }
  if (request.url === course) {
    response.writeHead(307, { Location: '/account/lms/open?address=two&course=' + firstId }).end();
    return;
  }
  sendHome(request, response);
});

function sendHome(request, response) {
  const id = request.url === '/two' ? secondId : firstId;
  const learner = ['/learner', '/courses'].includes(request.url);
  if (['/one', '/two'].includes(request.url) || (learner && courseCookie)) {
    response.setHeader('Set-Cookie', 'lms_company=' + id + '; HttpOnly; SameSite=Lax; Path=/');
  }
  response.writeHead(200, { 'Content-Type': 'text/html' });
  response.end(
    '<script>localStorage.setItem("lms_open","' + id + '")</script><h1>Course list</h1>',
  );
}

async function launch(text, check, background = false) {
  if (text !== undefined) {
    await writeFile(join(profile, 'background.json'), text);
  }
  const app = await electron.launch({
    executablePath,
    args: [
      join(import.meta.dirname, 'profile.mjs'),
      '--hidden',
      ...(background ? ['--background'] : []),
      '--user-data-dir=' + profile,
    ],
    timeout: 30000,
  });
  try {
    if (background) {
      await expect
        .poll(() => app.evaluate(({ app }) => typeof Reflect.get(app, 'testLabels')))
        .toBe('function');
      await check(app, undefined);
      return;
    }
    const first = await app.firstWindow({ timeout: 15000 });
    await first.waitForLoadState();
    await check(app, first);
  } finally {
    await app.close();
  }
}

export async function courseSession(withCookie, check) {
  courseCookie = withCookie;
  try {
    await launch('{"sites":[]}', check);
  } finally {
    courseCookie = false;
  }
}

async function open(app, _first, address) {
  const page = await openFixture(app, address);
  await expect(page.getByRole('heading')).toHaveText('Course list');
  assert.equal(await page.evaluate(() => 'desktop' in window), false);
  return page;
}

export { profile, firstId, secondId, course, requests, courseReads, server, launch, open };
