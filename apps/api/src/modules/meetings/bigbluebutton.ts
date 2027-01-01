import { createHash, createHmac } from 'node:crypto';
import { cutText } from '@open-lms/contracts';
import { parseXml } from '@open-lms/standards';
import { codeOf } from '../../errors.js';
import { limitedFetch } from '../../http/limited-fetch.js';
import {
  type Guest,
  MeetingError,
  type MeetingProvider,
  type MeetingServer,
  type Room,
} from './provider.js';

const MINUTE = 60_000;
// The web app stops waiting after 8 seconds.
const TIMEOUT_MS = 5000;
const MAX_ANSWER_BYTES = 64 * 1024;
const MAX_DEPTH = 8;
/** What the server takes as the name of a room. */
const NAME_MOST = 64;
const NAME_LEAST = 2;

type Answer = Map<string, string>;

/** Every call is signed with the secret, which itself is never sent. */
function callOf({ address, secret }: MeetingServer, call: string, asked: Record<string, string>) {
  const query = new URLSearchParams(asked).toString();
  const checksum = createHash('sha256').update(`${call}${query}${secret}`).digest('hex');
  return `${address}/api/${call}?${query}&checksum=${checksum}`;
}

function answerOf(xml: string): Answer {
  const read = parseXml(xml, { maxLength: MAX_ANSWER_BYTES, maxDepth: MAX_DEPTH });
  if (!read.ok) {
    throw new MeetingError('unreachable', 'not_an_answer');
  }
  return new Map(read.root.children.map(({ name, text }) => [name, text.trim()]));
}

async function textOf(server: MeetingServer, url: string): Promise<string> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let response: Response;
  try {
    const send = limitedFetch(server.fetch, MAX_ANSWER_BYTES);
    response = await send(url, { signal, redirect: 'manual' });
  } catch (err) {
    // The message can hold the address, and that holds the checksum.
    throw new MeetingError('unreachable', codeOf(err));
  }
  if (response.status !== 200) {
    throw new MeetingError('unreachable', `http_${response.status}`);
  }
  return response.text();
}

async function ask(server: MeetingServer, call: string, asked: Record<string, string>) {
  const answer = answerOf(await textOf(server, callOf(server, call, asked)));
  const key = answer.get('messageKey') ?? '';
  if (answer.get('returncode') !== 'SUCCESS' && key !== 'idNotUnique') {
    const isSecret = key === 'checksumError';
    throw new MeetingError(isSecret ? 'refused' : 'unreachable', isSecret ? key : 'call_failed');
  }
  return answer;
}

/** Commas are not allowed in the name of a room. */
function nameOf(title: string): string {
  const name = cutText(title.replaceAll(',', ' ').replace(/\s+/g, ' ').trim(), NAME_MOST);
  return name.length < NAME_LEAST ? 'Session' : name;
}

/** Older servers only take a second `create` for the same room with the same two passwords. */
const passwordOf = (secret: string, room: Room, role: string): string =>
  createHmac('sha256', secret).update(`${role}:${room.id}`).digest('hex').slice(0, 32);

const roomAsked = (secret: string, room: Room): Record<string, string> => ({
  meetingID: room.id,
  name: nameOf(room.name),
  attendeePW: passwordOf(secret, room, 'viewer'),
  moderatorPW: passwordOf(secret, room, 'moderator'),
  duration: String(Math.max(1, Math.ceil((room.closesAt.getTime() - Date.now()) / MINUTE))),
  // No recording, and no button that starts one.
  record: 'false',
  autoStartRecording: 'false',
  allowStartStopRecording: 'false',
});

/** https://docs.bigbluebutton.org/development/api/. Roles by name need version 2.4 or later. */
export const bigBlueButton: MeetingProvider = {
  async check(server) {
    await ask(server, 'isMeetingRunning', { meetingID: 'lms-check' });
  },
  async open(server, room) {
    const made = await ask(server, 'create', roomAsked(server.secret, room));
    const createTime = made.get('createTime');
    return ({ name, moderates }: Guest) =>
      callOf(server, 'join', {
        meetingID: room.id,
        fullName: name,
        role: moderates ? 'MODERATOR' : 'VIEWER',
        // An address that somebody kept does not open a room that is made later.
        ...(createTime && { createTime }),
      });
  },
};
