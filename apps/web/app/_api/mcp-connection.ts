import 'server-only';
import { McpConnection } from '@open-lms/contracts';
import { cache } from 'react';
import { callAdminApi, type ApiResult } from './admin-call';

/** Which assistants the person looking can connect here, and with which address. */
export const fetchMcpConnection = (): Promise<ApiResult<McpConnection>> =>
  callAdminApi({ path: '/me/mcp-connection', shape: McpConnection });

/** The same, read once for the shell and the page of one request. */
export const loadMcpConnection = cache(fetchMcpConnection);
