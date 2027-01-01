import { and, eq, inArray } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { type PeopleActor } from '../people/types.js';
import { calendarEvents } from '../schema.js';
import { type Database } from '../sign-in.js';
import { addAudience, holdAudience } from './audience.js';
import { changedParts } from './change.js';
import { changingEvents, refused } from './hold.js';
import { planOf, stepsOf, type Steps } from './import-plan.js';
import {
  type CalendarEventRefused,
  type EventAudience,
  type EventRights,
  type ImportedEvent,
  type ImportedFile,
  type ImportPlan,
} from './types.js';

const e = calendarEvents;
type Planned = { ok: true; plan: ImportPlan } | CalendarEventRefused;

const planned = (steps: Steps, limit: number): Planned =>
  steps.added.length > 0 && steps.coming > limit
    ? refused('too_many')
    : { ok: true, plan: planOf(steps) };

/** What a file would do. Nothing is changed. */
export async function checkCalendarImport(
  db: Database,
  organisationId: string,
  file: ImportedFile,
  limit: number,
): Promise<Planned> {
  return planned(await stepsOf(db, organisationId, file), limit);
}

const columnsOf = (event: ImportedEvent) => ({
  title: event.title,
  allDay: event.allDay,
  startsAt: event.startsAt,
  endsAt: event.endsAt,
  timeZone: event.timeZone,
  place: event.place,
  link: event.link,
  note: event.note,
  importHash: event.hash,
});

interface Place {
  tx: Transaction;
  actor: PeopleActor;
}

async function add({ tx, actor }: Place, added: Steps['added'], audience: EventAudience) {
  if (added.length === 0) {
    return;
  }
  const { organisationId } = actor;
  const forWhom = {
    audience: audience.kind,
    courseId: audience.kind === 'course' ? audience.courseId : null,
  };
  const made = await tx
    .insert(e)
    .values(
      added.map((event) => ({
        ...{ organisationId, ...columnsOf(event), ...forWhom },
        ...{ importUid: event.uid, importPart: event.part },
      })),
    )
    .returning({ id: e.id });
  const ids = made.map(({ id }) => id);
  await addAudience(tx, organisationId, ids, audience);
  const action = 'calendar_event.created' as const;
  await recordAudit(
    tx,
    actor,
    ids.map((targetId) => ({ action, targetId, details: {} })),
  );
}

/** Who it is for stays: that was chosen here, and the file knows nothing of it. */
async function change({ tx, actor }: Place, steps: Steps['changed']) {
  const { organisationId } = actor;
  for (const { now, next } of steps) {
    const changed = changedParts(now, next);
    // Somebody had made the same change by hand: only what the file said is new.
    const isNew = changed.length > 0;
    await tx
      .update(e)
      .set({ ...columnsOf(next), revision: now.revision + (isNew ? 1 : 0) })
      .where(and(eq(e.id, now.id), eq(e.organisationId, organisationId)));
    if (isNew) {
      const action = 'calendar_event.changed' as const;
      await recordAudit(tx, actor, { action, targetId: now.id, details: { changed } });
    }
  }
}

async function remove({ tx, actor }: Place, gone: Steps['gone']) {
  if (gone.length === 0) {
    return;
  }
  const ids = gone.map(({ id }) => id);
  await tx.delete(e).where(and(eq(e.organisationId, actor.organisationId), inArray(e.id, ids)));
  const action = 'calendar_event.deleted' as const;
  await recordAudit(
    tx,
    actor,
    gone.map(({ id, title }) => ({ action, targetId: id, details: { name: title } })),
  );
}

export interface ImportEvents {
  file: ImportedFile;
  /** For new events. */
  audience: EventAudience;
  /** The key of the plan that the sender saw. */
  seen: string;
  /** How many events may be still to come. */
  limit: number;
}

/** Does what a file would do, if that is still what its sender saw. All of it, or nothing. */
export const importCalendarEvents = (
  db: Database,
  actor: PeopleActor,
  rights: EventRights,
  { file, audience, seen, limit }: ImportEvents,
): Promise<Planned> =>
  changingEvents(db, actor, rights, async (tx, { organisationId, all }): Promise<Planned> => {
    if (!all) {
      return refused('not_allowed');
    }
    const steps = await stepsOf(tx, organisationId, file);
    const outcome = planned(steps, limit);
    if (!outcome.ok) {
      return outcome;
    }
    if (steps.added.length > 0 && !(await holdAudience(tx, organisationId, audience))) {
      return refused('no_audience');
    }
    if (outcome.plan.key !== seen) {
      return refused('changed');
    }
    const place = { tx, actor };
    // First, so that a new event never stands beside the one it takes the place of.
    await remove(place, steps.gone);
    await change(place, steps.changed);
    await add(place, steps.added, audience);
    return outcome;
  });
