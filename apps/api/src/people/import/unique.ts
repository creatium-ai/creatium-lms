import { holdersOf, type Database, type HeldText, type OwnFieldRow } from '@open-lms/db';
import { refuseLine, type Judged } from './judge.js';

/** A text that a line gives to its person, in a field where no two people can have the same. */
interface Claim {
  by: Judged;
  field: OwnFieldRow;
  text: HeldText;
}

/** Puts a claim with the others of the same key. */
function addTo<Key>(claims: Map<Key, Claim[]>, key: Key, claim: Claim): void {
  const others = claims.get(key);
  if (others) {
    others.push(claim);
  } else {
    claims.set(key, [claim]);
  }
}

async function claimsIn(
  db: Database,
  organisationId: string,
  field: OwnFieldRow,
  judged: readonly Judged[],
): Promise<Claim[]> {
  const given = judged.flatMap((by) => {
    const value = by.own?.values.find(({ id }) => id === field.id)?.value;
    return typeof value === 'string' ? [{ by, value }] : [];
  });
  const texts = given.map(({ value }) => value);
  const held = await holdersOf(db, organisationId, field.id, texts);
  return given.flatMap(({ by, value }) => {
    const text = held.get(value);
    return text ? [{ by, field, text }] : [];
  });
}

/** Two lines with one text are both refused: the file does not say whose it is. */
function refuseTwice(claims: readonly Claim[]): void {
  const alike = new Map<string, Claim[]>();
  for (const claim of claims) {
    addTo(alike, `${claim.field.id} ${claim.text.same}`, claim);
  }
  for (const { by, field } of [...alike.values()].filter(({ length }) => length > 1).flat()) {
    refuseLine(by, 'own_twice', field.name);
  }
}

const isRefused = ({ by }: Claim): boolean => by.outcome === 'refused';
const placeOf = ({ id }: OwnFieldRow, personId: string): string => `${id} ${personId}`;

/** The lines by which somebody gets another text than they have, by field and person. */
const givenUpIn = (claims: readonly Claim[]): ReadonlyMap<string, Judged> =>
  new Map(
    claims.flatMap(({ by, field }) =>
      by.change?.ownFields?.some(({ id }) => id === field.id)
        ? [[placeOf(field, by.change.before.id), by] as const]
        : [],
    ),
  );

/**
 * Refuses a text that somebody else has. Who gets another one in the same file gives theirs up, so
 * two people can swap. But when their line is refused they keep it, and so on down the file.
 */
function refuseTaken(claims: readonly Claim[]): void {
  const givenUp = givenUpIn(claims);
  const waiting = new Map<Judged, Claim[]>();
  const taken: Claim[] = [];
  for (const claim of claims) {
    const { userId } = claim.text;
    if (userId !== null && userId !== claim.by.own?.personId) {
      const holder = givenUp.get(placeOf(claim.field, userId));
      if (holder) {
        addTo(waiting, holder, claim);
      } else {
        taken.push(claim);
      }
    }
  }
  // It grows while it is read: whoever is refused keeps what others were waiting for.
  for (const claim of taken) {
    if (!isRefused(claim)) {
      refuseLine(claim.by, 'own_taken', claim.field.name);
      taken.push(...(waiting.get(claim.by) ?? []));
    }
  }
}

/** Refuses the lines that would leave two people with one text where no two can have the same. */
export async function refuseSameTexts(
  db: Database,
  organisationId: string,
  fields: readonly OwnFieldRow[],
  judged: readonly Judged[],
): Promise<void> {
  const claims: Claim[] = [];
  for (const field of fields.filter(({ isUnique }) => isUnique)) {
    claims.push(...(await claimsIn(db, organisationId, field, judged)));
  }
  refuseTwice(claims);
  refuseTaken(claims.filter((claim) => !isRefused(claim)));
}
