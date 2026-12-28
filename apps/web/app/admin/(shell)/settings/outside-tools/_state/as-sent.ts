import 'server-only';
import { createPublicKey } from 'node:crypto';
import type { AddLtiToolBody, LtiTool } from '@open-lms/contracts';

const listed = (values: readonly string[]): string => JSON.stringify([...values].sort());

const lines = (custom: Record<string, string>): string =>
  listed(Object.entries(custom).map((line) => JSON.stringify(line)));

/** The API returns a JWK even when the admin pasted PEM. Compare the public key material. */
export function differentPastedKey(tool: LtiTool, sent: AddLtiToolBody): boolean {
  if (sent.key.kind !== 'public_key' || tool.key.kind !== 'public_key') {
    return false;
  }
  const text = sent.key.key.trim();
  try {
    const pasted = text.startsWith('{')
      ? createPublicKey({ key: JSON.parse(text) as JsonWebKey, format: 'jwk' })
      : createPublicKey(text);
    return !pasted.equals(createPublicKey({ key: tool.key.key, format: 'jwk' }));
  } catch {
    return true;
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
    tool.key.kind === 'jwks_url' ? tool.key.url : tool.key.kind,
  ]);

/** The remaining fields, including the key source. */
export const sameFields = (tool: LtiTool, sent: AddLtiToolBody): boolean =>
  partsOf(tool) === partsOf(sent);
