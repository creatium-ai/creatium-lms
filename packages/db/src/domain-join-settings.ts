import { and, eq, inArray } from 'drizzle-orm';
import { recordAudit, type Transaction } from './audit.js';
import { holdOpenCompany, requireNoMoveFinishing } from './company-access.js';
import { openScene } from './people/change.js';
import { type PeopleActor, type PeoplePolicy } from './people/types.js';
import {
  domainJoinDomains as claims,
  domainJoinSettings as settings,
  organisations,
} from './schema.js';
import { type Database } from './sign-in.js';
import { hasSignInService } from './sign-in-services.js';

interface Input {
  version: number;
  enabled: boolean;
  domains: string[];
}

interface Preferences extends Input {
  canJoin: boolean;
}

type Change =
  | { status: 'updated'; settings: Preferences }
  | { status: 'conflict' | 'not_allowed' | 'taken' | 'unavailable' };

/** Read the switch, revision and list together. A list from another revision must never skip proof. */
export async function getDomainJoinSettings(
  db: Database,
  organisationId: string,
): Promise<Preferences> {
  const rows = await db
    .select({
      slug: organisations.slug,
      closedAt: organisations.closedAt,
      enabled: settings.enabled,
      version: settings.version,
      domain: claims.domain,
    })
    .from(organisations)
    .leftJoin(settings, eq(settings.organisationId, organisations.id))
    .leftJoin(claims, eq(claims.organisationId, organisations.id))
    .where(eq(organisations.id, organisationId));
  const company = rows[0];
  const local =
    !!company?.slug && !company.closedAt && !(await hasSignInService(db, organisationId));
  return {
    enabled: company?.enabled ?? false,
    version: company?.version ?? 0,
    domains: rows.flatMap(({ domain }) => (domain ? [domain] : [])).sort(),
    canJoin: local,
  };
}

class Taken extends Error {}

/** Claim in one order across companies. A collision rolls back the entire list, including removals. */
async function replaceClaims(
  tx: Transaction,
  organisationId: string,
  add: string[],
  remove: string[],
) {
  if (add.length) {
    const inserted = await tx
      .insert(claims)
      .values(add.sort().map((domain) => ({ domain, organisationId })))
      .onConflictDoNothing()
      .returning({ domain: claims.domain });
    if (inserted.length !== add.length) {
      throw new Taken();
    }
  }
  if (remove.length) {
    await tx
      .delete(claims)
      .where(and(eq(claims.organisationId, organisationId), inArray(claims.domain, remove)));
  }
}

async function save(tx: Transaction, actor: PeopleActor, input: Input): Promise<Change> {
  const { organisationId } = actor;
  const { enabled, domains } = input;
  const before = await getDomainJoinSettings(tx, organisationId);
  if (input.version !== before.version) {
    return { status: 'conflict' };
  }
  const add = domains.filter((name) => !before.domains.includes(name));
  const remove = before.domains.filter((name) => !domains.includes(name));
  if ((enabled || add.length) && !before.canJoin) {
    return { status: 'unavailable' };
  }
  if (enabled === before.enabled && !add.length && !remove.length) {
    return { status: 'updated', settings: before };
  }
  const next = { enabled, version: input.version + 1 };
  await tx
    .insert(settings)
    .values({ organisationId, ...next })
    .onConflictDoUpdate({ target: settings.organisationId, set: next });
  await replaceClaims(tx, organisationId, add, remove);
  await recordAudit(tx, actor, {
    action: 'organisation.domain_join_changed',
    targetId: organisationId,
    details: { enabled: enabled ? 'yes' : 'no', domains: String(domains.length) },
  });
  return { status: 'updated', settings: { ...before, ...next, domains: [...domains].sort() } };
}

export async function updateDomainJoinSettings(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  input: Input,
): Promise<Change> {
  try {
    return await db.transaction(async (tx): Promise<Change> => {
      // Match the order for adding people and sending invites. Both lock the admin first.
      if (!(await openScene(tx, actor, policy))) {
        return { status: 'not_allowed' };
      }
      await holdOpenCompany(tx, actor.organisationId, 'no key update');
      await requireNoMoveFinishing(tx, actor.organisationId);
      return save(tx, actor, input);
    });
  } catch (error) {
    if (error instanceof Taken) {
      return { status: 'taken' };
    }
    throw error;
  }
}
