import type { McpToolGroup } from '@open-lms/contracts';
import type { JWTPayload } from 'jose';

export interface ActingAssistant {
  client: 'claude' | 'chatgpt';
  /** The person agreed to changes, and their organisation and this installation allow them. */
  mayWrite: boolean;
}

/** What a request carries when an assistant makes it: which one, and what it may use and change. */
export const actingAs = (
  client: ActingAssistant['client'],
  settings: { write: boolean; groupsOff: readonly McpToolGroup[] },
  agreed: boolean | undefined,
): { toolsOff: readonly McpToolGroup[]; assistant: ActingAssistant } => ({
  toolsOff: settings.groupsOff,
  assistant: { client, mayWrite: settings.write && agreed === true },
});

export const ASSISTANT_SCOPE = 'mcp:read';
/** Asked for beside the first, never instead of it. Alone it opens nothing. */
export const ASSISTANT_WRITE_SCOPE = 'mcp:write';

/** What an assistant is told to ask for. Keycloak refuses a sign-in for a scope its client lacks. */
export const assistantScopes = (writes: boolean): string[] =>
  writes ? [ASSISTANT_SCOPE, ASSISTANT_WRITE_SCOPE] : [ASSISTANT_SCOPE];

export function assistantClient(azp: unknown): 'claude' | 'chatgpt' | undefined {
  if (azp === 'lms-claude') {
    return 'claude';
  }
  if (azp === 'lms-chatgpt') {
    return 'chatgpt';
  }
  return undefined;
}

const hasScope = (scope: unknown, wanted: string): boolean =>
  typeof scope === 'string' && scope.split(' ').includes(wanted);

const forAssistants = (scope: unknown): boolean =>
  assistantScopes(true).some((one) => hasScope(scope, one));

/** Whether the person agreed that the assistant may make changes for them. */
const agreedToWrites = ({ scope }: JWTPayload): boolean => hasScope(scope, ASSISTANT_WRITE_SCOPE);

/** Which assistant this is, and whether the person agreed to more than reading. */
export const assistantOf = (
  payload: JWTPayload,
): { assistantClient: ReturnType<typeof assistantClient>; assistantWrites?: true } => ({
  assistantClient: assistantClient(payload.azp),
  ...(agreedToWrites(payload) && { assistantWrites: true }),
});

/** Web tokens may use the historical azp fallback. Assistant tokens must target one resource. */
export function acceptsGrant(payload: JWTPayload, audience: string, assistant = false): boolean {
  const audiences = [payload.aud ?? []].flat();
  const registered = assistantClient(payload.azp) !== undefined;
  if (assistant) {
    const reads = hasScope(payload.scope, ASSISTANT_SCOPE);
    return registered && reads && audiences.length === 1 && audiences[0] === audience;
  }
  if (registered || forAssistants(payload.scope)) {
    return false;
  }
  return audiences.includes(audience) || payload.azp === audience;
}
