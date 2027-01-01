import { and, eq, isNull } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { type CompanyPolicyPart } from '../audit-company-policies.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { inSmallLetters, sameId } from '../same-id.js';
import { companyPolicies, companyPolicyVersions } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changingPolicies, refused } from './hold.js';
import { columnsOf, partsChanged } from './parts.js';
import { findCompanyPolicy } from './read.js';
import { isSaved } from './sent-again.js';
import {
  type CompanyPolicyChanges,
  type CompanyPolicyOutcome,
  type CompanyPolicyRow,
  type NewCompanyPolicy,
} from './types.js';

interface Published {
  id: string;
  version: number;
  acceptAgain: boolean;
}

/** Keeps the words as people read them from now on. */
async function keepVersion(
  tx: Transaction,
  actor: PeopleActor,
  { title, content }: NewCompanyPolicy,
  { id, version, acceptAgain }: Published,
): Promise<void> {
  await tx.insert(companyPolicyVersions).values({
    policyId: id,
    version,
    organisationId: actor.organisationId,
    title,
    ...columnsOf(content),
  });
  await recordAudit(tx, actor, {
    action: 'company_policy.published',
    targetId: id,
    details: { policyVersion: String(version), acceptAgain: acceptAgain ? 'yes' : 'no' },
  });
}

async function saved(tx: Transaction, organisationId: string, id: string) {
  const policy = await findCompanyPolicy(tx, organisationId, id);
  return policy ? ({ ok: true, policy } as const) : refused('not_found');
}

interface Next {
  publishes: boolean;
  acceptAgain: boolean;
}

interface Change {
  before: CompanyPolicyRow;
  given: NewCompanyPolicy;
  next: Next;
}

/** The policy as it is from now on, with a new version when it has other words. */
async function keepChange(
  tx: Transaction,
  actor: PeopleActor,
  { before, given, next }: Change,
): Promise<CompanyPolicyOutcome> {
  const { organisationId } = actor;
  const { id } = before;
  const version = before.version + (next.publishes ? 1 : 0);
  await tx
    .update(companyPolicies)
    .set({
      title: given.title,
      ...columnsOf(given.content),
      mustAccept: given.mustAccept,
      version,
      ...(next.publishes && next.acceptAgain && { acceptFrom: version }),
      revision: before.revision + 1,
    })
    .where(and(eq(companyPolicies.id, id), eq(companyPolicies.organisationId, organisationId)));
  if (next.publishes) {
    await keepVersion(tx, actor, given, { id, version, acceptAgain: next.acceptAgain });
  }
  return saved(tx, organisationId, id);
}

/**
 * The answer to a policy that was made already with this key. Its first answer was lost, so the same
 * words are fine, and a draft is published when that is asked for now.
 */
async function sentAgain(
  tx: Transaction,
  actor: PeopleActor,
  made: CompanyPolicyRow,
  given: NewCompanyPolicy,
): Promise<CompanyPolicyOutcome> {
  const publishes = given.publish && made.version === 0;
  const isOther = made.revision > 0 ? publishes : partsChanged(made, given).length > 0;
  if (isOther) {
    return refused('made_otherwise');
  }
  return publishes
    ? keepChange(tx, actor, { before: made, given, next: { publishes, acceptAgain: true } })
    : { ok: true, policy: made };
}

/** Makes a policy. With the same `key`, asking again answers with the one already made. */
export const createCompanyPolicy = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { key, limit, ...given }: NewCompanyPolicy & { key: string; limit: number },
): Promise<CompanyPolicyOutcome> =>
  changingPolicies(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const id = sameId('company-policy', organisationId, actor.id, inSmallLetters(key));
    const made = await findCompanyPolicy(tx, organisationId, id);
    if (made) {
      return sentAgain(tx, actor, made, given);
    }
    const count = await tx.$count(
      companyPolicies,
      and(eq(companyPolicies.organisationId, organisationId), isNull(companyPolicies.stoppedAt)),
    );
    if (count >= limit) {
      return refused('too_many');
    }
    const version = given.publish ? 1 : 0;
    const { title, content, mustAccept } = given;
    await tx.insert(companyPolicies).values({
      id,
      organisationId,
      title,
      ...columnsOf(content),
      mustAccept,
      version,
      acceptFrom: version,
    });
    await recordAudit(tx, actor, { action: 'company_policy.created', targetId: id, details: {} });
    if (given.publish) {
      await keepVersion(tx, actor, given, { id, version, acceptAgain: true });
    }
    return saved(tx, organisationId, id);
  });

/** Whether a save is a new version, and whether people have to accept that one. */
function nextVersion(
  { version }: { version: number },
  changed: readonly CompanyPolicyPart[],
  { publish, mustAccept, acceptAgain }: CompanyPolicyChanges,
): Next | undefined {
  if (version === 0) {
    return { publishes: publish, acceptAgain: true };
  }
  if (!changed.some((part) => part !== 'mustAccept')) {
    return { publishes: false, acceptAgain: false };
  }
  // Nobody is asked now. Should they be one day, they are asked about these words.
  const again = acceptAgain ?? (mustAccept ? undefined : true);
  return again === undefined ? undefined : { publishes: true, acceptAgain: again };
}

/**
 * Changes a policy as its sender saw it. New words of a published one are a new version. What
 * people accepted before stays as it is. Asking for what is there already is no change.
 */
export const changeCompanyPolicy = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { id, ...given }: CompanyPolicyChanges & { id: string },
): Promise<CompanyPolicyOutcome> =>
  changingPolicies(db, actor, policy, async (tx) => {
    const before = await findCompanyPolicy(tx, actor.organisationId, id);
    if (!before) {
      return refused('not_found');
    }
    if (before.stoppedAt) {
      return refused('stopped');
    }
    if (before.revision !== given.revision) {
      const isDone = await isSaved(tx, actor.organisationId, before, given);
      return isDone ? { ok: true, policy: before } : refused('changed');
    }
    const changed = partsChanged(before, given);
    const next = nextVersion(before, changed, given);
    if (!next) {
      return refused('say_accept_again');
    }
    if (changed.length === 0 && !next.publishes) {
      return { ok: true, policy: before };
    }
    if (changed.length > 0) {
      const details = { changed };
      await recordAudit(tx, actor, { action: 'company_policy.changed', targetId: id, details });
    }
    // Plain text stays as it is until somebody writes other words.
    const content = changed.includes('content') ? given.content : before.content;
    return keepChange(tx, actor, { before, given: { ...given, content }, next });
  });
