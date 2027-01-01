// A made-up add-on, to read and to copy from: one button that finishes a lesson. It runs at its
// maker, never in the LMS. It uses only what comes with Node.js, and forgets all when it stops.
import {
  createHmac,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  sign,
  timingSafeEqual,
  verify,
} from 'node:crypto';
import { createServer } from 'node:http';

const CLAIM = 'https://purl.imsglobal.org/spec/lti/claim/';
const AGS = 'https://purl.imsglobal.org/spec/lti-ags/';
const MINUTES = 60_000;
const MOST_BYTES = 65_536;
const KID = 'sample-1';

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString());
const escaped = (text) => text.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);

/** Values that can be taken once, and only for some minutes. */
function onceOnly(minutes) {
  const kept = new Map();
  return {
    keep(value) {
      const now = Date.now();
      [...kept].filter(([, { until }]) => until < now).forEach(([key]) => kept.delete(key));
      const key = randomUUID();
      kept.set(key, { value, until: now + minutes * MINUTES });
      return key;
    },
    take(key) {
      const found = kept.get(key);
      kept.delete(key);
      return found && found.until >= Date.now() ? found.value : undefined;
    },
  };
}

const json = (body, status = 200) => ({
  status,
  type: 'application/json',
  body: JSON.stringify(body),
});
const page = (body, status = 200) => ({
  status,
  type: 'text/html; charset=utf-8',
  body: `<!doctype html><html lang="en"><title>Example quiz</title><main>${body}</main></html>`,
});
const refused = (why) => page(`<p>${escaped(why)}</p>`, 400);

/**
 * `lms`: what **Our addresses** shows after an admin has added the file, `{ issuer, clientId,
 * deploymentId, authenticationUrl, tokenUrl, jwksUrl }`. `secret`: of the webhook, when it has one.
 */
export function createAddon({ origin, lms, secret, fetch = globalThis.fetch }) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const signIns = onceOnly(10);
  const lessons = onceOnly(120);

  /** 1. The browser comes from the LMS. We send it back to ask who it is. */
  function login(query) {
    if (query.get('iss') !== lms.issuer || query.get('client_id') !== lms.clientId) {
      return refused('This add-on does not know your LMS.');
    }
    const nonce = randomUUID();
    const state = signIns.keep(nonce);
    const to = new URL(lms.authenticationUrl);
    const asked = {
      ...{ scope: 'openid', response_type: 'id_token', response_mode: 'form_post', prompt: 'none' },
      ...{ client_id: lms.clientId, redirect_uri: `${origin}/launch`, nonce, state },
      login_hint: query.get('login_hint') ?? '',
      lti_message_hint: query.get('lti_message_hint') ?? '',
    };
    Object.entries(asked).forEach(([name, value]) => to.searchParams.set(name, value));
    // The same browser has to come back. It does so from another site, so the cookie must allow that.
    const cookie = `state=${state}; Path=/launch; Max-Age=600; Secure; HttpOnly; SameSite=None`;
    return { status: 303, headers: { location: to.href, 'set-cookie': cookie } };
  }

  /** The signature and each claim: without one of these checks anybody could be anybody. */
  async function checked(idToken, nonce) {
    const [head, body, signature] = idToken.split('.');
    const { kid, alg } = decode(head);
    const { keys } = await (await fetch(lms.jwksUrl)).json();
    const jwk = keys.find((key) => key.kid === kid);
    const key = jwk && alg === 'RS256' && createPublicKey({ key: jwk, format: 'jwk' });
    const signed = Buffer.from(`${head}.${body}`);
    if (!key || !verify('sha256', signed, key, Buffer.from(signature, 'base64url'))) {
      return undefined;
    }
    const claims = decode(body);
    const isOurs =
      claims.iss === lms.issuer &&
      claims.aud === lms.clientId &&
      claims[`${CLAIM}deployment_id`] === lms.deploymentId;
    return isOurs && claims.nonce === nonce && claims.exp * 1000 > Date.now() ? claims : undefined;
  }

  /** 2. The browser brings a signed note of who it is, and the lesson opens. */
  async function launch(form, cookies) {
    const state = form.get('state') ?? '';
    const nonce = cookies.includes(`state=${state}`) ? signIns.take(state) : undefined;
    const claims = nonce && (await checked(form.get('id_token') ?? '', nonce));
    if (!claims) {
      return refused('This did not work. Open the lesson again from your LMS.');
    }
    const lineItem = claims[`${AGS}claim/endpoint`]?.lineitem;
    const key = lessons.keep({ lineItem, learner: claims.sub });
    // The name is there only when an admin allowed it.
    const hello = claims.name ? `Hello ${escaped(claims.name)}. ` : '';
    return page(
      `<p>${hello}Is water wet?</p><form method="post" action="/done">` +
        `<input type="hidden" name="lesson" value="${key}"><button>Yes</button></form>`,
    );
  }

  async function accessToken() {
    const now = Math.floor(Date.now() / 1000);
    const who = { iss: lms.clientId, sub: lms.clientId, aud: lms.tokenUrl, jti: randomUUID() };
    const unsigned = `${encode({ alg: 'RS256', kid: KID })}.${encode({ ...who, iat: now, exp: now + 60 })}`;
    const signature = sign('sha256', Buffer.from(unsigned), privateKey).toString('base64url');
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
      client_assertion: `${unsigned}.${signature}`,
      scope: `${AGS}scope/score`,
    });
    const answer = await fetch(lms.tokenUrl, { method: 'POST', body });
    return (await answer.json()).access_token;
  }

  /** 3. The score goes from our server to the LMS, which then marks the lesson as done. */
  async function done(form) {
    const lesson = lessons.take(form.get('lesson') ?? '');
    if (!lesson?.lineItem) {
      return refused('Open the lesson again from your LMS.');
    }
    const sent = await fetch(`${lesson.lineItem}/scores`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await accessToken()}`,
        'content-type': 'application/vnd.ims.lis.v1.score+json',
      },
      body: JSON.stringify({
        ...{ userId: lesson.learner, timestamp: new Date().toISOString() },
        ...{ scoreGiven: 1, scoreMaximum: 1 },
        ...{ activityProgress: 'Completed', gradingProgress: 'FullyGraded' },
      }),
    });
    return sent.ok ? page('<p>Done. You can close this tab.</p>') : refused('The LMS said no.');
  }

  /** What the LMS tells us about everyone, when an admin allowed that. Never a name or an email. */
  function hook(body, headers) {
    const { 'webhook-id': id, 'webhook-timestamp': time, 'webhook-signature': given } = headers;
    const isLate = !(Math.abs(Date.now() - Number(time) * 1000) < 5 * MINUTES);
    const key = Buffer.from((secret ?? '').replace('whsec_', ''), 'base64');
    const due = createHmac('sha256', key).update(`${id}.${time}.${body}`).digest();
    const got = Buffer.from((given ?? '').replace('v1,', ''), 'base64');
    if (!secret || isLate || got.length !== due.length || !timingSafeEqual(got, due)) {
      return json({}, 401);
    }
    // A message can come twice. A real add-on keeps the ids of those it has seen.
    const { type, data } = JSON.parse(body);
    console.info(`The LMS says: ${type} (${data.personId ?? 'a test'})`);
    return json({}, 202);
  }

  const keys = () =>
    json({
      keys: [{ ...publicKey.export({ format: 'jwk' }), kid: KID, alg: 'RS256', use: 'sig' }],
    });

  return async ({ method, url, headers, body }) => {
    const { pathname, searchParams } = new URL(url, origin);
    const form = () => new URLSearchParams(body);
    const routes = {
      'GET /keys': keys,
      'GET /login': () => login(searchParams),
      'POST /launch': () => launch(form(), (headers.cookie ?? '').split('; ')),
      'POST /done': () => done(form()),
      'POST /hook': () => hook(body, headers),
    };
    const run = routes[`${method} ${pathname}`];
    return run ? run() : page('<p>There is nothing here.</p>', 404);
  };
}

async function textOf(request) {
  const parts = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > MOST_BYTES) {
      throw new Error('too large');
    }
    parts.push(part);
  }
  return Buffer.concat(parts).toString();
}

function serve(addon, port) {
  const server = createServer(async (request, response) => {
    try {
      const { method, url, headers } = request;
      const answer = await addon({ method, url, headers, body: await textOf(request) });
      const type = answer.type && { 'content-type': answer.type };
      response.writeHead(answer.status, { ...type, ...answer.headers }).end(answer.body);
    } catch (error) {
      console.error(error.message);
      response.writeHead(500).end();
    }
  });
  server.listen(port, () => console.info(`The add-on listens on port ${port}.`));
}

if (import.meta.main) {
  const { env } = process;
  const lms = {
    issuer: env.LMS_ISSUER,
    clientId: env.LMS_CLIENT_ID,
    deploymentId: env.LMS_DEPLOYMENT_ID,
    authenticationUrl: `${env.LMS_ISSUER}/lti/auth`,
    tokenUrl: `${env.LMS_ISSUER}/lti/token`,
    jwksUrl: `${env.LMS_ISSUER}/lti/jwks`,
  };
  serve(createAddon({ origin: env.ADDON_URL, lms, secret: env.WEBHOOK_SECRET }), env.PORT ?? 8080);
}
