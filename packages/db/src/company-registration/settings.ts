import { eq, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { type RegistrationPart } from '../audit-organisation.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { haveOwnSignIn } from '../google-accounts.js';
import { openScene, type Scene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { companyRegistrations as registrations } from '../schema.js';
import { type Database } from '../sign-in.js';
import { domainOf } from './domain.js';
import {
  NO_REGISTRATION,
  type Registration,
  type RegistrationOutcome,
  type RegistrationRefusal,
} from './types.js';

const no = (reason: RegistrationRefusal) => ({ ok: false, refused: reason }) as const;

export async function readRegistration(
  db: Database | Transaction,
  organisationId: string,
): Promise<Registration> {
  const [found] = await db
    .select({
      enabled: registrations.enabled,
      needsApproval: registrations.needsApproval,
      domains: registrations.domains,
      revision: registrations.revision,
    })
    .from(registrations)
    .where(eq(registrations.organisationId, organisationId));
  return found ?? NO_REGISTRATION;
}

const listed = (domains: readonly string[]): string => [...domains].sort().join(' ');

function partsChanged(from: Registration, to: Registration): RegistrationPart[] {
  const parts: RegistrationPart[] = [];
  if (from.enabled !== to.enabled) {
    parts.push('registration');
  }
  if (from.needsApproval !== to.needsApproval) {
    parts.push('approval');
  }
  if (listed(from.domains) !== listed(to.domains)) {
    parts.push('domains');
  }
  return parts;
}

/** An admin approves each person, unless every domain is the one of this admin's own address. */
const approvalKept = ({ me }: Scene, domains: readonly string[]): boolean =>
  domains.some((domain) => domain !== domainOf(me.row.email));

async function save(scene: Scene, asked: Registration) {
  const { tx, actor } = scene;
  const needsApproval = asked.needsApproval || approvalKept(scene, asked.domains);
  const wanted = { ...asked, needsApproval };
  const { organisationId } = actor;
  // One after the other, so that an older page is noticed also before there is a row.
  await tx.execute(sql`select pg_advisory_xact_lock(
    hashtextextended('company_registrations:' || ${organisationId}::uuid::text, 0))`);
  const now = await readRegistration(tx, organisationId);
  if (now.revision !== wanted.revision) {
    return no('changed');
  }
  if (wanted.enabled && (await haveOwnSignIn(tx, [organisationId]))) {
    return no('own_sign_in');
  }
  const changed = partsChanged(now, wanted);
  if (changed.length === 0) {
    return { ok: true, registration: now } as const;
  }
  const registration = { ...wanted, revision: now.revision + 1 };
  await tx
    .insert(registrations)
    .values({ organisationId, ...registration })
    .onConflictDoUpdate({ target: registrations.organisationId, set: registration });
  await recordAudit(tx, actor, {
    action: 'organisation.registration_changed',
    targetId: organisationId,
    details: { changed },
  });
  return { ok: true, registration } as const;
}

/** `revision` is the one the sender saw. A save from an older page changes nothing. */
export async function saveRegistration(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  wanted: Registration,
): Promise<RegistrationOutcome> {
  try {
    return await changeByHand(db, async (tx) => {
      const scene = await openScene(tx, actor, policy);
      return scene ? save(scene, wanted) : no('not_allowed');
    });
  } catch (err) {
    if (isBusy(err)) {
      return no('busy');
    }
    throw err;
  }
}
