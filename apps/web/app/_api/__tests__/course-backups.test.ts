// @vitest-environment node
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { aCourse } from '../../../test/courses';
import { openBackup, restoreBackup } from '../course-backups';

const ID = '7f1c3a52-6a4e-4a53-9a7d-0a4d4f0c7b11';
let server: Server | undefined;
afterEach(() => server?.close());

async function api(answer: RequestListener) {
  const listening = createServer(answer);
  server = listening;
  await new Promise<void>((ready) => listening.listen(0, '127.0.0.1', ready));
  const { port } = listening.address() as AddressInfo;
  return { token: 'abc.def', baseUrl: `http://127.0.0.1:${port}` };
}

it('opens a file by its id only, and tells a refusal', async () => {
  const asked: (string | undefined)[] = [];
  const context = await api((req, res) => {
    asked.push(req.url);
    res.end('PK');
  });
  const answer = await openBackup(ID, context);
  expect(answer.ok && (await answer.data.text())).toBe('PK');
  expect(await openBackup('../settings', context)).toMatchObject({ failure: { status: 404 } });
  expect(asked).toEqual([`/course-backups/${ID}/file`]);
});

it('passes the key on, and reads the new course', async () => {
  const made = { course: aCourse(), toolsLeftOut: [] };
  const asked: string[] = [];
  const context = await api((req, res) => {
    asked.push(`${req.method} ${req.url}`);
    res.writeHead(201).end(JSON.stringify(made));
  });
  const key = crypto.randomUUID();
  expect(await restoreBackup(ID, key, context)).toEqual({ ok: true, data: made });
  expect(await restoreBackup(ID, '../me', context)).toMatchObject({ failure: { status: 400 } });
  expect(asked).toEqual([`POST /course-backups/${ID}/restore?key=${key}`]);
});
