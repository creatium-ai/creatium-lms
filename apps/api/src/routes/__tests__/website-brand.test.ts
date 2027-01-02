import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBody, WebsiteBrandAnswer, WebsitePictures } from '@open-lms/contracts';
import { type AddressRules } from '../../lti/tool-address.js';
import type * as toolFetchFile from '../../lti/tool-fetch.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { websiteWith } from '../../website-brand/__tests__/website.js';
import { registerWebsiteBrandRoutes } from '../website-brand.js';

// What the route asks for when no test hands it a website.
const { rules } = vi.hoisted(() => ({ rules: [] as unknown[] }));
vi.mock('../../lti/tool-fetch.js', async (original) => {
  const real = await original<typeof toolFetchFile>();
  return {
    ...real,
    toolFetch: (given: AddressRules) => {
      rules.push(given);
      return real.toolFetch(given);
    },
  };
});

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
  const callers = new Map<string, Principal>();
  const { app } = testApp(
    (api) => registerWebsiteBrandRoutes(api, website),
    (req) => signedInAs(callers.get(req.headers.authorization ?? '') ?? ADMIN)(req),
  );
  return (address: string, principal = ADMIN, path = PATH) => {
    const header = `Bearer ${callers.size}`;
    callers.set(header, principal);
    return request(app).post(path).set('authorization', header).send({ address });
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
      const reading = ask(address).then(({ status }) => {
        isRead = true;
        return status;
      });
      let longest = 0;
      while (!isRead) {
        const start = performance.now();
        expect((await ask('no website')).status).toBe(400);
        longest = Math.max(longest, performance.now() - start);
      }
      // Nothing found, or no time to find it.
      expect([200, 429]).toContain(await reading);
      expect(longest).toBeLessThan(1000);
    },
  );

  it('hands out its pictures from an address of its own', async () => {
    const { status, body } = await server()('plumfield.example', ADMIN, `${PATH}/pictures`);
    expect(status).toBe(200);
    expect(WebsitePictures.parse(body)).toEqual({ logos: [], photos: [] });
  });

  it('reports an unreadable website without saying why', async () => {
    const response = await server()('absent.example', ADMIN, PATH + '/pictures');
    expect(response.status).toBe(404);
    expect(ErrorBody.parse(response.body).error.code).toBe('not_found');
  });

  it('asks in the name of the company, so that companies take turns', async () => {
    const askers: unknown[] = [];
    const ask = server((url, init) => {
      askers.push(init?.who);
      return fetch(url, init);
    });
    const other = { ...ADMIN, organisationId: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6b03' };
    await ask('plumfield.example');
    await ask('plumfield.example', other);
    expect(askers).toEqual([ADMIN.organisationId, other.organisationId]);
  });

  it('asks only for addresses on the internet', () => {
    expect(rules).toEqual([{ allowThisMachine: false, publicOnly: true }]);
  });

  it('reads two websites at a time, and one for each company', async () => {
    let now = 0;
    let most = 0;
    const ask = server(async () => {
      now += 1;
      most = Math.max(most, now);
      await new Promise((resolve) => setTimeout(resolve, 200));
      now -= 1;
      return new Response(null, { status: 404 });
    });
    const company = (at: number) => ({
      ...ADMIN,
      organisationId: `0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6c0${at}`,
    });
    const statusOf = async (at: number, path = PATH) =>
      (await ask('slow.example', company(at), path)).status;
    // Its colors and its pictures take turns too.
    const both = [statusOf(1), statusOf(1, `${PATH}/pictures`), statusOf(1)];
    expect((await Promise.all(both)).sort()).toEqual([200, 404, 429]);
    expect(most).toBe(1);
    expect(await Promise.all([1, 2, 3].map((at) => statusOf(at)))).toEqual([200, 200, 200]);
    expect(most).toBe(2);
  });

  it('does not count a try that was turned away', async () => {
    const ask = server(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return new Response(null, { status: 404 });
    });
    const status = async () => (await ask('slow.example')).status;
    expect((await Promise.all([status(), status(), status()])).sort()).toEqual([200, 200, 429]);
    for (let time = 2; time < 10; time += 1) {
      expect(await status()).toBe(200);
    }
    expect(await status()).toBe(429);
  });

  it('stops when the person has left', async () => {
    const asked: string[] = [];
    const stopped: string[] = [];
    const ask = server((url, init) => {
      asked.push(String(url));
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          stopped.push(String(url));
          reject(new Error('stopped'));
        });
      });
    });
    const first = ask('slow.example');
    first.end(() => {});
    await vi.waitFor(() => expect(asked).toEqual(['https://slow.example/']));
    const next = ask('other.example', ADMIN, PATH + '/pictures');
    next.end(() => {});
    try {
      first.abort();
      await vi.waitFor(() => {
        expect(stopped).toEqual(['https://slow.example/']);
        expect(asked).toEqual(['https://slow.example/', 'https://other.example/']);
      });
    } finally {
      next.abort();
    }
    await vi.waitFor(() => expect(stopped).toHaveLength(2));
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
