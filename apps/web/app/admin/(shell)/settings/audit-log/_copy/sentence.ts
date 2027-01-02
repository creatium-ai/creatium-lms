import type { AuditEvent, AuditParty, Permission } from '@open-lms/contracts';
import { toActivity, type ActivityRow } from '../../../../_ui/activity';
import { actorName, pageOf } from '../../../../_ui/activity-view';
import { countedPeople } from '../../../../_ui/membership-words';
import { newAction } from './actions';
import { assistantName } from './assistant';
import { DELETED_UNIT, detailLines, isUnitId, type UnitNames } from './details';
import {
  isUnnamedConnection,
  partyKind,
  partyName,
  partyStatus,
  type ConnectionTimes,
} from './party';

/** What was looked up beside the records, which keep only ids. */
export interface Known {
  units: UnitNames;
  connections: ConnectionTimes;
}

/** Where a change was made: the words that end its sentence, and their page. */
export interface Place {
  name: string;
  href: string | null;
}

/** One record as the sentence Home tells it in, and what else the log knows of it. */
export interface AuditRow extends ActivityRow {
  whoHref: string | null;
  /** Who made the change is deleted, so there is no name to draw initials of. */
  isGone: boolean;
  /** What `who` and `to` are or how they stand today: "directory sync, disconnected". */
  whoNote: string | null;
  toNote: string | null;
  /** Said last, after `after`. */
  place: Place | null;
  /** The details the sentence does not say. */
  facts: string[];
}

const A_TEAM = 'a team';
const SAYS_ROLE: ReadonlySet<string> = new Set([
  'role.given',
  'role.removed',
  'unit.role_given',
  'unit.role_removed',
  'group_role_mapping.created',
]);
const SAYS_PLACE = /^(enrolment|group\.person_|badge\.(given|taken_back))/;

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
const joined = (parts: (string | null | undefined)[]): string | null =>
  parts.filter(Boolean).join(', ') || null;

/** The team, course, group or badge the sentence ends with, if this record names one. */
function placeOf(
  { within, details }: AuditEvent,
  units: UnitNames,
  permissions: readonly Permission[],
): Place | null {
  if (within?.name) {
    return { name: within.name, href: pageOf(within, permissions) };
  }
  const id = details.unitId ?? details.orgUnitId;
  const name = isUnitId(id) && Object.hasOwn(units, id) ? units[id] : undefined;
  if (!isUnitId(id) || name === undefined) {
    return null;
  }
  const unit: AuditParty = { type: 'unit', id, name, status: 'active' };
  return { name, href: name === DELETED_UNIT ? null : pageOf(unit, permissions) };
}

/** Takes the place off the end of what follows the name, so that it can be a link. */
function splitPlace(after: string, place: Place | null): Pick<AuditRow, 'after' | 'place'> {
  const end = place && [place.name, A_TEAM].find((words) => after.endsWith(words));
  return end ? { after: after.slice(0, -end.length).trimEnd(), place } : { after, place: null };
}

/** The details that the sentence has said already. */
function saidKeys({ action, details, subject }: AuditEvent, place: Place | null): string[] {
  const said: [boolean, string[]][] = [
    [SAYS_ROLE.has(action), ['role']],
    [SAYS_PLACE.test(action), ['courseId', 'groupId', 'badgeId']],
    [place !== null, ['unitId', 'orgUnitId']],
    [countedPeople(action, details) !== undefined, ['people']],
    [details.groupPath === (subject.name ?? details.groupPath), ['groupPath']],
    [subject.type.startsWith('ai_provider') || subject.type.startsWith('connector'), ['provider']],
  ];
  return said.flatMap(([isSaid, keys]) => (isSaid ? keys : []));
}

function factsOf(record: AuditEvent, units: UnitNames, place: Place | null): string[] {
  const said = saidKeys(record, place);
  const kept = Object.entries(record.details).filter(([key]) => !said.includes(key));
  const lines = detailLines({ ...record, details: Object.fromEntries(kept) }, units);
  const unknown = newAction(record.action);
  const through = record.via ? `through ${assistantName(record.via)}` : null;
  return [unknown, ...lines, through].filter((fact) => fact !== null);
}

/** How they stand today, but for "(deleted since)", which the sentence says. */
function statusNote(party: AuditParty | null): string | null {
  const status = party?.status === 'deleted' ? null : partyStatus(party);
  return status && lowerFirst(status.label);
}

/** The same for what was changed, unless the record tells of just that: "removed Rosa Lind". */
function toNoteOf({ action, subject }: AuditEvent, did: string): string | null {
  const note = statusNote(subject);
  const isThat = action === 'person.removed' && subject.status === 'removed';
  return note === null || isThat || did.startsWith(note) ? null : note;
}

/** Who did it. The install itself has no actor, nor has a sign-in rule. */
function whoOf(record: AuditEvent, row: ActivityRow): Pick<AuditRow, 'who' | 'whoNote'> {
  const { actor, details } = record;
  if (row.whoMadeAt || (actor === null && details.mappingId)) {
    return { who: row.whoMadeAt ? row.who : actorName(record), whoNote: statusNote(actor) };
  }
  const kind = partyKind(actor);
  return { who: partyName(actor), whoNote: joined([kind && lowerFirst(kind), statusNote(actor)]) };
}

const isTold = ({ subject }: AuditEvent, row: ActivityRow): boolean =>
  row.toMadeAt !== null || subject.name !== null || row.to === 'their own account';

/** A record as one plain sentence. */
export function toAuditRow(
  record: AuditEvent,
  known: Known,
  permissions: readonly Permission[],
): AuditRow {
  const row = toActivity(record, permissions, known.connections);
  const { actor, subject } = record;
  const end = splitPlace(row.after, placeOf(record, known.units, permissions));
  const isKept =
    isTold(record, row) || Boolean(record.details.groupPath ?? record.details.provider);
  return {
    ...row,
    ...whoOf(record, row),
    ...end,
    whoHref: actor && pageOf(actor, permissions),
    isGone: actor !== null && actor.name === null && !isUnnamedConnection(actor),
    to: isKept ? row.to : lowerFirst(partyName(subject)),
    toNote: toNoteOf(record, row.did),
    facts: factsOf(record, known.units, end.place),
  };
}
