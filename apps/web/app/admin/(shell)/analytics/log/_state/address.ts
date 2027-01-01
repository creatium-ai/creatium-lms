import { laterThan, LearningLogQuery, type LearningLogKind } from '@open-lms/contracts';
import {
  firstPage,
  numberEntries,
  readNumbers,
  USUAL_SIZE,
  type Numbered,
} from '../../../../_list/page-numbers';
import { readParam, type AddressParams } from '../../../../_list/search-state';
import { LOG_PATH } from '../../_screen/address';

/** What decides which steps the log shows. It lives in the address. */
export interface LogState extends Numbered {
  person: string | null;
  course: string | null;
  kind: LearningLogKind | null;
  /** Inclusive start and exclusive end, with an offset, as the API takes them. */
  from: string | null;
  to: string | null;
}

export type LogFilters = Partial<Omit<LogState, keyof Numbered>>;

const { shape } = LearningLogQuery;
const Id = shape.personId.unwrap();
const Time = shape.from.unwrap();

/** A start after its end is dropped as a pair: neither half alone is what was asked for. */
function range(from: string | null, to: string | null): Pick<LogState, 'from' | 'to'> {
  const backwards = from !== null && to !== null && !laterThan(to, from);
  return backwards ? { from: null, to: null } : { from, to };
}

/** A mistyped address still shows the log: anything the API would refuse is dropped. */
export function parseLogState(params: AddressParams): LogState {
  const after = readParam(shape.cursor.unwrap(), params.after);
  return {
    person: readParam(Id, params.person),
    course: readParam(Id, params.course),
    kind: readParam(shape.kind.unwrap(), params.kind),
    ...range(readParam(Time, params.from), readParam(Time, params.to)),
    after,
    ...readNumbers(params, after),
  };
}

type Filled = [string, string | null][];
const queryOf = (entries: Filled): string =>
  new URLSearchParams(
    entries.filter((entry): entry is [string, string] => entry[1] !== null),
  ).toString();

/** The address of the log in this state. */
export function logHref(state: LogState): string {
  const { person, course, kind, from, to, after } = state;
  const filters = Object.entries({ person, course, kind, from, to, after });
  const query = queryOf([...filters, ...numberEntries(state)]);
  return query === '' ? LOG_PATH : `${LOG_PATH}?${query}`;
}

/** The query the API is asked with. */
export const toLogQuery = ({ person, course, kind, from, to, after, size }: LogState): string =>
  queryOf([
    ['personId', person],
    ['courseId', course],
    ['kind', kind],
    ['from', from],
    ['to', to],
    ['cursor', after],
    ['limit', String(size)],
  ]);

export const NO_FILTERS: LogState = {
  person: null,
  course: null,
  kind: null,
  from: null,
  to: null,
  after: null,
  page: null,
  size: USUAL_SIZE,
};

/** The log with no filter, with as many steps to a page as now. */
export const clearHref = ({ size }: LogState): string => logHref({ ...NO_FILTERS, size });

export const hasFilters = (state: LogState): boolean =>
  logHref(firstPage(state)) !== clearHref(state);
