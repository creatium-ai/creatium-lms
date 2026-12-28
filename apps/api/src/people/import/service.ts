import { IMPORT_CHANGED_SINCE, needsCode, type ImportResponse } from '@open-lms/contracts';
import {
  CompanyLimitError,
  importPeople,
  type AddedPerson,
  type ImportedChange,
  type ImportRefusal,
  type PeopleActor,
} from '@open-lms/db';
import { type Principal } from '../../auth/principal.js';
import { ApiError } from '../../errors.js';
import { type RawBody } from '../../http/raw-body.js';
import { refusalOf } from '../answer.js';
import { readUpload } from './body.js';
import { changesKey } from './changes.js';
import { codesForImport, importCodeProvider, type ImportDeps } from './codes.js';
import { readFile, type ImportLine } from './lines.js';
import { capacityRefusals, howMany, RULES, weighLines } from './weigh.js';

const conflict = (message: string) => () => new ApiError('conflict', message);
const changedSince = (): ApiError => {
  const message = 'Someone in the file was changed since the check, so nothing was done.';
  return new ApiError('conflict', `${message} Check the file again.`, [
    { path: IMPORT_CHANGED_SINCE, message },
  ]);
};
const REFUSALS: Record<ImportRefusal, () => ApiError> = {
  not_allowed: () => refusalOf('not_allowed'),
  above_actor: () => refusalOf('above_actor'),
  role_above_actor: () => refusalOf('role_above_actor'),
  changed_since: changedSince,
  gone: conflict('Something the file names was deleted a moment ago. Check the file again.'),
  busy: conflict('Someone else is changing people right now. Nothing was imported. Try again.'),
};

interface Asked {
  principal: Principal;
  actor: PeopleActor;
  skipRefused: boolean;
  updateExisting: boolean;
  /** The key of the changes the caller has seen. Without it those of this moment are made. */
  changes?: string;
}

interface Imported extends Omit<ImportResponse, 'added'> {
  added: AddedPerson[];
}

// Fewer changes than were seen is another set too, but when none are left there is nothing to undo:
// someone else has made them, as when the button is pressed twice.
function onlyWhatWasSeen(changes: ImportedChange[], seen: string | undefined): ImportedChange[] {
  if (seen !== undefined && changes.length > 0 && changesKey(changes) !== seen) {
    throw changedSince();
  }
  return changes;
}

async function importLines(
  { db, setup }: ImportDeps,
  { principal, actor, skipRefused, updateExisting, changes: seen }: Asked,
  lines: readonly ImportLine[],
): Promise<Imported | ImportRefusal> {
  const { judged } = await weighLines(db, principal, lines, updateExisting);
  const changes = onlyWhatWasSeen(
    judged.flatMap(({ change }) => change ?? []),
    seen,
  );
  const skipped = howMany(judged, 'refused');
  if (skipped > 0 && !skipRefused) {
    const capacity = await capacityRefusals(db, principal.organisationId, judged);
    if (capacity) {
      throw new CompanyLimitError('people', capacity.peopleLimit, capacity.overLimit);
    }
    throw conflict('Some lines cannot be imported, so nothing was. Check the file again.')();
  }
  const people = judged.flatMap(({ person }) => person ?? []);
  const known = howMany(judged, 'existing');
  const batch = {
    people,
    changes,
    existing: known,
    skipRefused,
    needsCode: importCodeProvider(setup) ? needsCode : undefined,
  };
  const outcome = await importPeople(db, actor, RULES, batch);
  if (!outcome.ok) {
    return outcome.refused;
  }
  const { added, changed, peopleLimit, overLimit = 0 } = outcome;
  // Someone added since the lines were read is here already.
  return {
    added,
    changed,
    existing: known + people.length - added.length - overLimit,
    skipped: skipped + overLimit,
    ...(overLimit > 0 && { peopleLimit, overLimit }),
  };
}

// How often the lines are read again because a team they name was deleted in between.
const TRIES = 3;

/** Adds and changes the people of the file in one go: all of those that can be, or nobody. */
export async function importFile(
  deps: ImportDeps,
  asked: Asked,
  raw: RawBody,
): Promise<ImportResponse> {
  const { lines } = readFile(await readUpload(raw));
  let result = await importLines(deps, asked, lines);
  for (let tries = 1; result === 'gone' && tries < TRIES; tries += 1) {
    result = await importLines(deps, asked, lines);
  }
  if (typeof result === 'string') {
    throw REFUSALS[result]();
  }
  const { added, ...counts } = result;
  const signInCode = await codesForImport(deps, asked.principal.organisationId, added);
  return { added: added.length, ...counts, ...(signInCode ? { signInCode } : {}) };
}
