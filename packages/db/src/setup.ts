import { eq } from 'drizzle-orm';
import { SETUP_FIELDS } from './audit-organisation.js';
import { recordAudit, type Transaction } from './audit.js';
import { openScene, roleNames } from './people/change.js';
import { readRolesAlone } from './people/holders.js';
import { type PeopleActor, type PeoplePolicy } from './people/types.js';
import { organisations, organisationSetups as setups } from './schema.js';
import { requireSeen } from './seen-name.js';
import { type Database } from './sign-in.js';

type Row = typeof setups.$inferSelect;
type Choices = { [K in 'signIn' | 'people' | 'content']: NonNullable<Row[K]> };

interface Answers {
  name: string;
  /** Left out, saved choices stay as they are. */
  choices?: Choices;
  /** False only renames, and leaves unfinished setup open. */
  finish?: false;
  /** The name this one replaces, as the sender last read it. */
  previousName?: string;
  version: number;
}

export interface SetupRecord {
  name: string;
  slug: string | null;
  choices: Choices | null;
  completedAt: Date | null;
  version: number;
}

export async function getSetup(db: Database, organisationId: string): Promise<SetupRecord> {
  const [row] = await db
    .select({ name: organisations.name, slug: organisations.slug, setup: setups })
    .from(organisations)
    .leftJoin(setups, eq(setups.organisationId, organisations.id))
    .where(eq(organisations.id, organisationId));
  const { name, slug, setup } = row;
  const { signIn, people, content } = setup ?? {};
  return {
    name,
    slug,
    choices: signIn && people && content ? { signIn, people, content } : null,
    completedAt: setup?.completedAt ?? null,
    version: setup?.version ?? 0,
  };
}

/** The name and the choices that were sent and are not what is saved. */
const changedFields = (current: SetupRecord, { name, choices }: Answers) =>
  SETUP_FIELDS.filter((field) =>
    field === 'name'
      ? name !== current.name
      : choices !== undefined && choices[field] !== current.choices?.[field],
  );

/** Somebody else saved since the sender read it. */
const isStale = (current: SetupRecord, { version, previousName = current.name }: Answers) =>
  version !== current.version || previousName !== current.name;

async function finish(
  tx: Transaction,
  organisationId: string,
  current: SetupRecord,
  choices: Choices | undefined,
): Promise<SetupRecord> {
  const next = { ...choices, version: current.version + 1 };
  const [saved] = await tx
    .insert(setups)
    .values({ organisationId, ...next })
    .onConflictDoUpdate({ target: setups.organisationId, set: next })
    .returning();
  return {
    ...current,
    choices: choices ?? current.choices,
    completedAt: saved.completedAt,
    version: saved.version,
  };
}

async function save(tx: Transaction, actor: PeopleActor, current: SetupRecord, answers: Answers) {
  const { name, choices } = answers;
  const targetId = actor.organisationId;
  const changed = changedFields(current, answers);
  const finished = current.completedAt !== null;
  const finishes = !finished && answers.finish !== false;
  if (changed.length === 0 && !finishes) {
    return current;
  }
  requireSeen('name', name, current.name);
  if (name !== current.name) {
    await tx.update(organisations).set({ name }).where(eq(organisations.id, targetId));
  }
  const renamed = { ...current, name };
  const result = finished || finishes ? await finish(tx, targetId, renamed, choices) : renamed;
  await recordAudit(
    tx,
    actor,
    finishes || choices
      ? { action: 'organisation.setup_completed', targetId, details: { changed } }
      : { action: 'organisation.renamed', targetId, details: {} },
  );
  return result;
}

/**
 * Renames the organisation, keeps the choices that were sent, and finishes setup unless told not
 * to. Until setup is finished there is no version to count, so a rename leaves it at 0, and only
 * the name before it tells whether the sender saw the newest one.
 */
export function completeSetup(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  answers: Answers,
): Promise<SetupRecord | 'not_allowed' | 'conflict'> {
  return db.transaction(async (tx) => {
    const scene = await openScene(tx, actor, policy);
    // This locks the organisation even on the first save, and catches withdrawn group grants.
    if (!scene || !policy.mayAct(roleNames(await readRolesAlone(tx, scene.me)))) {
      return 'not_allowed';
    }
    const current = await getSetup(tx, actor.organisationId);
    return isStale(current, answers) ? 'conflict' : save(tx, actor, current, answers);
  });
}
