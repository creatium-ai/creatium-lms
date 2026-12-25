import 'server-only';
import { McpConnection } from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult } from './admin-call';
import { callApi, type ApiCallContext } from './call';

const path = '/me/mcp-connection';

/** Which assistants the person looking can connect here, and with which address. */
export const fetchMcpConnection = (): Promise<ApiResult<McpConnection>> =>
  callAdminApi({ path, shape: McpConnection });

// Only offer a guide when the address and the list of assistants agree with the policy.
const connection = z.discriminatedUnion('enabled', [
  McpConnection.extend({ enabled: z.literal(false), url: z.null(), providers: z.tuple([]) }),
  McpConnection.extend({
    enabled: z.literal(true),
    url: z.url({ protocol: /^https?$/ }),
    providers: McpConnection.shape.providers
      .min(1)
      .refine((items) => new Set(items).size === items.length),
  }),
]);

export type EnabledConnection = Extract<z.infer<typeof connection>, { enabled: true }>;

export function readMcpConnection(context?: ApiCallContext) {
  return callApi({ method: 'GET', path, shape: connection }, context);
}
