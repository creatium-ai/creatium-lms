import { type Request } from 'express';
import { permissionsOf } from '@open-lms/contracts';
import { type ReadOnly, rolesNow, type Transaction } from '@open-lms/db';
import { type SecretBox } from '../../modules/secrets/secret-box.js';
import { hostOf } from '../content/by-host.js';
import { type ContentSettings, packageOf, separatesPackages } from '../content/settings.js';
import { openPass, type PassUse, type PreviewPass } from './pass.js';

export interface PreviewServer {
  /** All that a preview gets of the database. */
  read: ReadOnly;
  /** Opens the passes. Without a key there are none. */
  box: SecretBox | undefined;
  settings: ContentSettings;
}

type Look<T> = (tx: Transaction, pass: PreviewPass) => Promise<T | undefined>;

/** With a host name for each package, a pass counts on its own package's alone. */
function passOf({ box, settings }: PreviewServer, use: PassUse, req: Request) {
  const pass = box && openPass(box, use, req.params.token, Date.now());
  const isAtHome =
    !separatesPackages(settings) || packageOf(settings, hostOf(req)) === pass?.packageId;
  return isAtHome ? pass : undefined;
}

/**
 * Reads for whoever the address of a request lets in, or gives undefined. Each time it asks again
 * whether that person may still change courses: a pass does not outlive the right to it.
 */
export async function lookFor<T>(
  server: PreviewServer,
  use: PassUse,
  req: Request,
  look: Look<T>,
): Promise<T | undefined> {
  const pass = passOf(server, use, req);
  if (!pass) {
    return undefined;
  }
  return server.read(async (tx) => {
    const mayLook = permissionsOf(await rolesNow(tx, pass)).includes('courses.manage');
    return mayLook ? look(tx, pass) : undefined;
  });
}
