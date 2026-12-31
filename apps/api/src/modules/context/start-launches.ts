import { type LaunchOptions } from '../../routes/launches.js';
import { contextInstallMode } from './install-mode.js';
import { startLaunchSigning } from './launch-keys.js';
import { startResultSenders } from './result-senders.js';

type Launches = LaunchOptions & { launchSigningBroken: boolean };

/** What the app needs to sign launches and to take their scores. A bad setting is only logged. */
export async function startLaunches(
  env: Readonly<Record<string, string | undefined>>,
  logError: (line: string) => void,
): Promise<Launches> {
  const { key, broken } = await startLaunchSigning(env, logError);
  return {
    launchKey: key,
    launchSigningBroken: broken,
    resultSenders: startResultSenders(env, !!key, logError),
    contextInstallMode: contextInstallMode(env),
  };
}
