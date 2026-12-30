import {
  IMPORT_LIMITS,
  type ImportCheckQuery,
  type ImportCheckResponse,
  type ImportRow,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type Principal } from '../../auth/principal.js';
import { type RawBody } from '../../http/raw-body.js';
import { readUpload } from './body.js';
import { changesKey, changesShown, type Names } from './changes.js';
import { type Judged } from './judge.js';
import { columnsKey, readPeople } from './own-columns.js';
import { capacityRefusals, howMany, weighLines } from './weigh.js';

const rowOf =
  (names: Names) =>
  ({ line, outcome, reason, reasonField, change }: Judged): ImportRow => ({
    line: line.line,
    email: line.cells.email,
    displayName: line.cells.name,
    team: line.cells.team,
    role: line.cells.role,
    ...(line.own.length > 0 && { ownFields: line.own }),
    outcome,
    ...(reason ? { reason } : {}),
    ...(reasonField ? { reasonField } : {}),
    ...(change ? { changes: changesShown(change, names) } : {}),
  });

// Nobody is changed unseen: a line that is refused or changes someone is never left out.
const ALWAYS_SHOWN = ['refused', 'changed'] as const;

function shownOf(judged: readonly Judged[]): Judged[] {
  const always = ALWAYS_SHOWN.flatMap((outcome) => judged.filter((one) => one.outcome === outcome));
  const others = judged.filter(({ outcome }) => outcome === 'new' || outcome === 'existing');
  return [...always, ...others.slice(0, Math.max(0, IMPORT_LIMITS.rowsShown - always.length))];
}

/** What an import of this file would do. */
export async function checkImport(
  db: Database,
  principal: Principal,
  { updateExisting }: ImportCheckQuery,
  raw: RawBody,
): Promise<ImportCheckResponse> {
  const file = await readPeople(db, principal, await readUpload(raw));
  const { ownFields } = file;
  const { judged, teamName } = await weighLines(db, principal, file, updateExisting);
  const capacity = await capacityRefusals(db, principal.organisationId, judged);
  const shown = shownOf(judged);
  return {
    ...capacity,
    counts: {
      new: howMany(judged, 'new'),
      changed: howMany(judged, 'changed'),
      existing: howMany(judged, 'existing'),
      refused: howMany(judged, 'refused'),
    },
    encoding: file.encoding,
    ignoredColumns: file.ignoredColumns,
    ...(ownFields.length > 0 && { ownColumns: ownFields.map(({ name }) => name) }),
    columnsKey: columnsKey(ownFields),
    rows: shown.map(rowOf({ team: teamName, ownFields })),
    rowsLeftOut: judged.length - shown.length,
    ...(updateExisting && { changesKey: changesKey(judged.flatMap(({ change }) => change ?? [])) }),
  };
}
