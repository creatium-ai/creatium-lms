import type { McpConnection, McpGroupTools, McpProvider } from '@open-lms/contracts';

/** What a person can connect here: at least one assistant, and the address for it. */
export interface ConnectOffer {
  url: string;
  assistants: readonly McpProvider[];
  /** The tools they get. Left out by an older API. */
  groups?: readonly McpGroupTools[];
}

/** Null where there is nothing to connect. */
export function offerOf(connection: McpConnection): ConnectOffer | null {
  const { enabled, url, providers, groups } = connection;
  return enabled && url !== null && providers.length > 0
    ? { url, assistants: providers, groups }
    : null;
}
