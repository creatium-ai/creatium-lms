import { sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { isHeldOpen, openOrganisation } from '../company-access.js';
import type { Database } from '../sign-in.js';
import { isPast, newJoinCode, sameRule, sameTime, type JoinCodeRule } from './join-code.js';
import { notDeletedIn } from './not-deleted.js';
import { rowsOf, timeText } from './raw.js';

interface CourseKey {
  courseId: string;
  organisationId: string;
}

export interface CatalogState {
  enabled: boolean;
  /** Only while people join with a code. */
  code?: JoinCodeRule & { text: string };
}

interface SettingRow {
  enabled: boolean;
  text: string | null;
  until: string | null;
  listed: boolean;
}

/** Read the course even if there is no settings row. The default is always private. */
export async function readCatalogSetting(
  db: Database,
  key: CourseKey,
): Promise<CatalogState | null> {
  const [course] = await rowsOf<SettingRow>(
    db,
    sql`
    select coalesce(s.enabled,false) as enabled, s.join_code as text,
      ${timeText(sql`s.join_code_until`)} as until, coalesce(s.join_code_listed,true) as listed
    from courses c
    left join course_catalog_settings s on s.course_id=c.id and s.organisation_id=c.organisation_id
    where c.id=${key.courseId} and c.organisation_id=${key.organisationId}
    and ${notDeletedIn('c')} and ${openOrganisation(sql`c.organisation_id`)}`,
  );
  if (!course) {
    return null;
  }
  const { enabled, text, until, listed } = course;
  return enabled || text === null
    ? { enabled }
    : { enabled, code: { text, until: until && new Date(until).toISOString(), listed } };
}

/** What is set now, with the course held so that nobody else changes it. */
async function holdCatalogSetting(tx: Transaction, key: CourseKey) {
  if (!(await isHeldOpen(tx, key.organisationId))) {
    return null;
  }
  const [course] = await rowsOf<{ id: string }>(
    tx,
    sql`
    select c.id from courses c where c.id=${key.courseId}
    and c.organisation_id=${key.organisationId} and ${notDeletedIn('c')} for no key update`,
  );
  return course ? readCatalogSetting(tx, key) : null;
}

interface Change {
  courseId: string;
  enabled: boolean;
  code?: JoinCodeRule;
  was: boolean;
  codeWas?: JoinCodeRule;
}

const isSame = (now: CatalogState, enabled: boolean, code?: JoinCodeRule): boolean =>
  now.enabled === enabled && sameRule(now.code, code);

/** Without a code there is nothing to keep of it, so turning it on again makes a new one. */
async function write(tx: Transaction, key: CourseKey, next: CatalogState): Promise<void> {
  const { text = null, until = null, listed = true } = next.code ?? {};
  await tx.execute(sql`insert into course_catalog_settings
      (course_id,organisation_id,enabled,join_code,join_code_until,join_code_listed)
    values (${key.courseId},${key.organisationId},${next.enabled},${text},
      ${until}::timestamptz,${listed})
    on conflict (course_id) do update set enabled=excluded.enabled, join_code=excluded.join_code,
      join_code_until=excluded.join_code_until, join_code_listed=excluded.join_code_listed`);
}

/** Why the edit cannot be kept, if so. */
function refusal(before: CatalogState, edit: Change): 'changed_meanwhile' | 'past' | null {
  if (!isSame(before, edit.was, edit.codeWas)) {
    return 'changed_meanwhile';
  }
  // A last day that was there already may stay while something else changes.
  const until = edit.code?.until ?? null;
  return isPast(until) && !sameTime(before.code?.until, until) ? 'past' : null;
}

function edited(before: CatalogState, { enabled, code }: Change): CatalogState {
  const text = before.code?.text ?? newJoinCode();
  return code ? { enabled, code: { until: code.until, listed: code.listed, text } } : { enabled };
}

/** Turning off discovery leaves earlier enrollments alone. */
export function saveCatalogSetting(db: Database, actor: AuditActor, edit: Change) {
  return db.transaction(async (tx) => {
    const key = { courseId: edit.courseId, organisationId: actor.organisationId };
    const before = await holdCatalogSetting(tx, key);
    if (!before || isSame(before, edit.enabled, edit.code)) {
      return before;
    }
    const refused = refusal(before, edit);
    if (refused) {
      return refused;
    }
    const next = edited(before, edit);
    await write(tx, key, next);
    // Only that it is another code now. The code itself is for those who manage the course.
    const isNew = next.code !== undefined && before.code === undefined;
    await recordAudit(tx, actor, {
      action: 'course.updated',
      targetId: key.courseId,
      details: { changed: isNew ? ['catalog', 'joinCode'] : ['catalog'] },
    });
    return next;
  });
}

interface CodeSeen {
  courseId: string;
  was: string;
}

/** The code people had stops at once. Who joined with it stays. */
export function renewJoinCode(db: Database, actor: AuditActor, edit: CodeSeen) {
  return db.transaction(async (tx) => {
    const key = { courseId: edit.courseId, organisationId: actor.organisationId };
    const before = await holdCatalogSetting(tx, key);
    if (!before) {
      return null;
    }
    if (before.code?.text !== edit.was) {
      return 'changed_meanwhile' as const;
    }
    // A new code is there to be used, so a last day that is over does not stop it.
    const until = isPast(before.code.until) ? null : before.code.until;
    const next = { ...before, code: { ...before.code, until, text: newJoinCode() } };
    await write(tx, key, next);
    await recordAudit(tx, actor, {
      action: 'course.updated',
      targetId: key.courseId,
      details: { changed: ['joinCode'] },
    });
    return next;
  });
}
