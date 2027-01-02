// @vitest-environment node
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { aCourse, COURSE_ID } from '../../../test/courses';
import {
  forwardCourseFile,
  forwardFileToCheck,
  forwardMoodleFile,
  openCourseFile,
} from '../course-file';

let server: Server | undefined;
afterEach(() => server?.close());

async function api(answer: RequestListener) {
  const listening = createServer(answer);
  server = listening;
  await new Promise<void>((ready) => listening.listen(0, '127.0.0.1', ready));
  const { port } = listening.address() as AddressInfo;
  return { token: 'abc.def', baseUrl: `http://127.0.0.1:${port}` };
}
const refusal = (code: string, path: string) =>
  JSON.stringify({
    error: { code, message: 'not for the page', requestId: 'r', details: [{ path }] },
  });

describe('the file of a course', () => {
  it('comes as it is sent', async () => {
    const context = await api((req, res) => {
      res.setHeader('content-type', 'application/zip');
      res.end(`${req.method} ${req.url} ${req.headers.authorization}`);
    });
    const answer = await openCourseFile(COURSE_ID, context);
    expect(answer.ok && (await answer.data.text())).toBe(
      `GET /courses/${COURSE_ID}/export Bearer abc.def`,
    );
  });

  it('is asked for only by an id, and a refusal is told', async () => {
    const context = await api((_req, res) => {
      res.statusCode = 413;
      res.end(refusal('payload_too_large', 'course'));
    });
    expect(await openCourseFile('../me', context)).toMatchObject({ failure: { status: 404 } });
    expect(await openCourseFile(COURSE_ID, context)).toMatchObject({
      ok: false,
      failure: { code: 'payload_too_large', status: 413 },
    });
  });

  const sent = (query = '') =>
    new Request(`http://lms.test/${query}`, {
      ...{ method: 'PUT', body: 'PK', headers: { 'content-length': '2' } },
    });

  it('is handed on, and the new course and what was left out are read', async () => {
    const made = { course: aCourse(), toolsLeftOut: [{ module: 'Practice', title: 'Ask' }] };
    let seen = '';
    const context = await api((req, res) => {
      seen = `${req.method} ${req.url} ${req.headers['content-type']}`;
      req.resume().on('end', () => res.writeHead(201).end(JSON.stringify(made)));
    });
    expect(await forwardCourseFile(sent(), context)).toEqual({ ok: true, data: made });
    expect(seen).toBe('POST /courses/import application/zip');
  });

  it('is handed on to be looked into', async () => {
    const checked = { title: 'Fire safety', kind: null, modules: [], toolsLeftOut: [] };
    let seen = '';
    const context = await api((req, res) => {
      seen = `${req.method} ${req.url} ${req.headers['content-type']}`;
      req.resume().on('end', () => res.end(JSON.stringify(checked)));
    });
    const key = crypto.randomUUID();
    expect(await forwardFileToCheck(sent(`?key=${key}&more=1`), context)).toEqual({
      ...{ ok: true, data: checked },
    });
    expect(seen).toBe(`POST /courses/import/check?key=${key} application/zip`);
  });

  it('is handed on with its key, and with nothing else from the address', async () => {
    const urls: (string | undefined)[] = [];
    const context = await api((req, res) => {
      urls.push(req.url);
      req.resume().on('end', () => res.writeHead(500).end());
    });
    const key = crypto.randomUUID();
    await forwardCourseFile(sent(`?key=${key}&more=1`), context);
    expect(urls).toEqual([`/courses/import?key=${key}`]);
    expect(await forwardCourseFile(sent('?key=../me'), context)).toMatchObject({
      failure: { code: 'validation_failed', status: 400 },
    });
    expect(urls).toHaveLength(1);
  });

  it('says where in the file something is wrong', async () => {
    const context = await api((req, res) => {
      req.resume().on('end', () => {
        res.writeHead(422).end(refusal('package_refused', 'pages/1.json'));
      });
    });
    expect(await forwardCourseFile(sent(), context)).toMatchObject({
      failure: { code: 'package_refused', paths: ['pages/1.json'] },
    });
  });
});

describe('the backup of a course in Moodle', () => {
  const send = (address: string) =>
    new Request(`https://lms.example.test/admin-api/courses/from-moodle${address}`, {
      ...{ method: 'PUT', headers: { 'content-length': '6' }, body: 'backup' },
    });

  it('goes to the API as what it is, and the answer says what was left out', async () => {
    const seen: unknown[] = [];
    const leftOut = { count: 0, first: [] };
    const context = await api((req, res) => {
      seen.push(req.method, req.url, req.headers['content-type']);
      req.resume().on('end', () => {
        res.statusCode = 201;
        res.end(JSON.stringify({ course: aCourse(), leftOut }));
      });
    });
    const answer = await forwardMoodleFile(send(`?key=${COURSE_ID}`), context);
    expect(answer).toMatchObject({ ok: true, data: { leftOut } });
    expect(seen).toEqual([
      ...['POST', `/courses/import/moodle?key=${COURSE_ID}`, 'application/vnd.moodle.backup'],
    ]);
  });

  it('is not sent with a key that is none', async () => {
    const context = { token: 'abc.def', baseUrl: 'http://127.0.0.1:1' };
    const answer = await forwardMoodleFile(send('?key=1'), context);
    expect(answer).toMatchObject({ ok: false, failure: { code: 'validation_failed' } });
  });
});
