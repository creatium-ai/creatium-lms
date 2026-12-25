import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ErrorBody, WebsiteBrandAnswer, WebsitePictures } from '@open-lms/contracts';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { websiteWith } from '../../website-brand/__tests__/website.js';
import { registerWebsiteBrandRoutes } from '../website-brand.js';

const PATH = '/admin/brand/website';
const { fetch } = websiteWith({
  'https://plumfield.example/': '<style>:root { --brand: #6b2d6b }</style>',
  // Read in the server's own thread, each of these kept everybody waiting for many seconds.
  'https://deep.example/': '<div>'.repeat(200_000),
  'https://circle.example/': `<style>:root{--z:${'var(--z)'.repeat(120)}}a{${'color:var(--z);'.repeat(60_000)}}</style>`,
});
const ADMIN: Principal = {
  id: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6b01',
  organisationId: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6b02',
  email: 'ada@example.test',
  displayName: 'Ada',
  roles: ['admin'],
  permissions: ['org.manage'],
};

/** One server, so what one company does is remembered. */
function server(website = fetch) {
  let caller = ADMIN;
  const { app } = testApp(
    (api) => registerWebsiteBrandRoutes(api, website),
    (...given) => signedInAs(caller)(...given),
  );
  return (address: string, principal = ADMIN, path = PATH) => {
    caller = principal;
    return request(app).post(path).send({ address });
  };
}

describe('reading a brand from a website', () => {
  it('proposes what it finds', async () => {
    const { status, body } = await server()('plumfield.example');
    expect(status).toBe(200);
    expect(WebsiteBrandAnswer.parse(body).brand?.colors.main).toBe('#6B2D6B');
  });

  it('answers the same for a website that is not there and one it may not call', async () => {
    const ask = server();
    for (const address of ['nobody.example', 'metadata.google.internal']) {
      const { status, body } = await ask(address);
      expect([status, body]).toEqual([200, { brand: null }]);
    }
  });

  it.each(['deep.example', 'circle.example'])(
    'goes on answering others while it reads %s',
    { timeout: 60_000 },
    async (address) => {
      const ask = server();
      let isRead = false;
      const reading = ask(address).then(({ status, body }) => {
        isRead = true;
        return [status, body] as unknown[];
      });
      let longest = 0;
      while (!isRead) {
        const start = performance.now();
        expect((await ask('no website')).status).toBe(400);
        longest = Math.max(longest, performance.now() - start);
      }
      expect(await reading).toEqual([200, { brand: null }]);
      expect(longest).toBeLessThan(1000);
    },
  );

  it('hands out its pictures from an address of its own', async () => {
    const { status, body } = await server()('plumfield.example', ADMIN, `${PATH}/pictures`);
    expect(status).toBe(200);
    expect(WebsitePictures.parse(body)).toEqual({ logos: [], photos: [] });
  });

  it('reads two websites at a time, and lets only a few wait', async () => {
    let now = 0;
    let most = 0;
    const ask = server(async () => {
      now += 1;
      most = Math.max(most, now);
      await new Promise((resolve) => setTimeout(resolve, 100));
      now -= 1;
      return new Response(null, { status: 404 });
    });
    const answers = await Promise.all(
      Array.from({ length: 10 }, (_one, at) =>
        ask('slow.example', ADMIN, at % 2 ? PATH : `${PATH}/pictures`),
      ),
    );
    const statuses = answers.map(({ status }) => status).sort();
    expect(statuses).toEqual([...Array<number>(6).fill(200), ...Array<number>(4).fill(429)]);
    expect(most).toBe(2);
    expect((await ask('plumfield.example', { ...ADMIN, organisationId: ADMIN.id })).status).toBe(
      200,
    );
  });

  it('refuses what is no website', async () => {
    const { status, body } = await server()('https://127.0.0.1/admin');
    expect(status).toBe(400);
    expect(ErrorBody.parse(body).error.details?.[0]?.path).toBe('body.address');
  });

  it('is only for those who manage the company', async () => {
    const learner = { ...ADMIN, roles: ['learner'], permissions: [] };
    expect((await server()('plumfield.example', learner)).status).toBe(403);
  });

  it('is limited for each company on its own', async () => {
    const ask = server();
    for (let time = 0; time < 10; time += 1) {
      expect((await ask('nobody.example')).status).toBe(200);
    }
    const refused = await ask('nobody.example');
    expect(refused.status).toBe(429);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    const other = { ...ADMIN, organisationId: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6b03' };
    expect((await ask('nobody.example', other)).status).toBe(200);
  });
});
