import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { type CoachOrigins } from '../modules/coach-memory/origins.js';
import { type LaunchKey } from '../modules/context/launch-keys.js';
import { registerContextLaunchRoutes } from './context-launch.js';
import { registerLaunchKeyRoutes } from './launch-keys.js';

export interface LaunchOptions {
  /** Signs coach and roleplay launches; its public half is served at /.well-known/jwks.json. */
  launchKey?: LaunchKey;
  /** The sites of the install's own coaches and roleplays: only these are told what came before. */
  coachOrigins?: CoachOrigins;
  /** `CONTEXT_INSTALL_MODE`. Only `connected` lets a coach or roleplay be launched at all. */
  contextInstallMode?: string;
}

/** The launch routes exist only on an install that holds a launch key. */
export function registerLaunchRoutes(api: Api, db: () => Database, options: LaunchOptions): void {
  const { launchKey } = options;
  if (!launchKey) {
    return;
  }
  registerLaunchKeyRoutes(api, launchKey);
  registerContextLaunchRoutes(api, db, {
    key: launchKey,
    coachOrigins: options.coachOrigins,
    installMode: options.contextInstallMode,
  });
}
