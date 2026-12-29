import { readFile } from 'node:fs/promises';
import { type PersonalProvider } from '@open-lms/connectors';
import { webAddress } from '../../config.js';
import { type Log } from '../../http/request-context.js';
import { webOrigin } from '../../mail/web-origin.js';
import { readyMadeFrom, type ReadyMadeApps } from './ready-made.js';
import { INSTALL_KEY_BYTES, secretBox, type SecretBox } from './secret-box.js';

type Env = Readonly<Record<string, string | undefined>>;

const KEY_VAR = 'CONNECTOR_SECRETS_KEY';
const PREVIOUS_KEY_VAR = 'CONNECTOR_SECRETS_PREVIOUS_KEY';
const RETURN_VAR = 'CONNECTOR_RETURN_URL';
const RETURN_PAGE = '/connections/return';
const THIS_MACHINE: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);
const BASE64 = /^[A-Za-z0-9+/]{43}=$/;

export interface PersonalConnectors {
  /** The page of the web app that providers send people back to. */
  returnUrl: string;
  providers: readonly PersonalProvider[];
  /** Used by every organisation that turned one on without an app of its own. */
  readyMade?: ReadyMadeApps;
}

/** What the connector routes and the sync need. */
export interface Connectors {
  box: SecretBox;
  /** Unset while there is no return address: nobody can connect an account of their own. */
  personal?: PersonalConnectors;
}

/**
 * A new provider is added here, and its name to CONNECTOR_NAMES in the contracts. They are loaded
 * only once connectors are known to be on.
 */
async function allProviders(): Promise<readonly PersonalProvider[]> {
  const known = await import('@open-lms/connectors/providers');
  return [
    known.googleDriveProvider(),
    known.oneDriveProvider(),
    known.notionProvider(),
    known.googleCalendarProvider(),
    known.outlookCalendarProvider(),
    known.jiraProvider(),
    known.linearProvider(),
    known.githubProvider(),
    known.salesforceProvider(),
    known.hubspotProvider(),
  ];
}

// Every message is fixed and has no cause attached, so none can hold part of a key.
async function keyFrom(env: Env, setting: string): Promise<Buffer | undefined> {
  const fileSetting = `${setting}_FILE`;
  const inline = env[setting]?.trim();
  const file = env[fileSetting]?.trim();
  if (inline && file) {
    throw new Error(`Set ${setting} or ${fileSetting}, not both`);
  }
  const text = file
    ? await readFile(file, 'utf8').catch(() => {
        throw new Error(`${fileSetting} names a file that cannot be read`);
      })
    : inline;
  if (!text) {
    return undefined;
  }
  if (!BASE64.test(text.trim())) {
    throw new Error(`${file ? fileSetting : setting} is not ${INSTALL_KEY_BYTES} bytes in base64`);
  }
  return Buffer.from(text.trim(), 'base64');
}

async function boxFrom(env: Env): Promise<SecretBox> {
  const current = await keyFrom(env, KEY_VAR);
  if (!current) {
    throw new Error(`${KEY_VAR} is needed when CONNECTORS_ENABLED is true`);
  }
  return secretBox(current, await keyFrom(env, PREVIOUS_KEY_VAR));
}

// The code that opens someone's account passes through this address, so it must be a safe one.
const isSafe = ({ protocol, hostname }: URL): boolean =>
  protocol === 'https:' || THIS_MACHINE.has(hostname);

/** The return page at the web app's own address, which is what almost every server needs. */
function ownReturnUrl(env: Env, log: Log): string | undefined {
  const web = webOrigin(env);
  if (web !== undefined && isSafe(new URL(web))) {
    return web + RETURN_PAGE;
  }
  const why = web === undefined ? 'LMS_WEB_URL is not set' : 'LMS_WEB_URL is not an https address';
  log({ level: 'warn', msg: `Nobody can connect an account: ${why}. Set it, or ${RETURN_VAR}.` });
  return undefined;
}

function returnUrlFrom(env: Env, log: Log): string | undefined {
  const value = env[RETURN_VAR]?.trim();
  if (!value) {
    return ownReturnUrl(env, log);
  }
  const url = webAddress(RETURN_VAR, value);
  if (url.search || url.hash) {
    throw new Error(`${RETURN_VAR} must not hold a query or fragment`);
  }
  if (!isSafe(url)) {
    throw new Error(`${RETURN_VAR} must be an https address, unless it is localhost`);
  }
  return url.href;
}

export interface LoadedConnectors {
  on?: Connectors;
  /** Asked for, but the key cannot be used: they stay off until the setting is fixed. */
  broken: boolean;
}

/**
 * Off unless CONNECTORS_ENABLED is exactly `true`, so a typo cannot open a link out. A bad key
 * leaves connectors off rather than the whole API down, and says which setting to fix.
 */
export async function loadConnectors(env: Env, log: Log): Promise<LoadedConnectors> {
  if (env.CONNECTORS_ENABLED !== 'true') {
    log({ level: 'info', msg: 'connectors off' });
    return { broken: false };
  }
  try {
    const box = await boxFrom(env);
    const returnUrl = returnUrlFrom(env, log);
    const providers = await allProviders();
    const readyMade = readyMadeFrom(env, log);
    log({ level: 'info', msg: 'connectors on', readyMade: [...readyMade.keys()] });
    const personal = returnUrl === undefined ? undefined : { returnUrl, providers, readyMade };
    return { on: { box, personal }, broken: false };
  } catch (err) {
    log({ level: 'error', msg: `${(err as Error).message}. Connectors are off until then.` });
    return { broken: true };
  }
}
