import type { McpProvider } from '@open-lms/contracts';

/** The assistants a learner can connect. The API accepts these client IDs only. */
export const ASSISTANT_CLIENTS = {
  claude: { name: 'Claude', clientId: 'lms-claude' },
  chatgpt: { name: 'ChatGPT', clientId: 'lms-chatgpt' },
} as const satisfies Record<McpProvider, { name: string; clientId: string }>;

/** Their names as a sentence has them: "Claude or ChatGPT". */
export const namesOf = (assistants: readonly McpProvider[], word: 'or' | 'and' = 'or'): string =>
  assistants.map((one) => ASSISTANT_CLIENTS[one].name).join(` ${word} `);
