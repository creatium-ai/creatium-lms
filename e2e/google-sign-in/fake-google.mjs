// An invented Google for tests. Plain Node, no packages, so that it runs as a container beside a
// real Keycloak and inside a test process alike. It never talks to the real Google.
//
// The four hosts Google uses all lead here. What the next person looks like, and what goes wrong,
// is set over `control`, a second port that only the test uses:
//   PUT  /next   { sub, email, ... } see DEFAULTS. Kept until the next PUT.
//   PUT  /down   { down: true | false }
//   GET  /seen   every request so far, without secret values
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
} from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer as createHttp } from 'node:http';
import { createServer as createHttps } from 'node:https';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

export const GOOGLE_ISSUER = 'https://accounts.google.com';
export const GOOGLE_HOSTS = [
  'accounts.google.com',
  'oauth2.googleapis.com',
  'openidconnect.googleapis.com',
  'www.googleapis.com',
];

/** One sign-in at Google, and what is wrong with it. */
const DEFAULTS = {
  sub: '100000000000000000001',
  email: 'ada@example.com',
  email_verified: true,
  name: 'Ada Example',
  given_name: 'Ada',
  family_name: 'Example',
  /** The Google Workspace that looks after the address. Left out for any other account. */
  hd: undefined,
  /** `ok`, `cancel` (access_denied), or any other word, which comes back as the error. */
  answer: 'ok',
  /** Shows a page with a button first, as Google does, for tests with two tabs or "back". */
  ask: false,
  /** Shows the answer as a link, so that a test can take it somewhere else or wait with it. */
  hold: false,
  /** Claims of the ID token to replace. `null` leaves one out. */
  claims: {},
  /** The same for the userinfo answer, when it should not agree with the ID token. */
  userinfo: {},
  /** Signs with a key that is not in the published set. */
  wrongKey: false,
  /** Seconds the ID token lives. Negative: it has expired already. */
  lifetime: 3600,
  /** Answers the token request with this status. */
  tokenStatus: 200,
  /** Sends the browser back with this state instead of the one that came. */
  state: undefined,
};

const text = (value) => Buffer.from(value).toString('base64url');
const token = () => randomBytes(24).toString('base64url');
const escaped = (value) =>
  String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
const without = (claims) =>
  Object.fromEntries(Object.entries(claims).filter(([, value]) => value !== null));

function keyPair(kid) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' };
  return { privateKey: createPrivateKey(privateKey.export({ type: 'pkcs8', format: 'pem' })), jwk };
}

function jwt(payload, { privateKey, jwk }) {
  const head = text(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: jwk.kid }));
  const body = `${head}.${text(JSON.stringify(payload))}`;
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')}`;
}

async function bodyOf(request) {
  const parts = [];
  for await (const part of request) {
    parts.push(part);
  }
  return Buffer.concat(parts).toString('utf8');
}

const json = (response, status, body) =>
  response
    .writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    .end(JSON.stringify(body));

/** Client ID and secret, from the header or the body. Both ways are allowed at Google. */
function clientOf(request, form) {
  const basic = /^Basic (.+)$/.exec(request.headers.authorization ?? '')?.[1];
  if (!basic) {
    return { id: form.get('client_id'), secret: form.get('client_secret'), by: 'body' };
  }
  const [id = '', secret = ''] = Buffer.from(basic, 'base64').toString().split(':');
  return { id: decodeURIComponent(id), secret: decodeURIComponent(secret), by: 'header' };
}

const pkceFits = (challenge, verifier) =>
  !challenge ||
  createHash('sha256')
    .update(verifier ?? '')
    .digest('base64url') === challenge;

/**
 * @param clientId, clientSecret what the LMS was given
 * @param redirectUris the only addresses it sends a browser back to, as at Google
 * @param issuer who its tokens say they are from. `self`: this server's own address.
 * @param tls key and certificate for GOOGLE_HOSTS. Without them it speaks plain HTTP.
 */
export async function startFakeGoogle({
  clientId,
  clientSecret,
  redirectUris,
  tls,
  issuer = GOOGLE_ISSUER,
  port = 0,
  controlPort = 0,
  host = '127.0.0.1',
}) {
  const [good, other] = [keyPair('google-1'), keyPair('google-2')];
  const codes = new Map();
  const access = new Map();
  const waiting = new Map();
  const seen = [];
  let next = { ...DEFAULTS };
  let down = false;

  function goBack(response, asked, who) {
    const back = new URL(asked.redirect_uri);
    back.searchParams.set('state', who.state ?? asked.state ?? '');
    if (who.answer === 'ok') {
      const code = `4/${token()}`;
      codes.set(code, { asked, who });
      back.searchParams.set('code', code);
      back.searchParams.set('scope', 'openid email profile');
    } else {
      back.searchParams.set('error', who.answer === 'cancel' ? 'access_denied' : who.answer);
    }
    if (who.hold) {
      response
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(`<!doctype html><title>Invented Google</title><a href="${escaped(back.href)}">Go</a>`);
      return;
    }
    response.writeHead(302, { location: back.href, 'cache-control': 'no-store' }).end();
  }

  function authorize(response, url) {
    const asked = Object.fromEntries(url.searchParams);
    // Google shows these on a page of its own and never sends the browser on.
    if (asked.client_id !== clientId || !redirectUris.includes(asked.redirect_uri)) {
      response.writeHead(400, { 'content-type': 'text/html' }).end('<h1>Error 400</h1>');
      return;
    }
    const who = next;
    if (!who.ask) {
      goBack(response, asked, who);
      return;
    }
    const id = token();
    waiting.set(id, { asked, who });
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(
      `<!doctype html><html lang="en"><title>Invented Google</title><h1>Choose an account</h1>
<form action="/choose"><input type="hidden" name="id" value="${escaped(id)}">
<button name="go" value="ok">Continue as ${escaped(who.email)}</button>
<button name="go" value="cancel">Cancel</button></form></html>`,
    );
  }

  function choose(response, url) {
    const found = waiting.get(url.searchParams.get('id'));
    if (!found) {
      response.writeHead(400).end();
      return;
    }
    const cancel = url.searchParams.get('go') === 'cancel';
    goBack(response, found.asked, cancel ? { ...found.who, answer: 'cancel' } : found.who);
  }

  function idToken({ asked, who }) {
    const now = Math.floor(Date.now() / 1000);
    const { sub, email, email_verified, name, given_name, family_name, hd, lifetime } = who;
    const person = { sub, email, email_verified, name, given_name, family_name, hd };
    const payload = {
      iss: issuer === 'self' ? `http://127.0.0.1:${server.address().port}` : issuer,
      azp: clientId,
      aud: clientId,
      ...person,
      ...(asked.nonce ? { nonce: asked.nonce } : {}),
      iat: Math.min(now, now + lifetime - 60),
      exp: now + lifetime,
      ...who.claims,
    };
    return jwt(without(payload), who.wrongKey ? other : good);
  }

  function exchange(request, response, form) {
    const client = clientOf(request, form);
    const code = form.get('code') ?? '';
    const found = codes.get(code);
    // A code works once, also when what follows is wrong.
    codes.delete(code);
    if (client.id !== clientId || client.secret !== clientSecret) {
      return json(response, 401, { error: 'invalid_client' });
    }
    const fits =
      form.get('grant_type') === 'authorization_code' &&
      found?.asked.redirect_uri === form.get('redirect_uri') &&
      pkceFits(found?.asked.code_challenge, form.get('code_verifier'));
    if (!fits) {
      return json(response, 400, { error: 'invalid_grant' });
    }
    if (found.who.tokenStatus !== 200) {
      return json(response, found.who.tokenStatus, { error: 'server_error' });
    }
    const accessToken = `ya29.${token()}`;
    access.set(accessToken, found.who);
    return json(response, 200, {
      access_token: accessToken,
      expires_in: 3599,
      scope: 'openid email profile',
      token_type: 'Bearer',
      id_token: idToken(found),
    });
  }

  function userinfo(request, response) {
    const who = access.get((request.headers.authorization ?? '').replace(/^Bearer /, ''));
    if (!who) {
      return json(response, 401, { error: 'invalid_request' });
    }
    const { sub, email, email_verified, name, given_name, family_name, hd } = who;
    const person = { sub, email, email_verified, name, given_name, family_name, hd };
    return json(response, 200, without({ ...person, ...who.userinfo }));
  }

  async function google(request, response) {
    const url = new URL(request.url, `https://${request.headers.host ?? 'accounts.google.com'}`);
    const form = new URLSearchParams(request.method === 'POST' ? await bodyOf(request) : '');
    const client = clientOf(request, form);
    seen.push({
      host: url.hostname,
      method: request.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      fields: [...form.keys()],
      secretSent: Boolean(client.secret) && client.by,
      // Must stay false everywhere: an address ends up in histories and logs.
      secretInAddress: request.url.includes(encodeURIComponent(clientSecret)),
    });
    if (down) {
      request.socket.destroy();
      return undefined;
    }
    const base = tls ? '' : `http://${request.headers.host}`;
    const at = (name, path) => (tls ? `https://${name}${path}` : base + path);
    switch (url.pathname) {
      case '/.well-known/openid-configuration':
        return json(response, 200, {
          issuer: GOOGLE_ISSUER,
          authorization_endpoint: at('accounts.google.com', '/o/oauth2/v2/auth'),
          token_endpoint: at('oauth2.googleapis.com', '/token'),
          userinfo_endpoint: at('openidconnect.googleapis.com', '/v1/userinfo'),
          jwks_uri: at('www.googleapis.com', '/oauth2/v3/certs'),
          response_types_supported: ['code'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['RS256'],
          scopes_supported: ['openid', 'email', 'profile'],
          code_challenge_methods_supported: ['plain', 'S256'],
        });
      case '/certs':
      case '/oauth2/v3/certs':
        return json(response, 200, { keys: [good.jwk] });
      case '/authorize':
      case '/o/oauth2/v2/auth':
      case '/o/oauth2/auth':
        return authorize(response, url);
      case '/choose':
        return choose(response, url);
      case '/token':
      case '/oauth2/v4/token':
        return exchange(request, response, form);
      case '/v1/userinfo':
      case '/oauth2/v3/userinfo':
        return userinfo(request, response);
      default:
        return json(response, 404, { error: 'not_found' });
    }
  }

  async function control(request, response) {
    const given = request.method === 'PUT' ? JSON.parse(await bodyOf(request)) : undefined;
    if (given && request.url === '/next') {
      next = { ...DEFAULTS, ...given };
    } else if (given && request.url === '/down') {
      down = given.down === true;
    } else if (request.url !== '/seen') {
      return json(response, 404, {});
    }
    return json(response, 200, { next, down, seen });
  }

  const answer = (handler) => (request, response) => {
    handler(request, response).catch((error) => json(response, 500, { error: error.message }));
  };
  const server = tls ? createHttps(tls, answer(google)) : createHttp(answer(google));
  const controls = createHttp(answer(control));
  await new Promise((resolve) => server.listen(port, host, resolve));
  await new Promise((resolve) => controls.listen(controlPort, host, resolve));
  const scheme = tls ? 'https' : 'http';

  return {
    url: `${scheme}://127.0.0.1:${server.address().port}`,
    controlUrl: `http://127.0.0.1:${controls.address().port}`,
    seen,
    next: (who = {}) => {
      next = { ...DEFAULTS, ...who };
    },
    setDown: (value) => {
      down = value;
    },
    publicKey: createPublicKey({ key: good.jwk, format: 'jwk' }),
    close: () =>
      Promise.all(
        [server, controls].map((one) => {
          one.closeAllConnections();
          return new Promise((resolve) => one.close(resolve));
        }),
      ),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { TLS_KEY, TLS_CERT, FAKE_CLIENT_ID, FAKE_CLIENT_SECRET, FAKE_REDIRECTS } = process.env;
  await startFakeGoogle({
    clientId: FAKE_CLIENT_ID,
    clientSecret: FAKE_CLIENT_SECRET,
    redirectUris: FAKE_REDIRECTS.split(','),
    tls: { key: readFileSync(TLS_KEY), cert: readFileSync(TLS_CERT) },
    port: 443,
    controlPort: 9443,
    host: '0.0.0.0',
  });
}
