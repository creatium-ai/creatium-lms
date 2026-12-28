import { createAuthenticate } from '../auth/authenticate.js';
import type { Principal } from '../auth/principal.js';
import { loadVerifierSettings, signInProblem } from '../auth/settings.js';
import type { Changes } from '../auth/assistant-grant.js';
import { lazyVerifier, type TokenClaims } from '../auth/token.js';
import type { Authenticate } from '../http/route.js';
import {
  connectorName,
  mcpEditEnabled,
  mcpEditIgnored,
  mcpEnabled,
  mcpWriteEnabled,
} from './settings.js';

/** `writes`: assistants make new drafts here. `edits`: they change drafts that are there. */
export interface AssistantAccess extends Changes {
  /** What an assistant can call the connector. */
  name: string;
  resource: string;
  issuer: string;
  authenticate: Authenticate;
}

function secure(url: URL): boolean {
  return (
    url.protocol === 'https:' ||
    (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  );
}

function resourceUrl(value: string | undefined): string {
  const invalid = new Error('Set MCP_RESOURCE_URL to the public HTTPS URL ending in /mcp');
  if (!value || !URL.canParse(value)) {
    throw invalid;
  }
  const url = new URL(value);
  if (!secure(url) || value !== url.origin + '/mcp') {
    throw invalid;
  }
  return value;
}

// A token may still carry a scope after its switch is turned off, so it is dropped here. While the
// switch is on, a token without it says so, since the person can then be asked.
const within = (
  { writes, edits }: Changes,
  { assistantWrites, assistantEdits, ...claims }: TokenClaims,
): TokenClaims => ({
  ...claims,
  ...(writes && { assistantWrites: assistantWrites === true }),
  ...(edits && { assistantEdits: assistantEdits === true }),
});

/**
 * A separate verifier pins the issuer and resource at startup. Never use the request Host.
 * `load` must read the stored roles only: an assistant token carries no groups to sync from.
 */
export function assistantAccess(
  env: Record<string, string | undefined>,
  load: (claims: TokenClaims) => Promise<Principal>,
): AssistantAccess | undefined {
  if (!mcpEnabled(env)) {
    return undefined;
  }
  const resource = resourceUrl(env.MCP_RESOURCE_URL);
  const issuer = env.OIDC_ISSUER;
  if (!issuer) {
    // The metadata names the sign-in server before the API may have found one, so it must be set.
    throw new Error(
      'MCP needs OIDC_ISSUER set explicitly; an issuer discovered at start-up is not advertised to assistants',
    );
  }
  if (signInProblem(env) || !secure(new URL(issuer)) || resource === env.OIDC_AUDIENCE) {
    throw new Error('MCP needs OIDC_ISSUER and a distinct web OIDC_AUDIENCE');
  }
  const settings = {
    OIDC_ISSUER: issuer,
    OIDC_JWKS_URL: env.OIDC_JWKS_URL,
    OIDC_AUDIENCE: resource,
  };
  const verify = lazyVerifier(async () => ({
    ...(await loadVerifierSettings(settings)),
    assistant: true,
  }));
  const changes = { writes: mcpWriteEnabled(env), edits: mcpEditEnabled(env) };
  const authenticate = createAuthenticate(verify, (claims) => load(within(changes, claims)));
  return { name: connectorName(env), resource, issuer, ...changes, authenticate };
}

export interface AssistantStart {
  access?: AssistantAccess;
  /** MCP is switched on but its settings cannot be used, so /mcp stays off until they are fixed. */
  broken: boolean;
}

/**
 * Reads the MCP settings at start-up. A bad one leaves /mcp off rather than the whole API down:
 * it is reported once, in a line that names the setting, and as `broken` for /ready to show.
 */
export function startAssistantAccess(
  env: Record<string, string | undefined>,
  load: (claims: TokenClaims) => Promise<Principal>,
  logError: (line: string) => void,
): AssistantStart {
  try {
    const access = assistantAccess(env, load);
    if (access && mcpEditIgnored(env)) {
      logError(
        'MCP_EDIT_ENABLED does nothing without MCP_WRITE_ENABLED. Assistants change no draft.',
      );
    }
    return { access, broken: false };
  } catch (err) {
    logError(`${(err as Error).message}. The MCP endpoint stays off until then.`);
    return { broken: true };
  }
}
