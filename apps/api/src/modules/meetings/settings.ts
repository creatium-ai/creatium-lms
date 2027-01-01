import { type MeetingServerSettings } from '@open-lms/contracts';
import {
  allMeetingServers,
  type Database,
  findMeetingServer,
  type MeetingServerRow,
  meetingServerSummary,
  resealMeetingServer,
} from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { type Fetch, toolFetch } from '../../lti/tool-fetch.js';
import { type AiProviders } from '../ai-provider/settings.js';
import { type Env } from '../secrets/install-key.js';
import { type SecretBox, type SecretOwner } from '../secrets/secret-box.js';

/** What keeps and opens the secrets of the meeting servers, and how those are called. */
export interface Meetings {
  /** Anything but `ready` means that no secret is saved and no meeting server is called. */
  status: MeetingServerSettings['status'];
  box?: SecretBox;
  fetch: Fetch;
}

const inHouse = toolFetch({ allowThisMachine: false });
export const NO_MEETINGS: Meetings = { status: 'no_install_key', fetch: inHouse };

type Named = Pick<MeetingServerRow, 'organisationId' | 'provider' | 'address'>;

/** What a secret is sealed to: one company, and the one address it may be used for. */
export const meetingOwner = ({ organisationId, provider, address }: Named): SecretOwner => ({
  organisationId,
  provider,
  secretFor: 'meetings',
  sentTo: address,
});

/**
 * The same install key as the AI providers have, and only on an install that is connected: the
 * names of people leave it. Where strangers may open a company, an admin is no colleague of who
 * runs this server, so a private network is no place for a meeting server there.
 */
export function meetingsOf(env: Env, ai: AiProviders): Meetings {
  const isShared = env.COMPANY_SIGN_UP?.trim() === 'true';
  return {
    status: ai.noLearnerData ? 'internal_only' : ai.status,
    box: ai.box,
    fetch: isShared ? toolFetch({ allowThisMachine: false, publicOnly: true }) : inHouse,
  };
}

/** What an admin is told. Never the secret. */
export async function meetingSettings(
  db: Database,
  { status, box }: Meetings,
  organisationId: string,
): Promise<MeetingServerSettings> {
  const saved = await meetingServerSummary(db, organisationId);
  if (!saved) {
    return { status, server: null };
  }
  const server = {
    provider: saved.provider,
    address: saved.address,
    changedAt: saved.changedAt.toISOString(),
    changedBy: saved.changedByName ?? saved.changedByEmail,
    unreadable: box !== undefined && !box.knows(saved),
  };
  return { status, server };
}

/**
 * Whether a new date can be in the company's room. Not where the server is saved and cannot be
 * called: this install keeps to itself, or it lost the key that opens the secret.
 */
export async function hasMeetingRoom(
  db: Database,
  { status, box }: Meetings,
  organisationId: string,
): Promise<boolean> {
  if (status !== 'ready' || !box) {
    return false;
  }
  const saved = await meetingServerSummary(db, organisationId);
  return saved !== undefined && box.knows(saved);
}

/** The company's server, to call it. Undefined when there is none or it cannot be opened. */
export async function meetingServerOf(
  db: Database,
  { status, box, fetch }: Meetings,
  organisationId: string,
) {
  const saved = status === 'ready' ? await findMeetingServer(db, organisationId) : undefined;
  const secret = saved && box?.open(saved, meetingOwner(saved));
  if (!saved || secret === undefined) {
    return undefined;
  }
  return { provider: saved.provider, server: { address: saved.address, secret, fetch } };
}

async function resealAll(db: Database, box: SecretBox) {
  const old = (await allMeetingServers(db)).filter((row) => box.isOld(row));
  let sealed = 0;
  for (const row of old) {
    const secret = box.open(row, meetingOwner(row));
    if (secret !== undefined) {
      await resealMeetingServer(db, row, box.seal(secret, meetingOwner(row)));
      sealed += 1;
    }
  }
  return { sealed, lost: old.length - sealed };
}

/** Seals every secret again after the install key changed, so the previous one can go. */
export async function resealMeetingServers(
  db: Database,
  { box }: Meetings,
  log: Log,
): Promise<void> {
  if (!box) {
    return;
  }
  try {
    const { sealed, lost } = await resealAll(db, box);
    if (sealed + lost > 0) {
      log({ level: 'info', msg: 'meeting server secrets sealed again', sealed, lost });
    }
  } catch (err) {
    const msg = 'meeting server secrets not sealed again';
    log({ level: 'error', msg, error: reasonOf(err) });
  }
}
