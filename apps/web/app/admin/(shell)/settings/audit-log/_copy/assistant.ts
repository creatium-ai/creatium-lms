import { ASSISTANT_CLIENTS } from '../../../../../_mcp/assistants.data';

/** The assistant a change was made through. One this version does not know keeps its own word. */
export const assistantName = (via: string): string =>
  Object.hasOwn(ASSISTANT_CLIENTS, via)
    ? ASSISTANT_CLIENTS[via as keyof typeof ASSISTANT_CLIENTS].name
    : via;
