// @vitest-environment node
import {
  createServer,
  get,
  type IncomingMessage,
  type RequestListener,
  type Server,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NextApiRequest, NextApiResponse } from 'next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import sendLessonVideo from '../../../../pages/api/media/courses/[courseId]/items/[itemId]';
import { answerPreview, answerVideo } from '../answer-video';

const TOKEN = 'invented-address';
const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

async function listen(answer: RequestListener): Promise<string> {
  const server = createServer(answer);
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** The web app in front of an API that answers this way. */
async function site(api: RequestListener): Promise<string> {
  const baseUrl = await listen(api);
  return listen((req, res) => void answerVideo(req, res, TOKEN, { baseUrl }));
}

const part: RequestListener = (req, res) => {
  const [first, last] = (/=(\d+)-(\d+)/.exec(req.headers.range ?? '') ?? []).slice(1).map(Number);
  const length = (last ?? 0) - (first ?? 0) + 1;
  res.writeHead(206, {
    'content-type': 'video/mp4',
    'accept-ranges': 'bytes',
    'content-range': `bytes ${first}-${last}/900`,
    'content-length': length,
  });
  res.end(req.method === 'HEAD' ? undefined : 'x'.repeat(length));
};

describe('what reaches the player', () => {
  it('is the part it asked for, with its length: Safari begins with two bytes', async () => {
    const got = await fetch(await site(part), { headers: { range: 'bytes=0-1' } });
    expect(got.status).toBe(206);
    expect(got.headers.get('content-length')).toBe('2');
    expect(got.headers.get('content-range')).toBe('bytes 0-1/900');
    expect(got.headers.has('transfer-encoding')).toBe(false);
    expect(await got.text()).toBe('xx');
  });

  it('is the length alone for a question about the file', async () => {
    const got = await fetch(await site(part), { method: 'HEAD', headers: { range: 'bytes=0-9' } });
    expect(got.headers.get('content-length')).toBe('10');
    expect(await got.text()).toBe('');
  });

  it.each(['POST', 'PUT', 'DELETE'])(
    'is nothing for %s, which never reaches the API',
    async (method) => {
      let reached = false;
      const address = await site((_req, res) => {
        reached = true;
        res.end();
      });
      expect((await fetch(address, { method })).status).toBe(405);
      expect(reached).toBe(false);
    },
  );

  it('ends when the API stops half way, and the site stays up', async () => {
    const address = await site((req, res) => {
      if (req.headers.range) {
        part(req, res);
        return;
      }
      res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': '1000' });
      res.write('half');
      setTimeout(() => res.destroy(), 50);
    });
    const broken = await fetch(address);
    await expect(broken.text()).rejects.toThrow();
    expect((await fetch(address, { headers: { range: 'bytes=0-1' } })).status).toBe(206);
  });

  it('lets the API go when the learner leaves', async () => {
    let gone: () => void = () => undefined;
    const left = new Promise<void>((resolve) => (gone = resolve));
    const address = await site((_req, res) => {
      res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': '1000000' });
      res.write('first');
      res.on('close', gone);
    });
    const answer = await new Promise<IncomingMessage>((resolve) => get(address, resolve));
    answer.on('error', () => undefined);
    answer.destroy();
    await left;
  });
});

it('asks for a still picture as the person signed in, in the LMS they opened last', async () => {
  const lms = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
  const course = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a02';
  const baseUrl = await listen((req, res) => {
    const known =
      req.headers['x-lms-company'] === lms && req.headers.authorization === 'Bearer theirs';
    res.writeHead(known ? 200 : 404, { 'content-type': 'video/mp4' }).end();
  });
  const statusFor = async (cookies: Record<string, string>) => {
    const address = await listen(
      (req, res) =>
        void answerPreview(Object.assign(req, { cookies }), res, { courseId: course }, { baseUrl }),
    );
    return (await fetch(address)).status;
  };
  expect(await statusFor({ lms_access_token: 'theirs', lms_company: lms })).toBe(200);
  expect(await statusFor({ lms_access_token: 'theirs', lms_company: 'x' })).not.toBe(200);
});

it('names the file an author’s player began with, and never two of them', async () => {
  const asked: string[] = [];
  const api = await listen((req, res) => {
    asked.push(req.url ?? '');
    part(req, res);
  });
  vi.stubEnv('API_BASE_URL', api);
  const [courseId, itemId, file] = ['1', '2', '3'].map(
    (last) => `33333333-3333-4333-8333-33333333331${last}`,
  );
  const statusFor = async (query: Partial<Record<string, string | string[]>>) => {
    const cookies = { lms_access_token: 'theirs' };
    const address = await listen((req, res) => {
      const from = Object.assign(req, { cookies, query: { courseId, itemId, ...query } });
      void sendLessonVideo(from as unknown as NextApiRequest, res as NextApiResponse);
    });
    return (await fetch(address, { headers: { range: 'bytes=0-1' } })).status;
  };

  expect(await statusFor({ file })).toBe(206);
  expect(await statusFor({})).toBe(206);
  expect(await statusFor({ file: [file!, file!] })).toBe(404);
  const video = `/courses/${courseId}/preview/items/${itemId}/video`;
  expect(asked).toEqual([`${video}?file=${file}`, video]);
  vi.unstubAllEnvs();
});
