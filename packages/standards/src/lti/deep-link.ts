import { jwtVerify, type JWTVerifyGetKey, type JWTPayload } from 'jose';
import { z } from 'zod';
import { CLOCK_SKEW_SECONDS, MAX_ASSERTION_LIFETIME_SECONDS } from './assertion.js';
import { personClaims, type ResourceLinkLaunch } from './id-token.js';
import { CLAIMS, LTI_VERSION, ASSERTION_ALGORITHMS } from './vocabulary.js';

export const DL = 'https://purl.imsglobal.org/spec/lti-dl/claim/';
export const INSTRUCTOR_ROLE = 'http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor';
type Request = Omit<
  ResourceLinkLaunch,
  'context' | 'resourceLink' | 'documentTarget' | 'grades'
> & { data: string; returnUrl: string };

export function deepLinkClaims(request: Request, now: Date): JWTPayload {
  const iat = Math.floor(now.getTime() / 1000);
  return {
    iss: request.issuer,
    aud: request.clientId,
    azp: request.clientId,
    sub: request.subject,
    nonce: request.nonce,
    jti: request.jti,
    iat,
    exp: iat + MAX_ASSERTION_LIFETIME_SECONDS,
    ...personClaims(request.person),
    [CLAIMS.messageType]: 'LtiDeepLinkingRequest',
    [CLAIMS.version]: LTI_VERSION,
    [CLAIMS.deploymentId]: request.deploymentId,
    [CLAIMS.targetLinkUri]: request.targetLinkUri,
    [CLAIMS.roles]: request.roles,
    [CLAIMS.custom]: request.custom,
    [DL + 'deep_linking_settings']: {
      deep_link_return_url: request.returnUrl,
      accept_types: ['ltiResourceLink'],
      accept_presentation_document_targets: ['window'],
      accept_multiple: false,
      data: request.data,
    },
  };
}

const safe = (s: string) => !s.includes('\0') && !/[\uD800-\uDFFF]/u.test(s);
const Custom = z
  .record(z.string().min(1).max(64).refine(safe), z.string().max(1024).refine(safe))
  .refine((values) => Object.keys(values).length <= 50);
const Item = z.object({
  type: z.literal('ltiResourceLink'),
  url: z.string().min(1).max(2048).optional(),
  title: z.string().optional(),
  text: z.string().optional(),
  custom: Custom.optional(),
});
const Items = z.array(Item).max(1).default([]);
const Nonce = z
  .string()
  .min(1)
  .max(255)
  .refine(safe)
  .refine((s) => s.trim() !== '');

export interface ExpectedChoice {
  clientId: string;
  issuer: string;
  deploymentId: string;
  data: string;
  targetLinkUri: string;
}

// Only the start is looked at: a tool may send a text of any length, and 200 characters are kept.
const MAX_READ = 2000;

function plain(value = '') {
  return value
    .slice(0, MAX_READ)
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\s]+/gu, ' ')
    .trim()
    .slice(0, 200)
    .replace(/[\uD800-\uDBFF]$/u, '');
}

function audienceOf(p: JWTPayload, e: ExpectedChoice) {
  const audience = Array.isArray(p.aud) ? p.aud : [p.aud];
  return (
    audience.length === 1 && audience[0] === e.issuer && (p.azp === undefined || p.azp === e.issuer)
  );
}
function matches(p: JWTPayload, e: ExpectedChoice) {
  return (
    audienceOf(p, e) &&
    p.iss === e.clientId &&
    p[CLAIMS.messageType] === 'LtiDeepLinkingResponse' &&
    p[CLAIMS.version] === LTI_VERSION &&
    p[CLAIMS.deploymentId] === e.deploymentId &&
    p[DL + 'data'] === e.data
  );
}

/** After signature verification. The caller applies its normal pasted-address policy to url. */
export function readChoiceClaims(p: JWTPayload, e: ExpectedChoice) {
  const nonce = Nonce.safeParse(p.nonce);
  const items = Items.safeParse(p[DL + 'content_items']);
  if (!matches(p, e) || !nonce.success || !items.success) {
    return undefined;
  }
  return selection(items.data[0], nonce.data, p, e);
}
function selection(
  item: z.infer<typeof Item> | undefined,
  nonceValue: string,
  p: JWTPayload,
  e: ExpectedChoice,
) {
  if (p[DL + 'errormsg'] !== undefined || p[DL + 'errorlog'] !== undefined) {
    return { outcome: 'error' as const, nonce: nonceValue };
  }
  if (!item) {
    return { outcome: 'empty' as const, nonce: nonceValue };
  }
  return {
    outcome: 'chosen' as const,
    nonce: nonceValue,
    title: plain(item.title) || plain(item.text),
    url: item.url ?? e.targetLinkUri,
    // Kept with the choice: one without an address goes along when the tool moves.
    ...(item.url === undefined && { toolAddress: true as const }),
    custom: item.custom,
  };
}

export async function verifyChoice(
  jwt: string,
  e: ExpectedChoice,
  keys: JWTVerifyGetKey,
  now: Date,
) {
  const { payload } = await jwtVerify(jwt, keys, {
    algorithms: [...ASSERTION_ALGORITHMS],
    issuer: e.clientId,
    audience: e.issuer,
    requiredClaims: ['iat', 'exp', 'nonce'],
    clockTolerance: CLOCK_SKEW_SECONDS,
    currentDate: now,
    maxTokenAge: MAX_ASSERTION_LIFETIME_SECONDS,
  });
  const { iat, exp } = payload;
  if (
    typeof iat !== 'number' ||
    typeof exp !== 'number' ||
    exp <= iat ||
    exp - iat > MAX_ASSERTION_LIFETIME_SECONDS
  ) {
    return undefined;
  }
  return readChoiceClaims(payload, e);
}
