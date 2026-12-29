import type { McpToolGroup } from '@open-lms/contracts';
import type { JWTPayload } from 'jose';

/** What a person agreed to beyond reading. Each is left out where the installation allows none. */
export interface AgreedChanges {
  /** This assistant may make new drafts for them. */
  assistantWrites?: boolean;
  /** It may change drafts that are there, those of other authors too. */
  assistantEdits?: boolean;
}

/** What an assistant may do: the person agreed, and their organisation and this installation allow it. */
export interface MayChange {
  /** Make a new draft. */
  mayWrite: boolean;
  /** Change a draft that is there. */
  mayEdit: boolean;
}

export interface ActingAssistant extends MayChange {
  client: 'claude' | 'chatgpt';
  /** What only the person's agreement is missing for, so they can be asked for it. */
  mayAsk: MayChange;
}

/** New drafts, and changes to drafts that are there: allowed apart, by a server and by a person. */
export interface Changes {
  writes: boolean;
  edits: boolean;
}

/** The organisation has one switch for both. */
export const allowedBy = (
  { write = false }: { write?: boolean },
  { writes, edits }: Changes,
): MayChange => ({ mayWrite: write && writes, mayEdit: write && edits });

/** What a request carries when an assistant makes it: which one, and what it may use and change. */
export const actingAs = (
  client: ActingAssistant['client'],
  settings: { write: boolean; groupsOff: readonly McpToolGroup[] },
  { assistantWrites, assistantEdits }: AgreedChanges,
): { toolsOff: readonly McpToolGroup[]; assistant: ActingAssistant } => ({
  toolsOff: settings.groupsOff,
  assistant: {
    client,
    ...allowedBy(settings, { writes: assistantWrites === true, edits: assistantEdits === true }),
    mayAsk: allowedBy(settings, {
      writes: assistantWrites === false,
      edits: assistantEdits === false,
    }),
  },
});

export const ASSISTANT_SCOPE = 'mcp:read';
/** Asked for beside the first, never instead of it. Alone it opens nothing. */
export const ASSISTANT_WRITE_SCOPE = 'mcp:write';
/** Apart from the one before: who agreed to new drafts did not agree to changes to any other. */
export const ASSISTANT_EDIT_SCOPE = 'mcp:edit';

/** What an assistant is told to ask for. Keycloak refuses a sign-in for a scope its client lacks. */
export const assistantScopes = ({ writes, edits }: Changes): string[] => [
  ASSISTANT_SCOPE,
  ...(writes ? [ASSISTANT_WRITE_SCOPE] : []),
  ...(edits ? [ASSISTANT_EDIT_SCOPE] : []),
];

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
  assistantScopes({ writes: true, edits: true }).some((one) => hasScope(scope, one));

/** Which assistant this is, and what the person agreed to beyond reading. */
export const assistantOf = ({
  azp,
  scope,
}: JWTPayload): AgreedChanges & { assistantClient?: ActingAssistant['client'] } => ({
  assistantClient: assistantClient(azp),
  ...(hasScope(scope, ASSISTANT_WRITE_SCOPE) && { assistantWrites: true }),
  ...(hasScope(scope, ASSISTANT_EDIT_SCOPE) && { assistantEdits: true }),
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
