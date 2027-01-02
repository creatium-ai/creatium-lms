import { createPublicKey } from 'node:crypto';
import type { AddLtiToolBody, LtiTool } from '@open-lms/contracts';

const listed = (values: readonly string[]): string => JSON.stringify([...values].sort());

const lines = (custom: Record<string, string>): string =>
  listed(Object.entries(custom).map((line) => JSON.stringify(line)));

/** Put the public SPKI body on its own lines for Node's PEM reader. */
function publicPem(text: string): string {
  const body = /^-----BEGIN PUBLIC KEY-----([\s\S]+)-----END PUBLIC KEY-----$/u.exec(text)?.[1];
  const base64 = body?.replace(/\s/gu, '');
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/u.test(base64)) {
    return text;
  }
  const lines = base64.match(/.{1,64}/gu)?.join('\n');
  return `-----BEGIN PUBLIC KEY-----\n${lines}\n-----END PUBLIC KEY-----`;
}

/** The API returns a JWK even when the admin pasted a PEM public key. */
function samePublicKey(stored: Record<string, string>, pasted: string): boolean {
  try {
    const text = pasted.trim();
    const sent = text.startsWith('{')
      ? createPublicKey({ key: JSON.parse(text) as JsonWebKey, format: 'jwk' })
      : createPublicKey(publicPem(text));
    return sent.equals(createPublicKey({ key: stored, format: 'jwk' }));
  } catch {
    return false;
  }
}

const partsOf = (tool: AddLtiToolBody | LtiTool): string =>
  JSON.stringify([
    tool.name,
    tool.loginUrl,
    tool.targetLinkUri,
    listed(tool.redirectUris),
    lines(tool.custom),
    listed(tool.allowedFields),
    tool.roster ?? 'off',
    tool.key.kind === 'jwks_url' ? tool.key.url : tool.key.kind,
  ]);

/** Whether the tool has what was sent: an earlier try may have been changed since. */
export function comparedWithSent(tool: LtiTool, sent: AddLtiToolBody) {
  const isOtherKey =
    tool.key.kind === 'public_key' &&
    sent.key.kind === 'public_key' &&
    !samePublicKey(tool.key.key, sent.key.key);
  return { isOtherKey, isAsSent: !isOtherKey && partsOf(tool) === partsOf(sent) };
}
