import { jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import { CLOCK_SKEW_SECONDS, refusalOf, type AssertionRefusal } from './assertion.js';
import {
  AGS_SCOPES,
  ASSERTION_ALGORITHMS,
  CLAIMS,
  LTI_VERSION,
  RESOURCE_LINK_REQUEST,
} from './vocabulary.js';

/** A launch is used within seconds. Platforms date the token when they sign it. */
const MAX_AGE_SECONDS = 300;

/** This LMS as the tool: where the other one is told to send the person, and to whom. */
export interface SignInAsked {
  authenticationUrl: string;
  clientId: string;
  redirectUri: string;
  loginHint: string;
  messageHint?: string;
  state: string;
  nonce: string;
}

/** The request to sign somebody in (LTI Security Framework 5.1.1.2). */
export function signInRequestUrl(asked: SignInAsked): string {
  const url = new URL(asked.authenticationUrl);
  const params: Record<string, string> = {
    scope: 'openid',
    response_type: 'id_token',
    response_mode: 'form_post',
    prompt: 'none',
    client_id: asked.clientId,
    redirect_uri: asked.redirectUri,
    login_hint: asked.loginHint,
    state: asked.state,
    nonce: asked.nonce,
    ...(asked.messageHint && { lti_message_hint: asked.messageHint }),
  };
  for (const [name, value] of Object.entries(params)) {
    url.searchParams.set(name, value);
  }
  return url.href;
}

/** What the admin saved of the other LMS. A launch that differs in any of it is refused. */
export interface ExpectedVisit {
  issuer: string;
  clientId: string;
  deploymentId: string;
  targetLinkUri: string;
  keys: JWTVerifyGetKey;
  now: Date;
}

export interface Visit {
  /** For the caller, who knows the one it made, to compare. */
  nonce: string;
  /** Who the person is over there. Means something only together with the issuer. */
  subject: string;
  /** Never an email: nothing here may go by one. */
  name?: string;
  /** Where a score goes, when the other LMS takes one. */
  lineItem?: string;
}

export type VisitRefusal =
  | AssertionRefusal
  | 'other_party'
  | 'other_deployment'
  | 'other_message'
  | 'other_address'
  | 'no_person';
export type VisitResult = { ok: true; visit: Visit } | { ok: false; reason: VisitRefusal };

const Text = z
  .string()
  .min(1)
  .max(255)
  .refine((text) => !text.includes('\0') && text.trim() !== '');
const Grades = z.object({ scope: z.array(z.string()), lineitem: z.url().max(2048) });

/** With several audiences the token has to say that it was made for us (OpenID Connect 3.1.3.7). */
function isForUs({ aud, azp }: JWTPayload, clientId: string): boolean {
  const isAlone = !Array.isArray(aud) || aud.length === 1;
  return azp === undefined ? isAlone : azp === clientId;
}

function mismatch(payload: JWTPayload, expected: ExpectedVisit): VisitRefusal | undefined {
  if (!isForUs(payload, expected.clientId)) {
    return 'other_party';
  }
  if (payload[CLAIMS.deploymentId] !== expected.deploymentId) {
    return 'other_deployment';
  }
  const isLaunch =
    payload[CLAIMS.messageType] === RESOURCE_LINK_REQUEST &&
    payload[CLAIMS.version] === LTI_VERSION;
  if (!isLaunch) {
    return 'other_message';
  }
  return payload[CLAIMS.targetLinkUri] === expected.targetLinkUri ? undefined : 'other_address';
}

function lineItemIn(payload: JWTPayload): string | undefined {
  const grades = Grades.safeParse(payload[CLAIMS.ags]);
  return grades.success && grades.data.scope.includes(AGS_SCOPES.score)
    ? grades.data.lineitem
    : undefined;
}

function visitIn(payload: JWTPayload): VisitResult {
  const subject = Text.safeParse(payload.sub);
  const nonce = Text.safeParse(payload.nonce);
  if (!subject.success || !nonce.success) {
    return { ok: false, reason: 'no_person' };
  }
  const name = Text.safeParse(payload.name);
  const lineItem = lineItemIn(payload);
  const visit = {
    nonce: nonce.data,
    subject: subject.data,
    ...(name.success && { name: name.data }),
    ...(lineItem && { lineItem }),
  };
  return { ok: true, visit };
}

/** Checks the id_token another LMS sends with a person (LTI 1.3 Core, Security Framework 5.1.3). */
export async function verifyVisit(jwt: string, expected: ExpectedVisit): Promise<VisitResult> {
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(jwt, expected.keys, {
      algorithms: [...ASSERTION_ALGORITHMS],
      issuer: expected.issuer,
      audience: expected.clientId,
      requiredClaims: ['exp', 'iat', 'nonce'],
      clockTolerance: CLOCK_SKEW_SECONDS,
      currentDate: expected.now,
      maxTokenAge: MAX_AGE_SECONDS,
    }));
  } catch (err) {
    return { ok: false, reason: refusalOf(err) };
  }
  const reason = mismatch(payload, expected);
  return reason ? { ok: false, reason } : visitIn(payload);
}
