import { type CreatiumSettings } from '@open-lms/contracts';
import {
  allCreatiumKeys,
  creatiumKeySummary,
  findCreatiumKey,
  resealCreatiumKey,
  type Database,
} from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { type AiProviders } from '../ai-provider/settings.js';
import { type Env } from '../secrets/install-key.js';
import { type SecretBox, type SecretOwner } from '../secrets/secret-box.js';

const ADDRESS_VAR = 'CREATIUM_API_URL';
const PRODUCTION = 'https://gateway.creatium.com/studio-mcp/api/v1';
const CREATIUM_HOST = /^(?:[a-z0-9-]+\.)*creatium\.com$/;

/** What keeps and opens the Creatium keys of this install, and where they are sent. */
export interface Creatium {
  /** Anything but `ready` means that no key is saved and Creatium is not called. */
  status: CreatiumSettings['status'];
  box?: SecretBox;
  address: string;
  /** Stands in for the network in tests. */
  fetch?: typeof fetch;
}

export const NO_CREATIUM: Creatium = { status: 'no_install_key', address: PRODUCTION };

/** What a Creatium key is sealed to. No other secret opens as one, nor the reverse. */
export const creatiumOwner = (organisationId: string): SecretOwner => ({
  organisationId,
  provider: 'creatium',
  secretFor: 'creatium',
});

const isCreatium = ({ protocol, port, username, password, hostname }: URL): boolean =>
  protocol === 'https:' && !port && !username && !password && CREATIUM_HOST.test(hostname);

/** Where Creatium is called. The keys are sent there, so only its own hosts are accepted. */
export function creatiumAddress(env: Env): string | undefined {
  const text = env[ADDRESS_VAR]?.trim();
  if (!text) {
    return PRODUCTION;
  }
  const url = URL.canParse(text) ? new URL(text) : undefined;
  return url && isCreatium(url) ? `${url.origin}${url.pathname.replace(/\/+$/, '')}` : undefined;
}

/**
 * The same install key as the AI providers have. `AI_ENABLED` lets only those be called, so Creatium
 * needs an install that is connected.
 */
export function creatiumOf(env: Env, ai: AiProviders, log: Log): Creatium {
  const { box } = ai;
  const status = ai.noLearnerData ? 'internal_only' : ai.status;
  const address = creatiumAddress(env);
  if (!address) {
    const msg = `${ADDRESS_VAR} is not an https address at creatium.com. Creatium is off until then.`;
    log({ level: 'error', msg });
    // An install that may not call out at all is told that instead: it is what has to change first.
    return { status: status === 'ready' ? 'bad_install_key' : status, box, address: PRODUCTION };
  }
  return { status, box, address };
}

/** What an admin is told. It says that a key is saved, never the key. */
export async function creatiumSettings(
  db: Database,
  { status, box }: Creatium,
  organisationId: string,
): Promise<CreatiumSettings> {
  const saved = await creatiumKeySummary(db, organisationId);
  if (!saved) {
    return { status, key: null };
  }
  const key = {
    lastFour: saved.lastFour,
    changedAt: saved.changedAt.toISOString(),
    changedBy: saved.changedByName ?? saved.changedByEmail,
    unreadable: box !== undefined && !box.knows(saved),
  };
  return { status, key };
}

/** Both from one read, so that a key replaced meanwhile is never taken for the one before. */
export interface OpenedKey {
  key: string;
  keyChangedAt: Date;
}

/** The organisation's key, to call Creatium with. Undefined when none is saved or it cannot be opened. */
export async function creatiumKeyOf(
  db: Database,
  { status, box }: Creatium,
  organisationId: string,
): Promise<OpenedKey | undefined> {
  if (status !== 'ready' || !box) {
    return undefined;
  }
  const saved = await findCreatiumKey(db, organisationId);
  if (!saved) {
    return undefined;
  }
  const key = box.open(saved, creatiumOwner(organisationId));
  return key === undefined ? undefined : { key, keyChangedAt: saved.changedAt };
}

async function resealAll(db: Database, box: SecretBox) {
  const old = (await allCreatiumKeys(db)).filter((row) => box.isOld(row));
  let sealed = 0;
  for (const row of old) {
    const owner = creatiumOwner(row.organisationId);
    const key = box.open(row, owner);
    if (key !== undefined) {
      await resealCreatiumKey(db, row, box.seal(key, owner));
      sealed += 1;
    }
  }
  return { sealed, lost: old.length - sealed };
}

/** Seals every Creatium key again after the install key changed, so the previous one can go. */
export async function resealCreatiumKeys(db: Database, { box }: Creatium, log: Log): Promise<void> {
  if (!box) {
    return;
  }
  try {
    const { sealed, lost } = await resealAll(db, box);
    if (sealed + lost > 0) {
      log({ level: 'info', msg: 'creatium keys sealed again', sealed, lost });
    }
  } catch (err) {
    log({ level: 'error', msg: 'creatium keys not sealed again', error: reasonOf(err) });
  }
}
