import 'server-only';
import { McpSettings } from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from './admin-call';

/** Whether assistants may connect here, and which. */
export const fetchMcpSettings = (): Promise<ApiResult<McpSettings>> =>
  callAdminApi({ path: '/admin/mcp', shape: McpSettings });
