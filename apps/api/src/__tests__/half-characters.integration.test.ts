import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { ErrorBody, NO_HALF_CHARACTER, permissionsOf, ROLES } from '@open-lms/contracts';
import { openTestDb, seedOrganisation } from '@open-lms/db/testing';
import { createApp, type AppOptions } from '../app.js';
import { type RouteInfo } from '../http/route.js';
import { shapesOf } from '../http/route-shapes.js';
import { secretBox } from '../modules/connectors/secret-box.js';
import { testLaunchKey } from './launch-key.js';
import { PERSON, signedInAs } from './test-app.js';

const ID = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const HALF = 'secret-\ud83d';
const SOURCE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

vi.stubEnv('COMPANY_ADDRESSES', 'true');
const { db, close } = await openTestDb();
const caller = { ...PERSON, roles: [...ROLES], permissions: permissionsOf(ROLES) };
const organisationId = await seedOrganisation(db);
// With every setting that adds a route.
const app = createApp({
  db,
  authenticate: signedInAs({ ...caller, organisationId }),
  launchKey: (await testLaunchKey()).key,
  contextInstallMode: 'connected',
  connectors: { box: secretBox(Buffer.alloc(32)) },
  firstAdminPage: {} as AppOptions['firstAdminPage'],
});
const routes = (app.locals.routes as RouteInfo[]).filter((route) => shapesOf(route)?.body);

afterAll(close);

describe('half a character in a JSON body', () => {
  it('is tried on every route that takes one', () => {
    expect(routes.length).toBeGreaterThan(60);
  });

  // The field is one no route knows. Whatever fields a route has, they are looked at the same way.
  it.each(routes.map((route) => [`${route.method} ${route.path}`, route] as const))(
    'is refused by its place, and not repeated: %s',
    async (_name, route) => {
      const sent = request(app)[route.method](route.path.replace(/:\w+/g, ID));
      const res = await sent.send({ list: [{ any: 'whole 😀' }, { any: HALF }], [HALF]: 1 });
      expect(res.status).toBe(400);
      expect(ErrorBody.parse(res.body).error).toMatchObject({
        code: 'validation_failed',
        details: [
          { path: 'body', message: NO_HALF_CHARACTER },
          { path: 'body.list.1.any', message: NO_HALF_CHARACTER },
        ],
      });
      expect(res.text).not.toContain('secret-');
    },
  );
});

// Each reads what other software sends, so half a character is taken or left out.
const READ_BY_THEMSELVES = {
  'cmi5/content/statements.ts': 'statements of a lesson, kept as they came',
  'http/body.ts': 'the reader itself',
  'http/route.ts': 'every api.route, tried above',
  'lti/ags-endpoints.ts': 'a score of a tool, which counts whatever its comment is',
  'mcp/endpoint.ts': 'the messages of an assistant, whose tools only read',
  'mcp/registration.ts': 'an assistant: only its addresses are read',
  'scim/endpoint.ts': 'the company directory: names lose the half',
  'scorm/content/session.ts': 'what a package keeps, as it came',
};

it('knows every place that reads a JSON body', () => {
  const files = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' })
    .map((name) => name.replaceAll(path.sep, '/'))
    .filter((name) => name.endsWith('.ts') && !name.includes('__tests__'));
  const readers = files.filter((name) =>
    /\breadBody\(|express\.json\(/.test(readFileSync(path.join(SOURCE, name), 'utf8')),
  );
  expect(readers.toSorted()).toEqual(Object.keys(READ_BY_THEMSELVES).toSorted());
});
