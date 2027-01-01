import { type AppOptions } from './app.js';

/** Optional features that are set up but cannot run: /ready shows each one as a false check. */
export const notWorking = (options: AppOptions): string[] => [
  ...(options.launchSigningBroken ? ['launchSigning'] : []),
  ...(options.mcpBroken ? ['mcp'] : []),
  ...(options.connectorsBroken ? ['connectors'] : []),
  ...(options.webhooksBroken ? ['webhooks'] : []),
  ...(options.aiProviders?.status === 'bad_install_key' ? ['aiProvider'] : []),
  ...(options.creatium?.status === 'bad_install_key' ? ['creatium'] : []),
];
