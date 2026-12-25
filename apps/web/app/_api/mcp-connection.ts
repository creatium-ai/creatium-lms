import 'server-only';
import { McpConnection } from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from './admin-call';

/** Which assistants the person looking can connect here, and with which address. */
export const fetchMcpConnection = (): Promise<ApiResult<McpConnection>> =>
  callAdminApi({ path: '/me/mcp-connection', shape: McpConnection });
