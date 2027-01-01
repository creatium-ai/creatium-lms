import { googleDriveFiles, oneDriveFiles, type CloudFileSource } from '@open-lms/connectors';
import { CLOUD_FILE_STATE, HAND_IN_FILE_TYPES, LESSON_FILE_TYPES } from '@open-lms/contracts';
import {
  findSignIn,
  listApps,
  startSignIn,
  takeSignIn,
  type Database,
  type SignInOwner,
  type StartedSignIn,
} from '@open-lms/db';
import { appFor, randomWord, sha256, type UsedApp } from './personal.js';
import { type Connectors } from './settings.js';

const FINISH_MS = 25_000;
/** One sealed text holds the app it was made with too, so it is never used with another. */
const SPACE = ' ';

export type CloudSources = readonly CloudFileSource[];
const sourcesFor = (types: readonly string[]): CloudSources =>
  [googleDriveFiles, oneDriveFiles].map((make) => make(types));
export const LESSON_SOURCES = sourcesFor(LESSON_FILE_TYPES);
export const HAND_IN_SOURCES = sourcesFor(HAND_IN_FILE_TYPES);

/** Where files are picked from, and through which apps. */
export interface CloudPlaces {
  connectors: Connectors;
  sources: CloudSources;
}

const hashOf = (text: string): string => sha256(text).digest('hex');
const ownerOf = (person: SignInOwner, { id }: CloudFileSource) =>
  ({ ...person, provider: id, use: 'cloud_file' }) as const;

/** The places whose app the company has set up. */
export async function offeredSources(
  db: Database,
  { connectors: { personal }, sources }: CloudPlaces,
  organisationId: string,
): Promise<CloudFileSource[]> {
  const apps = personal ? await listApps(db, organisationId) : [];
  return sources.filter((source) => {
    const app = apps.find(({ provider }) => provider === source.provider);
    return app && (app.clientId !== null || personal?.readyMade?.has(source.provider));
  });
}

interface Secret {
  /** Found again by this; only its hash is kept. */
  word: string;
  /** What is sealed: the verifier of a sign-in, then the token it gave. */
  text: string;
  used: UsedApp;
}

/** One row for each person and place, so a new one takes the place of the last. */
function keep(
  db: Database,
  { box }: Connectors,
  person: SignInOwner,
  source: CloudFileSource,
  { word, text, used: { app, readyMadeClientId } }: Secret,
): Promise<void> {
  const sealed = box.seal(`${app.clientId}${SPACE}${text}`, ownerOf(person, source));
  const { id: provider } = source;
  const row = { provider, stateHash: hashOf(word), coachesMayUse: false, readyMadeClientId };
  return startSignIn(db, person, { ...row, ...sealed });
}

interface Opened {
  source: CloudFileSource;
  text: string;
  used: UsedApp;
}

/** What was kept, while the company still uses the app it was made with. */
async function reopen(
  db: Database,
  { connectors, sources }: CloudPlaces,
  person: SignInOwner,
  row: StartedSignIn | undefined,
): Promise<Opened | undefined> {
  const source = sources.find(({ id }) => id === row?.provider);
  if (!row || !source) {
    return undefined;
  }
  const used = await appFor(db, connectors, person.organisationId, source.provider);
  const start = `${used?.app.clientId}${SPACE}`;
  const sealed = connectors.box.open(row, ownerOf(person, source));
  const isSame = used?.readyMadeClientId === row.readyMadeClientId && sealed?.startsWith(start);
  return used && sealed && isSame ? { source, text: sealed.slice(start.length), used } : undefined;
}

/** Where the person signs in for one file. Undefined when their company has no usable app. */
export async function beginCloudSignIn(
  db: Database,
  { connectors, sources }: CloudPlaces,
  person: SignInOwner,
  provider: string,
): Promise<string | undefined> {
  const source = sources.find((one) => one.provider === provider);
  const used = source && (await appFor(db, connectors, person.organisationId, provider));
  if (!used || !connectors.personal) {
    return undefined;
  }
  const state = `${CLOUD_FILE_STATE}${randomWord()}`;
  const verifier = randomWord();
  await keep(db, connectors, person, source, { word: state, text: verifier, used });
  return source.signInUrl({
    clientId: used.app.clientId,
    returnUrl: connectors.personal.returnUrl,
    state,
    challenge: sha256(verifier).digest('base64url'),
  });
}

/**
 * Trades the answer of the provider for a token, and keeps that sealed for ten minutes at most.
 * Returns what stands for it. Undefined when the sign-in is not theirs, too old or used.
 */
export async function openCloudFiles(
  db: Database,
  places: CloudPlaces,
  person: SignInOwner,
  { state, code }: { state: string; code: string },
): Promise<string | undefined> {
  const { connectors } = places;
  // A sign-in to connect an account is left alone, and so is the word of an opened one.
  if (!state.startsWith(CLOUD_FILE_STATE) || !connectors.personal) {
    return undefined;
  }
  const taken = await takeSignIn(db, person, hashOf(state));
  const opened = await reopen(db, places, person, taken);
  if (!opened) {
    return undefined;
  }
  const { source, text: verifier, used } = opened;
  const answer = { code, verifier, returnUrl: connectors.personal.returnUrl };
  const text = await source.finish(used.app, answer, AbortSignal.timeout(FINISH_MS));
  const word = randomWord();
  await keep(db, connectors, person, source, { word, text, used });
  return word;
}

export interface CloudAccess {
  source: CloudFileSource;
  token: string;
}

type Read = (...of: Parameters<typeof findSignIn>) => Promise<StartedSignIn | undefined>;

async function accessOf(
  read: Read,
  db: Database,
  places: CloudPlaces,
  { person, ticket }: { person: SignInOwner; ticket: string },
): Promise<CloudAccess | undefined> {
  // The word of a sign-in that is not finished opens nothing: what it has is no token.
  if (ticket.startsWith(CLOUD_FILE_STATE)) {
    return undefined;
  }
  const row = await read(db, person, hashOf(ticket));
  const opened = await reopen(db, places, person, row);
  return opened && { source: opened.source, token: opened.text };
}

/** The place a ticket opens, for the person it was given to. The ticket goes on working. */
export const cloudAccess = (
  db: Database,
  places: CloudPlaces,
  person: SignInOwner,
  ticket: string,
): Promise<CloudAccess | undefined> => accessOf(findSignIn, db, places, { person, ticket });

/**
 * The same for the one copy a ticket is good for. What is kept of the sign-in is deleted in the
 * statement that reads it, so of two copies at once only one goes on, and nothing is left to clean
 * up after it, whatever comes of it.
 */
export const takeCloudAccess = (
  db: Database,
  places: CloudPlaces,
  person: SignInOwner,
  ticket: string,
): Promise<CloudAccess | undefined> => accessOf(takeSignIn, db, places, { person, ticket });

/** Forgets a pick that was left, by its ticket or by the `state` it began with. */
export async function closeCloudFiles(
  db: Database,
  person: SignInOwner,
  ticket: string,
): Promise<void> {
  await takeSignIn(db, person, hashOf(ticket));
}
