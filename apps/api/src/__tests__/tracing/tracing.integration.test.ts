import { fork, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { afterEach, expect, it } from 'vitest';
import { plain, startCollector } from './collector.js';

const PRELOAD = new URL('../../instrument.ts', import.meta.url).href;
const SERVER = new URL('server.ts', import.meta.url);
/** What a stop may take longer with a collector that says nothing. */
const LIMIT_MS = 2000;
const ERROR = 2;

const ends: (() => void)[] = [];
afterEach(() => {
  for (const end of ends.splice(0)) {
    end();
  }
});

async function startServer(collector: string) {
  const child: ChildProcess = fork(SERVER, [], {
    execArgv: ['--import', 'tsx', '--import', PRELOAD],
    env: { ...process.env, OTEL_EXPORTER_OTLP_ENDPOINT: collector },
  });
  ends.push(() => child.kill('SIGKILL'));
  const [port] = await once(child, 'message');
  return {
    ask: (path: string) => fetch(`http://127.0.0.1:${String(port)}${path}`),
    /** Resolves with how long the last send took. */
    stop: async () => {
      const ended = once(child, 'message');
      const from = performance.now();
      child.send('stop');
      await ended;
      return performance.now() - from;
    },
  };
}

async function collecting(answers?: boolean) {
  const collector = await startCollector(answers);
  ends.push(collector.close);
  return collector;
}

it('sends requests and rounds of a job when the server stops, and no value of a failed query', async () => {
  const collector = await collecting();
  const server = await startServer(collector.address);
  expect((await server.ask('/people/7')).status).toBe(200);
  expect((await server.ask('/fails')).status).toBe(500);
  await server.stop();

  const spans = collector.spans();
  const job = (name: string) => spans.find((span) => span.name === `job ${name}`);
  expect(plain(job('old-mail')?.attributes ?? [])).toMatchObject({
    'open_lms.job.name': 'old-mail',
    'open_lms.job.outcome': 'partly',
  });
  expect(job('mail')?.status).toEqual({ code: ERROR });
  expect(spans.map((span) => span.name)).toContain('GET /people/:id');

  const errors = spans.flatMap((span) => span.events ?? []);
  expect(errors.length).toBeGreaterThan(0);
  expect(plain(errors[0]?.attributes ?? [])).toHaveProperty('exception.type');
  expect(collector.text()).not.toMatch(/ada|example\.test|insert into/i);
});

it.each([
  ['is down', async () => 'http://127.0.0.1:9'],
  ['never answers', async () => (await collecting(false)).address],
])('answers and stops in time when the collector %s', async (_what, address) => {
  const server = await startServer(await address());
  expect((await server.ask('/people/7')).status).toBe(200);
  expect(await server.stop()).toBeLessThan(LIMIT_MS + 1000);
});

it('sends nothing without an address', async () => {
  const server = await startServer('');
  expect((await server.ask('/people/7')).status).toBe(200);
  expect(await server.stop()).toBeLessThan(500);
});
