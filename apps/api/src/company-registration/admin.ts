import {
  REGISTRATION_LIMITS,
  type ApproveJoinResponse,
  type CompanyRegistration,
  type CompanyRegistrationBody,
  type WaitingToJoinList,
} from '@open-lms/contracts';
import {
  declineJoinRequest,
  domainOf,
  endJoinRequest,
  findWaiting,
  haveOwnSignIn,
  listWaiting,
  readRegistration,
  saveRegistration,
  type Database,
  type PeopleActor,
  type Registration,
  type RegistrationRefusal,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type InviteDeps } from '../invites/send.js';
import { inviteMany, type Asker } from '../invites/service.js';
import { peoplePolicy } from '../people/policy.js';
import { canTakePeople, type Registering } from './setup.js';

const SETTINGS = peoplePolicy('platform.manage');
const PEOPLE = peoplePolicy('people.manage');

const conflict = (message: string, path?: string) => (): ApiError =>
  new ApiError('conflict', message, path === undefined ? undefined : [{ path, message }]);
const notAllowed = (): ApiError => new ApiError('forbidden', 'You are not allowed to do this');

const REFUSALS: Record<RegistrationRefusal | 'not_set_up', () => ApiError> = {
  not_allowed: notAllowed,
  changed: conflict('Someone else changed this, so nothing was saved', 'body.revision'),
  own_sign_in: conflict('Your people come in through your own sign-in service', 'blocked'),
  not_set_up: conflict('This needs email and company addresses', 'blocked'),
  busy: conflict('Someone else is changing this right now. Try again.'),
};

const noSuchRequest = (): ApiError =>
  new ApiError('not_found', 'Nobody is waiting here any more. Someone else may have answered.');

const canBeOn = (registering: Registering | undefined): boolean =>
  registering !== undefined && canTakePeople(registering.setup);

type Admin = Pick<Principal, 'organisationId' | 'email'>;

async function shown(
  db: Database,
  registering: Registering | undefined,
  { organisationId, email }: Admin,
  saved: Registration,
): Promise<CompanyRegistration> {
  const settings = { ...saved, ownDomain: domainOf(email) };
  if (!canBeOn(registering)) {
    return { ...settings, blocked: 'not_set_up' };
  }
  const ownSignIn = await haveOwnSignIn(db, [organisationId]);
  return { ...settings, blocked: ownSignIn ? 'own_sign_in' : null };
}

export const registrationOf = async (
  db: Database,
  registering: Registering | undefined,
  admin: Admin,
): Promise<CompanyRegistration> =>
  shown(db, registering, admin, await readRegistration(db, admin.organisationId));

export async function changeRegistration(
  db: Database,
  registering: Registering | undefined,
  { principal, actor }: Asker,
  body: CompanyRegistrationBody,
): Promise<CompanyRegistration> {
  // Turning it off works whatever became of the setup.
  if (body.enabled && !canBeOn(registering)) {
    throw REFUSALS.not_set_up();
  }
  const wanted = { ...body, domains: [...new Set(body.domains)] };
  const outcome = await saveRegistration(db, actor, SETTINGS, wanted);
  if (!outcome.ok) {
    throw REFUSALS[outcome.refused]();
  }
  return shown(db, registering, principal, outcome.registration);
}

export async function waitingToJoin(
  db: Database,
  organisationId: string,
): Promise<WaitingToJoinList> {
  const { items, total } = await listWaiting(db, organisationId, REGISTRATION_LIMITS.shown);
  return { items: items.map((one) => ({ ...one, askedAt: one.askedAt.toISOString() })), total };
}

/** A yes is an ordinary invite from this admin: same checks, same mail, and no role. */
export async function approveJoin(
  deps: InviteDeps,
  asker: Asker,
  id: string,
): Promise<ApproveJoinResponse> {
  const { organisationId } = asker.actor;
  const waiting = await findWaiting(deps.db, organisationId, id);
  if (!waiting) {
    throw noSuchRequest();
  }
  const { results } = await inviteMany(deps, asker, { emails: [waiting.email] });
  await endJoinRequest(deps.db, organisationId, id);
  return { mail: results[0]?.mail ?? null };
}

export async function declineJoin(db: Database, actor: PeopleActor, id: string): Promise<null> {
  const outcome = await declineJoinRequest(db, actor, PEOPLE, id);
  if (outcome !== 'declined') {
    throw outcome === 'not_allowed' ? notAllowed() : noSuchRequest();
  }
  return null;
}
