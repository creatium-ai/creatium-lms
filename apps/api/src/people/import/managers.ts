import {
  directManagerLinks,
  inLoops,
  type Database,
  type ManagerGiven,
  type PersonHere,
} from '@open-lms/db';
import { refuseLine, type Judged } from './judge.js';

// Somebody here by their id, and somebody new by their email: an id never has an @.
const keyOf = (given: ManagerGiven): string => ('id' in given ? given.id : given.email);
const personOf = ({ change, line }: Judged): string => change?.before.id ?? line.email ?? '';
const managerOf = ({ person, change }: Judged): ManagerGiven | undefined =>
  (person ?? change)?.work?.manager;

type ManagerFault = 'own_manager' | 'unknown_manager';

interface Everyone {
  judged: readonly Judged[];
  /** Who is not deactivated of those who are here, by id, as far as the file names them. */
  staying: ReadonlySet<string>;
  /** Who reports to whom before the file. */
  links: ReadonlyMap<string, string>;
}

/** What is wrong with the direct manager of one line, whatever becomes of the other lines. */
function faultOf(one: Judged, staying: ReadonlySet<string>): ManagerFault | undefined {
  const given = managerOf(one);
  if (!given) {
    return undefined;
  }
  if (keyOf(given) === personOf(one)) {
    return 'own_manager';
  }
  return 'id' in given && !staying.has(given.id) ? 'unknown_manager' : undefined;
}

/** The lines whose direct manager is to be added by the file itself, by the email of that one. */
function waitingIn(judged: readonly Judged[]): Map<string, Judged[]> {
  const waiting = new Map<string, Judged[]>();
  for (const one of judged) {
    const given = managerOf(one);
    if (given && 'email' in given) {
      const those = waiting.get(given.email) ?? [];
      those.push(one);
      waiting.set(given.email, those);
    }
  }
  return waiting;
}

/** Refuses who reports to themselves, and who reports to nobody that is here or on a line. */
function refuseUnknown({ judged, staying }: Everyone): void {
  for (const one of judged) {
    const fault = faultOf(one, staying);
    if (fault) {
      refuseLine(one, fault);
    }
  }
  const added = new Set(judged.flatMap(({ person }) => person?.email ?? []));
  const waiting = waitingIn(judged);
  const missing = [...waiting.keys()].filter((email) => !added.has(email));
  // It grows while it is read: whoever is refused is not added, so cannot be a manager either.
  for (const email of missing) {
    for (const one of waiting.get(email) ?? []) {
      missing.push(...(one.person ? [one.person.email] : []));
      refuseLine(one, 'unknown_manager');
    }
  }
}

/** Refuses the lines that close a loop, given what is in the file and what is here. */
function refuseLoops({ judged, links }: Everyone): void {
  const given = judged.flatMap((one) => {
    const manager = managerOf(one);
    return manager ? [{ one, person: personOf(one), manager: keyOf(manager) }] : [];
  });
  const after = new Map([
    ...links,
    ...given.map(({ person, manager }) => [person, manager] as const),
  ]);
  const loops = inLoops(after);
  given
    .filter(({ person }) => loops.has(person))
    .forEach(({ one }) => refuseLine(one, 'manager_loop'));
}

const refusedOf = (judged: readonly Judged[]): number =>
  judged.filter(({ outcome }) => outcome === 'refused').length;

/**
 * Refuses the lines whose direct manager cannot be theirs, which only the whole file can tell: a
 * manager may stand further down. A line that is refused changes nobody, so the rest is looked at
 * again until nothing more is refused.
 */
export async function refuseManagers(
  db: Database,
  organisationId: string,
  judged: readonly Judged[],
  here: ReadonlyMap<string, PersonHere>,
): Promise<void> {
  if (!judged.some(managerOf)) {
    return;
  }
  const staying = new Set(
    [...here.values()].filter(({ status }) => status !== 'deactivated').map(({ id }) => id),
  );
  const everyone = { judged, staying, links: await directManagerLinks(db, organisationId) };
  let before = -1;
  while (before !== refusedOf(judged)) {
    before = refusedOf(judged);
    refuseUnknown(everyone);
    refuseLoops(everyone);
  }
}
