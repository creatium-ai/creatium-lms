import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { type LaunchKey } from '../modules/context/launch-keys.js';
import { type ResultSenders } from '../modules/context/result-senders.js';
import { type Scoring } from '../modules/context/scored-link.js';
import { registerContextLaunchRoutes } from './context-launch.js';
import { registerLaunchKeyRoutes } from './launch-keys.js';
import { registerSignedResultRoute } from './signed-result.js';

export interface LaunchOptions {
  /** Signs coach and roleplay launches; its public half is served at /.well-known/jwks.json. */
  launchKey?: LaunchKey;
  /** Whose servers may sign results (LAUNCH_RESULT_SENDERS). With none, no such score is taken. */
  resultSenders?: ResultSenders;
  /** `CONTEXT_INSTALL_MODE`. Only `connected` lets a coach or roleplay be launched at all. */
  contextInstallMode?: string;
}

// Without the key no launch is signed, so no result could be for one.
export const scoringOf = ({
  launchKey: key,
  resultSenders: senders,
}: LaunchOptions): Scoring | undefined => (key && senders?.size ? { key, senders } : undefined);

/** The launch routes exist only on an install that holds a launch key. */
export function registerLaunchRoutes(api: Api, db: () => Database, options: LaunchOptions): void {
  const { launchKey: key, contextInstallMode: installMode } = options;
  if (!key) {
    return;
  }
  registerLaunchKeyRoutes(api, key);
  const scoring = scoringOf(options);
  registerContextLaunchRoutes(api, db, { key, installMode, senders: scoring?.senders });
  if (scoring) {
    registerSignedResultRoute(api, db, scoring);
  }
}
