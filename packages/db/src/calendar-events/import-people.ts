import { type Transaction } from '../audit.js';
import { type Database } from '../sign-in.js';
import { audienceKey, audiencesOf } from './audience.js';
import { type EventAudience, type ImportedEvent } from './types.js';

/** A time of an event that is here from a file. */
interface Stands {
  id: string;
  uid: string | null;
  isComing: boolean;
  /** Of a deleted course, so no one sees it. */
  isHidden: boolean;
  audience: EventAudience['kind'];
  courseId: string | null;
}

/** Who the new times of events are for that are here already, by the names of these. */
export interface NewTimes {
  leaders: ReadonlyMap<string, EventAudience>;
  /** Their times are not all for the same people, so somebody has to say it. */
  unclear: ReadonlySet<string>;
}

export const peopleKey = (audience: EventAudience): string =>
  `${audience.kind} ${audienceKey(audience)}`;

/** Those to come say who it is for. Once all are over, all of them do. */
function speaking(times: readonly Stands[]): readonly Stands[] {
  const coming = times.filter(({ isComing }) => isComing);
  return coming.length > 0 ? coming : times;
}

/** New times are for the same people only where all that stand agree. Nobody else is let in. */
export async function newTimesOf(
  db: Database | Transaction,
  organisationId: string,
  rows: readonly Stands[],
  added: readonly ImportedEvent[],
): Promise<NewTimes> {
  const uids = new Set(added.map(({ uid }) => uid));
  const byUid = new Map<string, Stands[]>();
  for (const row of rows) {
    if (row.uid !== null && uids.has(row.uid)) {
      byUid.set(row.uid, [...(byUid.get(row.uid) ?? []), row]);
    }
  }
  const audiences = await audiencesOf(db, organisationId, [...byUid.values()].flat());
  const leaders = new Map<string, EventAudience>();
  for (const [uid, times] of byUid) {
    const named = speaking(times).map(({ id, isHidden }) =>
      isHidden ? undefined : audiences.get(id),
    );
    const [first] = named;
    if (first && named.every((one) => one && peopleKey(one) === peopleKey(first))) {
      leaders.set(uid, first);
    }
  }
  return { leaders, unclear: new Set([...byUid.keys()].filter((uid) => !leaders.has(uid))) };
}
