import assert from 'node:assert/strict';
import { createHash, verify } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { startFakeGoogle } from '../../e2e/google-sign-in/fake-google.mjs';

const BACK = 'http://localhost:8080/realms/lms/broker/google/endpoint';
const client = { clientId: 'invented.apps.example.com', clientSecret: 'invented-secret' };
let google;

before(async () => {
  google = await startFakeGoogle({ ...client, redirectUris: [BACK] });
});
beforeEach(() => google.next());
after(() => google.close());

const authorize = (more = {}) =>
  fetch(
    `${google.url}/o/oauth2/v2/auth?${new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: BACK,
      response_type: 'code',
      state: 'st',
      nonce: 'no',
      ...more,
    })}`,
    { redirect: 'manual' },
  );
const answerOf = async (more) =>
  new URL((await authorize(more)).headers.get('location')).searchParams;
const exchange = (code, more = {}) =>
  fetch(`${google.url}/token`, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: client.clientId,
      client_secret: client.clientSecret,
      redirect_uri: BACK,
      grant_type: 'authorization_code',
      code,
      ...more,
    }),
  });
const signIn = async () => (await exchange((await answerOf()).get('code'))).json();
const read = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
const isSigned = (jwt) => {
  const [head, body, mac] = jwt.split('.');
  return verify(
    'RSA-SHA256',
    Buffer.from(`${head}.${body}`),
    google.publicKey,
    Buffer.from(mac, 'base64url'),
  );
};

test('a sign-in answers for the person that was set, with the nonce and state that came', async () => {
  google.next({ sub: '7', email: 'kim@example.com', email_verified: false });
  assert.equal((await answerOf()).get('state'), 'st');
  const { id_token: jwt, access_token: access } = await signIn();
  const { sub, email, email_verified, nonce, aud, iss } = read(jwt);
  assert.deepEqual(
    { sub, email, email_verified, nonce, aud, iss },
    {
      sub: '7',
      email: 'kim@example.com',
      email_verified: false,
      nonce: 'no',
      aud: client.clientId,
      iss: 'https://accounts.google.com',
    },
  );
  assert.equal(isSigned(jwt), true);
  const info = await fetch(`${google.url}/v1/userinfo`, {
    headers: { authorization: `Bearer ${access}` },
  });
  assert.equal((await info.json()).email, 'kim@example.com');
});

test('a code works once, and only with the right secret, address and proof', async () => {
  const code = (await answerOf()).get('code');
  assert.equal((await exchange(code)).status, 200);
  assert.equal((await exchange(code)).status, 400);
  const again = async (more, asked) =>
    (await exchange((await answerOf(asked)).get('code'), more)).status;
  assert.equal(await again({ client_secret: 'wrong' }), 401);
  assert.equal(await again({ redirect_uri: 'https://other.example.com/' }), 400);
  const challenge = createHash('sha256').update('right').digest('base64url');
  const asked = { code_challenge: challenge, code_challenge_method: 'S256' };
  assert.equal(await again({ code_verifier: 'wrong' }, asked), 400);
  assert.equal(await again({ code_verifier: 'right' }, asked), 200);
});

test('it never sends the browser to an address it was not given', async () => {
  const refused = await authorize({ redirect_uri: 'https://other.example.com/' });
  assert.equal(refused.status, 400);
  assert.equal(refused.headers.get('location'), null);
});

test('it can be canceled, fail, and answer with another state', async () => {
  google.next({ answer: 'cancel' });
  assert.equal((await answerOf()).get('error'), 'access_denied');
  google.next({ answer: 'temporarily_unavailable' });
  assert.equal((await answerOf()).get('error'), 'temporarily_unavailable');
  google.next({ state: 'foreign' });
  assert.equal((await answerOf()).get('state'), 'foreign');
  google.next({ tokenStatus: 503 });
  assert.equal((await exchange((await answerOf()).get('code'))).status, 503);
});

test('its token can be wrong in each way a client has to notice', async () => {
  google.next({ claims: { aud: 'someone-else', nonce: null, iss: 'https://other.example.com' } });
  const wrong = read((await signIn()).id_token);
  assert.equal(wrong.aud, 'someone-else');
  assert.equal(wrong.iss, 'https://other.example.com');
  assert.equal('nonce' in wrong, false);
  google.next({ lifetime: -600 });
  assert.ok(read((await signIn()).id_token).exp < Date.now() / 1000);
  google.next({ wrongKey: true });
  assert.equal(isSigned((await signIn()).id_token), false);
});

test('it can wait for a click, and be down', async () => {
  google.next({ ask: true, email: '"><b>@example.com' });
  const page = await (await authorize()).text();
  assert.match(page, /Choose an account/);
  assert.doesNotMatch(page, /<b>/);
  const id = /name="id" value="([^"]+)"/.exec(page)[1];
  const left = await fetch(`${google.url}/choose?id=${id}&go=cancel`, { redirect: 'manual' });
  assert.match(left.headers.get('location'), /error=access_denied/);
  google.setDown(true);
  await assert.rejects(authorize());
  google.setDown(false);
  assert.equal((await authorize()).status, 200);
});

test('it notes what came, and never a secret', async () => {
  await signIn();
  const last = google.seen.filter(({ path }) => path === '/token').at(-1);
  assert.equal(last.secretSent, 'body');
  assert.equal(JSON.stringify(google.seen).includes(client.clientSecret), false);
});
