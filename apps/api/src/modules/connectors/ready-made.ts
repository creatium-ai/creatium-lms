import { type ProviderApp } from '@open-lms/connectors';
import { CONNECTOR_NAMES, ConnectorAppBody, READY_MADE_PROVIDERS } from '@open-lms/contracts';
import { type Log } from '../../http/request-context.js';

type Env = Readonly<Record<string, string | undefined>>;

/** The apps of whoever runs the server, by provider. They are never stored, sent or logged. */
export type ReadyMadeApps = ReadonlyMap<string, ProviderApp>;

/** Its two settings, such as CONNECTOR_APP_LINEAR_ID and CONNECTOR_APP_LINEAR_SECRET. */
export const settingsFor = (provider: string) => {
  const name = `CONNECTOR_APP_${provider.toUpperCase()}`;
  return { id: `${name}_ID`, secret: `${name}_SECRET` };
};

/**
 * Reads the ready-made apps from the server's settings. One that is half set or mistyped is left out
 * and named in the log, so that it does not take the other connectors down.
 */
export function readyMadeFrom(env: Env, log: Log): ReadyMadeApps {
  const apps = new Map<string, ProviderApp>();
  for (const provider of READY_MADE_PROVIDERS) {
    const { id, secret } = settingsFor(provider);
    const clientId = env[id]?.trim();
    const clientSecret = env[secret]?.trim();
    if (!clientId && !clientSecret) {
      continue;
    }
    const app = ConnectorAppBody.safeParse({ clientId, clientSecret });
    if (app.success) {
      apps.set(provider, app.data);
    } else {
      const name = CONNECTOR_NAMES[provider];
      const msg = `${id} and ${secret} must both be set, without spaces. ${name} has no ready-made app until then.`;
      log({ level: 'error', msg });
    }
  }
  return apps;
}
