// Local Playwright fixture. Only brand routes use the migrated test database.
import { createServer, request, type ServerResponse } from 'node:http';
import { findBrand } from '@open-lms/db';
import { openTestDb, seedOrganisation } from '@open-lms/db/testing';
import { seedPrincipal } from '../src/__tests__/people.js';
import { testApp, signedInAs } from '../src/__tests__/test-app.js';
import { registerBrandRoutes } from '../src/routes/brand.js';

const stack = await openTestDb();
const control = await seedOrganisation(stack.db);
async function newCase() {
  const org = await seedOrganisation(stack.db);
  const app = async (...roles: 'admin'[]) => {
    const user = await seedPrincipal(stack, org, ...roles);
    return testApp((api) => registerBrandRoutes(api, () => stack.db), signedInAs(user)).app;
  };
  return { org, admin: await app('admin'), learner: await app() };
}
let current = await newCase();
createServer(async (req, res) => {
  if (req.url === '/health') {
    return res.end('ready');
  }
  if (req.method === 'POST' && req.url === '/new-case') {
    current = await newCase();
    return res.end('ready');
  }
  if (req.url === '/saved') {
    return readBack(res);
  }
  if (/^\/(me|admin)\/brand\b/.test(req.url ?? '')) {
    const role = req.headers.authorization?.split('~')[0];
    if (role === 'Bearer it-admin') {
      return current.admin(req, res);
    }
    if (role === 'Bearer modules-learner') {
      return current.learner(req, res);
    }
    res.writeHead(401);
    return res.end();
  }
  const upstream = request(
    { hostname: '127.0.0.1', port: 32480, method: req.method, path: req.url, headers: req.headers },
    (response) => {
      res.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(res);
    },
  );
  upstream.on('error', () => {
    res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
}).listen(32481, '127.0.0.1');

async function readBack(res: ServerResponse) {
  const { look, theme } = await findBrand(stack.db, current.org);
  const other = await findBrand(stack.db, control);
  res.setHeader('content-type', 'application/json');
  return res.end(
    JSON.stringify({
      color: look?.mainColor ?? null,
      theme,
      isolated: !other.look && !other.theme,
    }),
  );
}
