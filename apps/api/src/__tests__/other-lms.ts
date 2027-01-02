import { type Express } from 'express';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import request from 'supertest';
import { type LtiSharedCourse } from '@open-lms/contracts';
import { lti } from '@open-lms/standards';
import { type Fetch } from '../lti/tool-fetch.js';
import { type Actor } from './world.js';

export const CAMPUS = 'https://campus.example.org';
export const SETTINGS = {
  issuer: CAMPUS,
  clientId: 'our-client',
  deploymentId: 'deployment-1',
  authenticationUrl: `${CAMPUS}/auth`,
  tokenUrl: `${CAMPUS}/token`,
  jwksUrl: `${CAMPUS}/jwks`,
};
const LINE = `${CAMPUS}/lines/7`;

export interface Received {
  url: string;
  authorization: string | null;
  body: string;
}

/** Another LMS, as the platform of LTI 1.3: it signs who comes, and takes their scores. */
export async function otherLms(server: () => Express) {
  const pair = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'campus-1', alg: 'RS256' };
  const received: Received[] = [];
  /** What `/scores` answers. */
  const answers = { scores: 204 };

  const fetch: Fetch = (input, init) => {
    const url = String(input);
    if (url === SETTINGS.jwksUrl) {
      return Promise.resolve(Response.json({ keys: [jwk] }));
    }
    const { headers, body } = init ?? {};
    const authorization = new Headers(headers).get('authorization');
    received.push({ url, authorization, body: typeof body === 'string' ? body : '' });
    return Promise.resolve(
      url === SETTINGS.tokenUrl
        ? Response.json({ access_token: 'campus-token' })
        : new Response(null, { status: answers.scores }),
    );
  };

  const post = (shared: string, step: 'start' | 'finish', body: object) =>
    request(server()).post(`/from-other-lms/${shared}/${step}`).send(body);

  async function start(shared: string, more: object = {}) {
    const res = await post(shared, 'start', { issuer: CAMPUS, loginHint: 'hint-7', ...more });
    const { location, browserKey } = res.body as { location?: string; browserKey?: string };
    const asked = new URL(location ?? CAMPUS).searchParams;
    return {
      status: res.status,
      location,
      browserKey,
      state: asked.get('state') ?? '',
      nonce: asked.get('nonce') ?? '',
      launchUrl: asked.get('redirect_uri') ?? '',
    };
  }
  type Started = Awaited<ReturnType<typeof start>>;

  const sign = ({ nonce, launchUrl }: Started, claims: JWTPayload = {}) => {
    const iat = Math.floor(Date.now() / 1000);
    return new SignJWT({
      iss: CAMPUS,
      aud: SETTINGS.clientId,
      sub: 'person-7',
      iat,
      exp: iat + 60,
      nonce,
      name: 'Asha Rao',
      [lti.CLAIMS.messageType]: lti.RESOURCE_LINK_REQUEST,
      [lti.CLAIMS.version]: lti.LTI_VERSION,
      [lti.CLAIMS.deploymentId]: SETTINGS.deploymentId,
      [lti.CLAIMS.targetLinkUri]: launchUrl,
      [lti.CLAIMS.ags]: { scope: [lti.AGS_SCOPES.score], lineitem: LINE },
      ...claims,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'campus-1' })
      .sign(pair.privateKey);
  };

  const finish = (shared: string, { state, browserKey }: Started, idToken: string) =>
    post(shared, 'finish', { state, browserKey, idToken });

  /** The whole way in, and how to ask as the person who came. */
  async function visit(shared: string, claims?: JWTPayload) {
    const started = await start(shared);
    const res = await finish(shared, started, await sign(started, claims));
    const { token = '' } = res.body as { token?: string };
    const call = (method: 'get' | 'post' | 'put' | 'delete', path: string) =>
      request(server())[method](path).set('authorization', `Bearer ${token}`);
    return { status: res.status, token, call };
  }
  return { fetch, received, answers, start, sign, finish, visit };
}

/** Shares a course as an admin does: first the course, then what the other LMS says of itself. */
export async function shareCourse(
  admin: Actor,
  courseId: string,
  sendScores = false,
): Promise<LtiSharedCourse> {
  const path = '/admin/lti/shared-courses';
  const added = await admin.call('post', path, { name: 'Campus', courseId });
  const { id } = added.body as LtiSharedCourse;
  const change = { otherLms: SETTINGS, sendScores };
  return (await admin.call('patch', `${path}/${id}`, change)).body as LtiSharedCourse;
}
