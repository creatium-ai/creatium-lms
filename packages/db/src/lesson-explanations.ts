import { eq } from 'drizzle-orm';
import { recordAudit } from './audit.js';
import { holdOpenCompany } from './company-access.js';
import { openScene } from './people/change.js';
import { type PeopleActor, type PeoplePolicy } from './people/types.js';
import { organisations } from './schema.js';
import { type Database } from './sign-in.js';

/** Whether learners may have a written lesson explained. Off until an admin turns it on. */
export async function lessonsAreExplained(db: Database, organisationId: string): Promise<boolean> {
  const [row] = await db
    .select({ on: organisations.lessonExplanations })
    .from(organisations)
    .where(eq(organisations.id, organisationId));
  return row?.on ?? false;
}

export function setLessonsExplained(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  on: boolean,
): Promise<'saved' | 'not_allowed'> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    await holdOpenCompany(tx, organisationId, 'no key update');
    if ((await lessonsAreExplained(tx, organisationId)) === on) {
      return 'saved';
    }
    await tx
      .update(organisations)
      .set({ lessonExplanations: on })
      .where(eq(organisations.id, organisationId));
    await recordAudit(tx, actor, {
      action: 'ai_provider.lesson_explanations_set',
      targetId: organisationId,
      details: { explanations: on ? 'on' : 'off' },
    });
    return 'saved';
  });
}
