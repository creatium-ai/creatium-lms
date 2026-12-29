import { createHash, randomBytes } from 'node:crypto';
import {
  type PersonalProvider,
  type ProviderApp,
  type RecordConnector,
  type TokenRenewed,
} from '@open-lms/connectors';
import {
  findApp,
  finishSignIn,
  resealApp,
  startSignIn,
  takeSignIn,
  type ConnectorProblem,
  type Database,
  type SignInOwner,
} from '@open-lms/db';
import { type Connectors } from './settings.js';

const FINISH_MS = 25_000;
export const REVOKE_MS = 5000;
// An admin waits for this one.
const ASK_ABOUT_APP_MS = 8000;

const randomWord = (): string => randomBytes(32).toString('base64url');
const sha256 = (text: string) => createHash('sha256').update(text);

export const personalProvider = (
  { personal }: Connectors,
  id: string,
): PersonalProvider | undefined => personal?.providers.find((provider) => provider.id === id);

interface UsedApp {
  app: ProviderApp;
  /** Kept with what is made through it. Null for the organisation's own app. */
  readyMadeClientId: string | null;
}

/**
 * The app an organisation uses at a provider: its own when it saved one, else the ready-made one it
 * turned on. Undefined when it did neither, or when that app cannot be used now.
 */
async function appFor(
  db: Database,
  { box, personal }: Connectors,
  organisationId: string,
  provider: string,
): Promise<UsedApp | undefined> {
  const saved = await findApp(db, organisationId, provider);
  if (!saved) {
    return undefined;
  }
  if (saved.clientId === null) {
    const app = personal?.readyMade?.get(provider);
    return app && { app, readyMadeClientId: app.clientId };
  }
  const owner = { organisationId, provider, use: 'app' } as const;
  const clientSecret = box.open(saved, owner);
  if (clientSecret === undefined) {
    return undefined;
  }
  if (box.isOld(saved)) {
    await resealApp(db, organisationId, saved, box.seal(clientSecret, owner));
  }
  return { app: { clientId: saved.clientId, clientSecret }, readyMadeClientId: null };
}

/**
 * Whether a provider clearly does not know an app, asked before it is used. One that cannot be
 * reached, or that does not say, never stands in the way: the first sign-in tells.
 */
export async function isUnknownApp(
  { personal }: Connectors,
  provider: PersonalProvider,
  app: ProviderApp,
): Promise<boolean> {
  const signal = AbortSignal.timeout(ASK_ABOUT_APP_MS);
  return personal ? provider.refusesApp(app, personal.returnUrl, signal).catch(() => false) : false;
}

interface AccountOf {
  organisationId: string;
  provider: string;
  /** The ready-made app the account was connected through, if it was one. */
  readyMadeClientId: string | null;
}

/** One person's account, ready to read with the token they gave. */
export async function openOwn(
  db: Database,
  connectors: Connectors,
  { organisationId, provider: id, readyMadeClientId }: AccountOf,
  { token, renewed }: { token: string; renewed: TokenRenewed },
): Promise<RecordConnector | ConnectorProblem> {
  const provider = personalProvider(connectors, id);
  if (!provider) {
    return 'unavailable';
  }
  const used = await appFor(db, connectors, organisationId, id);
  if (!used) {
    return 'app_refused';
  }
  // A token is never shown to another app than the one it was made through.
  return used.readyMadeClientId === readyMadeClientId
    ? provider.open(used.app, token, renewed)
    : 'key_refused';
}

// Sealed with the verifier, so that a sign-in is only finished with the app it began with.
const startOf = (verifier: string, { clientId }: ProviderApp): string => `${verifier} ${clientId}`;

/** The verifier, or undefined when the sign-in began with another app. */
function verifierOf(start: string | undefined, app?: ProviderApp): string | undefined {
  const verifier = start?.split(' ', 1)[0];
  return app && verifier && start === startOf(verifier, app) ? verifier : undefined;
}

/** The address a person signs in at, or undefined when their organisation has no usable app. */
export async function beginSignIn(
  db: Database,
  connectors: Connectors,
  person: SignInOwner,
  { provider, coachesMayUse }: { provider: PersonalProvider; coachesMayUse: boolean },
): Promise<string | undefined> {
  const used = await appFor(db, connectors, person.organisationId, provider.id);
  if (!used || !connectors.personal) {
    return undefined;
  }
  const { app, readyMadeClientId } = used;
  const state = randomWord();
  const verifier = randomWord();
  const sealed = connectors.box.seal(startOf(verifier, app), {
    ...person,
    provider: provider.id,
    use: 'sign_in',
  });
  const stateHash = sha256(state).digest('hex');
  await startSignIn(db, person, {
    provider: provider.id,
    stateHash,
    coachesMayUse,
    readyMadeClientId,
    ...sealed,
  });
  return provider.signInUrl({
    clientId: app.clientId,
    returnUrl: connectors.personal.returnUrl,
    state,
    challenge: sha256(verifier).digest('base64url'),
  });
}

export interface Finished {
  provider: PersonalProvider;
  /** They were told that coaches may use what is read, and went on. */
  coachesMayUse: boolean;
  beganAt: Date;
  finishId: string;
  readyMadeClientId: string | null;
  /** The organisation's own app the token is made through. Null for the ready-made one. */
  ownClientId: string | null;
  /** Throws `ConnectorError` when the provider does not give a token that can read. */
  token: () => Promise<string>;
}

/** The sign-in a person came back from; undefined when it is not theirs, too old or used. */
export async function resumeSignIn(
  db: Database,
  connectors: Connectors,
  person: SignInOwner,
  { state, code }: { state: string; code: string },
): Promise<Finished | undefined> {
  const finishId = randomBytes(32).toString('hex');
  const taken = await takeSignIn(db, person, sha256(state).digest('hex'), finishId);
  const provider = taken && personalProvider(connectors, taken.provider);
  if (!provider || !connectors.personal) {
    if (taken) {
      await finishSignIn(db, person, finishId);
    }
    return undefined;
  }
  const owner = { ...person, provider: provider.id, use: 'sign_in' } as const;
  const used = await appFor(db, connectors, person.organisationId, provider.id);
  const verifier = verifierOf(connectors.box.open(taken, owner), used?.app);
  const { readyMadeClientId, coachesMayUse, beganAt } = taken;
  if (!verifier || !used || used.readyMadeClientId !== readyMadeClientId) {
    await finishSignIn(db, person, finishId);
    return undefined;
  }
  const { app } = used;
  const { returnUrl } = connectors.personal;
  const token = async () => {
    const signal = AbortSignal.timeout(FINISH_MS);
    let lasting = await provider.finish(app, { code, verifier, returnUrl }, signal);
    const renewed: TokenRenewed = async (next) => {
      lasting = next;
    };
    await provider.open(app, lasting, renewed).check(signal);
    return lasting;
  };
  const ownClientId = readyMadeClientId === null ? app.clientId : null;
  return { provider, coachesMayUse, beganAt, readyMadeClientId, ownClientId, finishId, token };
}

/**
 * Asks the provider to forget a token. Ours is deleted already, so a failure changes nothing. One of
 * a ready-made app is only deleted here: some providers forget the whole app for that account, which
 * would also disconnect it wherever else on this server it is connected.
 */
export async function forgetToken(
  db: Database,
  connectors: Connectors,
  { organisationId, provider: id, readyMadeClientId }: AccountOf,
  token: string | undefined,
  mayRevoke?: (token: string) => Promise<boolean>,
): Promise<boolean> {
  const provider = personalProvider(connectors, id);
  if (!provider || token === undefined || readyMadeClientId !== null) {
    return false;
  }
  const used = await appFor(db, connectors, organisationId, id);
  if (mayRevoke && !(await mayRevoke(token))) {
    return false;
  }
  return provider.revoke(token, AbortSignal.timeout(REVOKE_MS), used?.app).then(
    () => true,
    () => false,
  );
}
