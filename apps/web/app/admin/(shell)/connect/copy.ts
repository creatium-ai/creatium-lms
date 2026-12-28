import type { McpProvider } from '@open-lms/contracts';
import { namesOf } from '../../../_mcp/assistants.data';

export const CONNECT = {
  back: 'Home',
  lead: (assistants: readonly McpProvider[]): string =>
    `Ask ${assistants.length === 1 ? namesOf(assistants) : 'them'} about your learning and your work here.`,
  none: 'Claude and ChatGPT are not available to you here.',
  /** Where assistants change drafts: a connection made before that was not asked about it. */
  again: 'If you connected earlier, connect again so it can change draft courses.',
  /** For the words of a read that failed. */
  rows: 'connection details',
} as const;
