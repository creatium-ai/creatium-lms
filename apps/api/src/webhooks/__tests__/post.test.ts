import { createServer, request as requestHttp, type RequestListener, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { leadsTo, outsideAddress, unknownName } from '../../__tests__/webhooks.js';
import { checkedWebhookUrl } from '../settings.js';
import { webhookPost } from '../post.js';

let server: Server | undefined;
afterEach(
  () =>
    new Promise<void>((done) => {
      server?.closeAllConnections();
      if (server) {
        server.close(() => done());
      } else {
        done();
      }
      server = undefined;
    }),
);

async function listening(answer: RequestListener): Promise<string> {
  server = createServer(answer);
  await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/in`;
}

const MESSAGE = { headers: { 'webhook-id': 'one' }, body: '{"id":"one"}' };
/** The same request without TLS, to a server of this test. */
const post = webhookPost({
  rules: { allowThisMachine: true },
  request: requestHttp,
  timeoutMs: 500,
});

describe('sending a message', () => {
  it('posts the body with its headers, and has arrived at any 2xx', async () => {
    const seen = vi.fn();
    const url = await listening((req, res) => {
      let body = '';
      req.on('data', (part) => (body += part));
      req.on('end', () => {
        seen(req.method, req.headers['webhook-id'], body);
        res.writeHead(204).end();
      });
    });
    expect(await post(url, MESSAGE)).toEqual({ httpStatus: 204 });
    expect(seen).toHaveBeenCalledWith('POST', 'one', MESSAGE.body);
  });

  it('never follows a redirect', async () => {
    const paths: (string | undefined)[] = [];
    const url = await listening((req, res) => {
      paths.push(req.url);
      res.writeHead(307, { location: '/inside' }).end();
    });
    expect(await post(url, MESSAGE)).toEqual({ httpStatus: 307, failure: 'REDIRECTED' });
    expect(paths).toEqual(['/in']);
  });

  it('says when it is refused, and when nobody answers in time', async () => {
    const refusing = await listening((_req, res) => res.writeHead(500).end('a long story'));
    expect(await post(refusing, MESSAGE)).toEqual({ httpStatus: 500, failure: 'REFUSED' });
    server?.closeAllConnections();
    server?.close();
    const silent = await listening(() => undefined);
    expect(await post(silent, MESSAGE)).toEqual({ failure: 'NO_ANSWER' });
  });
});

describe('an address inside', () => {
  const INSIDE = ['127.0.0.1', '10.0.0.8', '192.168.1.1', '169.254.169.254', '[::1]', '0x7f.1'];

  it.each(INSIDE)('is not called at a send: %s', async (host) => {
    const request = vi.fn();
    const strict = webhookPost({ request });
    expect(await strict(`https://${host}/in`, MESSAGE)).toEqual({ failure: 'NO_ANSWER' });
    expect(request).not.toHaveBeenCalled();
  });

  it('is not called through a name either', async () => {
    const hit = vi.fn();
    const url = await listening((_req, res) => {
      hit();
      res.end();
    });
    // The rules of a real send: the lookup of the connection refuses it.
    const strict = webhookPost({ request: requestHttp });
    const named = url.replace('127.0.0.1', 'localhost');
    expect(await strict(named, MESSAGE)).toEqual({ failure: 'NO_ANSWER' });
    expect(hit).not.toHaveBeenCalled();
  });

  it.each(INSIDE)('is not saved: %s', async (host) => {
    await expect(checkedWebhookUrl(`https://${host}/in`)).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('is not saved by a name, and one outside is, as it is kept', async () => {
    const url = 'https://Hooks.example.test';
    for (const dns of [leadsTo('10.1.2.3'), unknownName]) {
      await expect(checkedWebhookUrl(url, dns)).rejects.toThrow(
        /^This address cannot be reached from the internet$/,
      );
    }
    expect(await checkedWebhookUrl(url, outsideAddress)).toBe('https://hooks.example.test/');
  });
});
