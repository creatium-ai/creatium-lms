import { createHash } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { DomainJoinChanges, DomainJoinSettings } from '@open-lms/contracts';
import {
  getDomainJoinSettings,
  updateDomainJoinSettings,
  type Database,
  type PeopleActor,
} from '@open-lms/db';
import { approvedDomains } from '../domain-join/domains.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { attemptCap, MOST_STRANGERS, type AttemptCap } from '../invites/attempts.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const access = 'platform.manage';
const policy = peoplePolicy(access);
const path = '/admin/domain-join';
const response = DomainJoinSettings;
const unavailable = () => new ApiError('conflict', 'Joining by work email is unavailable.');
const stale = () => new ApiError('conflict', 'The settings changed. Reload and try again.');

interface Setup {
  db: () => Database;
  available: () => Promise<boolean>;
  lookups: AttemptCap;
}

// Public by design. Only someone who controls this exact DNS name can publish it there.
function proofOf(organisationId: string): string {
  const digest = createHash('sha256')
    .update('lms-join:' + organisationId)
    .digest('hex');
  return 'lms-join=' + digest;
}

async function checkDns(setup: Setup, organisationId: string, domains: string[]) {
  if (domains.length === 0) {
    return;
  }
  if (!setup.lookups.take(organisationId)) {
    throw new ApiError(
      'too_many_requests',
      'Too many DNS checks. Try again in a minute.',
      undefined,
      {
        retryAfterMs: setup.lookups.waitMs(organisationId),
      },
    );
  }
  const resolver = new Resolver({ timeout: 2500, tries: 1 });
  const proof = proofOf(organisationId);
  const matches = await Promise.all(
    domains.map(async (domain) => {
      const records = await resolver.resolveTxt('_lms-join.' + domain).catch(() => []);
      return records.some((parts) => parts.join('') === proof);
    }),
  );
  if (matches.includes(false)) {
    const message = 'Check the DNS TXT record for each domain and try again.';
    throw new ApiError('validation_failed', message, [{ path: 'body.dns', message }]);
  }
}

async function read({ db, available }: Setup, organisationId: string): Promise<DomainJoinSettings> {
  const { canJoin, ...settings } = await getDomainJoinSettings(db(), organisationId);
  const ready = canJoin && (await available().catch(() => false));
  return { ...settings, proof: proofOf(organisationId), available: ready };
}

async function save(setup: Setup, actor: PeopleActor, input: DomainJoinChanges) {
  const { organisationId } = actor;
  const before = await read(setup, organisationId);
  if (before.version !== input.version) {
    throw stale();
  }
  const domains = approvedDomains(input.domains);
  const added = domains.filter((domain) => !before.domains.includes(domain));
  if (!before.available && (input.enabled || added.length)) {
    throw unavailable();
  }
  // DNS can be slow. Do it before the transaction, then check the same revision under lock.
  const reenable = input.enabled && !before.enabled;
  await checkDns(setup, organisationId, reenable ? domains : added);
  const result = await updateDomainJoinSettings(setup.db(), actor, policy, { ...input, domains });
  return answer(result, before);
}

function answer(
  result: Awaited<ReturnType<typeof updateDomainJoinSettings>>,
  before: DomainJoinSettings,
): DomainJoinSettings {
  switch (result.status) {
    case 'conflict':
      throw stale();
    case 'not_allowed':
      throw refusalOf('not_allowed');
    case 'unavailable':
      throw unavailable();
    case 'taken': {
      const message = 'A domain on this list is already in use.';
      throw new ApiError('conflict', message, [{ path: 'body.domains', message }]);
    }
    case 'updated': {
      const { canJoin, ...settings } = result.settings;
      return { ...settings, proof: before.proof, available: canJoin && before.available };
    }
  }
}

export function registerDomainJoinSettings(
  api: Api,
  db: () => Database,
  available: () => Promise<boolean>,
) {
  const lookups = attemptCap({ most: 10, windowMs: 60_000, keys: MOST_STRANGERS });
  const setup = { db, available, lookups };
  api.route({
    method: 'get',
    path,
    access,
    response,
    handler: ({ principal }) => read(setup, principal.organisationId),
  });
  api.route({
    method: 'patch',
    path,
    access,
    response,
    body: DomainJoinChanges,
    errors: ['conflict', 'move_finishing', 'move_waiting', 'too_many_requests'],
    handler: ({ principal, requestId, body }) => save(setup, actorOf(principal, requestId), body),
  });
}
