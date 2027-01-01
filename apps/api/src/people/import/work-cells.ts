import { NewPersonBody, StartDate, type ImportReason } from '@open-lms/contracts';
import { type ImportedWork, type PersonHere } from '@open-lms/db';
import { dayPlaceIn, readDay, type Years } from '../../assign-file/days.js';
import { type ImportLine } from './lines.js';

const YEARS: Years = { first: 1900, last: 2999 };
const FIELD = 'Start date';
const Email = NewPersonBody.shape.email;

interface WorkFault {
  reason: ImportReason;
  reasonField?: string;
}
export type WorkCells = { work: ImportedWork } | WorkFault;

/** The address in the manager's cell, as people are found by it. */
export const managerEmail = ({ work }: ImportLine): string | undefined =>
  Email.safeParse(work?.manager).data;

type Here = ReadonlyMap<string, PersonHere>;

/** Somebody who is here. Anyone else may be on a line of the file, which is looked at later. */
function readManager(line: ImportLine, here: Here): Pick<ImportedWork, 'manager'> | WorkFault {
  if (!line.work?.manager) {
    return {};
  }
  const email = managerEmail(line);
  if (email === undefined) {
    return { reason: 'unknown_manager' };
  }
  const person = here.get(email);
  return { manager: person ? { id: person.id } : { email } };
}

/** Reads the direct manager and the start date of each line. An empty cell gives nothing. */
export function workCellsReader(
  lines: readonly ImportLine[],
  here: Here,
): (line: ImportLine) => WorkCells {
  const place = dayPlaceIn(
    lines.map(({ work }) => work?.startDate ?? ''),
    YEARS,
  );
  const readStart = (typed = ''): Pick<ImportedWork, 'startDate'> | WorkFault => {
    if (typed === '') {
      return {};
    }
    const read = readDay(typed, place, YEARS);
    if (read === 'unclear') {
      return { reason: 'own_unclear_date', reasonField: FIELD };
    }
    return typeof read === 'object' && StartDate.safeParse(read.day).success
      ? { startDate: read.day }
      : { reason: 'own_not_day', reasonField: FIELD };
  };
  return (line) => {
    const manager = readManager(line, here);
    if ('reason' in manager) {
      return manager;
    }
    const start = readStart(line.work?.startDate);
    return 'reason' in start ? start : { work: { ...manager, ...start } };
  };
}

type Manager = ImportedWork['manager'];

const isManagerOf = (manager: Manager, before?: PersonHere): boolean =>
  manager !== undefined && 'id' in manager && manager.id === before?.work?.manager?.id;

/** What of it is not as it is already. Nothing when all of it is. */
export function newWork(
  { manager, startDate }: ImportedWork,
  before?: PersonHere,
): ImportedWork | undefined {
  const work = {
    ...(manager && !isManagerOf(manager, before) && { manager }),
    ...(startDate && startDate !== before?.work?.startDate && { startDate }),
  };
  return Object.keys(work).length > 0 ? work : undefined;
}
