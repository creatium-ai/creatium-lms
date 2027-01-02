import { strict as assert } from 'node:assert';
import { createHmac, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createAddon } from '../sample-add-on/server.mjs';

const CLAIM = 'https://purl.imsglobal.org/spec/lti/claim/';
const LMS = 'https://lms.example.test';
const ORIGIN = 'https://quiz.example.com';
const SECRET = `whsec_${Buffer.from('made up for this test').toString('base64')}`;
const lms = {
  ...{ issuer: LMS, clientId: 'client', deploymentId: 'deployment' },
  authenticationUrl: `${LMS}/lti/auth`,
  ...{ tokenUrl: `${LMS}/lti/token`, jwksUrl: `${LMS}/lti/jwks` },
};
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const decode = (part) => JSON.parse(Buffer.from(part, 'base64url'));

function tokenOf(claims, key = keys.privateKey) {
  const unsigned = `${encode({ alg: 'RS256', kid: 'lms' })}.${encode(claims)}`;
  return `${unsigned}.${sign('sha256', Buffer.from(unsigned), key).toString('base64url')}`;
}

/** The add-on, and what it sends to an LMS that is not real. */
function start() {
  const sent = [];
  const jwk = { ...keys.publicKey.export({ format: 'jwk' }), kid: 'lms' };
  const fetch = async (url, options) => {
    sent.push({ url, ...options });
    return Response.json(url.endsWith('/jwks') ? { keys: [jwk] } : { access_token: 'made-up' });
  };
  const addon = createAddon({ origin: ORIGIN, lms, secret: SECRET, fetch });
  const ask = (method, url, body = '', headers = {}) => addon({ method, url, headers, body });
  return { ask, sent };
}

/** As far as the way back from the LMS. */
async function signIn({ ask }) {
  const query = new URLSearchParams({ iss: LMS, client_id: 'client', login_hint: 'hint' });
  const { status, headers } = await ask('GET', `/login?${query}`);
  assert.equal(status, 303);
  const to = new URL(headers.location).searchParams;
  return { state: to.get('state'), nonce: to.get('nonce'), cookie: headers['set-cookie'] };
}

const claimsFor = (nonce, changes) => ({
  ...{ iss: LMS, aud: 'client', sub: 'learner', nonce, exp: Date.now() / 1000 + 60 },
  name: '<b>Ada</b>',
  [`${CLAIM}deployment_id`]: 'deployment',
  'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': { lineitem: `${LMS}/items/1` },
  ...changes,
});
const launch = ({ ask }, { state, cookie }, token) =>
  ask('POST', '/launch', new URLSearchParams({ state, id_token: token }).toString(), {
    cookie: cookie.split(';')[0],
  });

test('the sample opens a lesson and sends one score for it', async () => {
  const addon = start();
  const login = await signIn(addon);
  const { status, body } = await launch(addon, login, tokenOf(claimsFor(login.nonce)));
  assert.equal(status, 200);
  assert.ok(!body.includes('<b>'), 'a name is never part of the page');
  const lesson = `lesson=${body.match(/name="lesson" value="([^"]+)"/)[1]}`;
  assert.equal((await addon.ask('POST', '/done', lesson)).status, 200);
  const [, token, score] = addon.sent;
  const assertion = token.body.get('client_assertion').split('.');
  const [key] = JSON.parse((await addon.ask('GET', '/keys')).body).keys;
  assert.equal(key.d, undefined);
  const signed = Buffer.from(assertion.slice(0, 2).join('.'));
  const publicKey = createPublicKey({ key, format: 'jwk' });
  assert.ok(verify('sha256', signed, publicKey, Buffer.from(assertion[2], 'base64url')));
  assert.equal(decode(assertion[1]).aud, lms.tokenUrl);
  assert.equal(score.url, `${LMS}/items/1/scores`);
  assert.equal(JSON.parse(score.body).userId, 'learner');
  assert.equal((await addon.ask('POST', '/done', lesson)).status, 400, 'only once');
});

test('the sample refuses a launch that is not from its LMS', async () => {
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  for (const [changes, key] of [
    [{}, other],
    [{ aud: 'somebody else' }],
    [{ iss: 'https://elsewhere.example.test' }],
    [{ nonce: 'another' }],
    [{ exp: 1 }],
    [{ [`${CLAIM}deployment_id`]: 'another' }],
  ]) {
    const addon = start();
    const login = await signIn(addon);
    const token = tokenOf(claimsFor(login.nonce, changes), key);
    assert.equal((await launch(addon, login, token)).status, 400, JSON.stringify(changes));
  }
  const addon = start();
  const login = await signIn(addon);
  const token = tokenOf(claimsFor(login.nonce));
  assert.equal((await launch(addon, { ...login, cookie: 'state=other' }, token)).status, 400);
});

test('the sample takes only messages that are signed with its secret and are not old', async () => {
  const { ask } = start();
  const body = JSON.stringify({ type: 'test', data: {} });
  const headersAt = (time, key = SECRET) => {
    const due = createHmac('sha256', Buffer.from(key.slice(6), 'base64'));
    const signature = due.update(`1.${time}.${body}`).digest('base64');
    const named = { 'webhook-id': '1', 'webhook-timestamp': `${time}` };
    return { ...named, 'webhook-signature': `v1,${signature}` };
  };
  const now = Math.floor(Date.now() / 1000);
  assert.equal((await ask('POST', '/hook', body, headersAt(now))).status, 202);
  assert.equal((await ask('POST', '/hook', body, headersAt(now - 3600))).status, 401);
  assert.equal((await ask('POST', '/hook', body, headersAt(now, 'whsec_AAAA'))).status, 401);
  assert.equal((await ask('POST', '/hook', body)).status, 401);
});

test('the guide names the files of the sample, which have one domain and hold no secret', () => {
  const at = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const guide = at('../add-ons.md');
  for (const name of ['quiz.json', 'quiz-next.json', 'server.mjs']) {
    assert.ok(guide.includes(`](sample-add-on/${name})`), name);
  }
  for (const name of ['quiz.json', 'quiz-next.json']) {
    const text = at(`../sample-add-on/${name}`);
    const part = JSON.parse(text)['https://purl.imsglobal.org/spec/lti-tool-configuration'];
    assert.equal(part.domain, 'quiz.example.com');
    assert.doesNotMatch(text, /whsec_|client_secret|PRIVATE KEY/);
  }
});
