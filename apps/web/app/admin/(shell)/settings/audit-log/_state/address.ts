import { AuditAction, AuditEventsQuery, laterThan } from '@open-lms/contracts';
import { z } from 'zod';
import {
  firstPage,
  numberEntries,
  readNumbers,
  USUAL_SIZE,
  type Numbered,
} from '../../../../_list/page-numbers';
import { readParam, type AddressParams } from '../../../../_list/search-state';
import { ACTION_GROUPS, GROUP_KEYS, type ActionGroup } from '../_copy/actions';

export const AUDIT_PATH = '/admin/settings/audit-log';
/** Stands for the directory sync in the "who" filter, which takes a person's id otherwise. */
export const DIRECTORY = 'directory';

/** What decides which records the log shows. It lives in the address. */
export interface AuditState extends Numbered {
  group: ActionGroup | null;
  /** One action of that group. */
  action: AuditAction | null;
  /** A person's id, or `directory` for every change the directory sync made. */
  who: string | null;
  /** A person the changes were made to. */
  about: string | null;
  /** The course named as the subject instead of a person. */
  course: string | null;
  /** Inclusive start and exclusive end, with an offset, as the API takes them. */
  from: string | null;
  to: string | null;
}

const { shape } = AuditEventsQuery;
const Group = z.enum(GROUP_KEYS);
const Id = shape.actorId.unwrap();
const Who = z.union([z.literal(DIRECTORY), Id]);
const Time = shape.from.unwrap();

/** A start after its end is dropped as a pair: neither half alone is what was asked for. */
function range(from: string | null, to: string | null): Pick<AuditState, 'from' | 'to'> {
  const backwards = from !== null && to !== null && !laterThan(to, from);
  return backwards ? { from: null, to: null } : { from, to };
}

/** An action of another group is dropped: the filters on screen could not say what was asked. */
function kindOf({ group, action }: AddressParams): Pick<AuditState, 'group' | 'action'> {
  const asked = readParam(Group, group);
  const one = readParam(AuditAction, action);
  const actions: readonly AuditAction[] = asked === null ? [] : ACTION_GROUPS[asked];
  return { group: asked, action: one !== null && actions.includes(one) ? one : null };
}

/** A mistyped address still shows the log: anything the API would refuse is dropped. */
export function parseAuditState(params: AddressParams): AuditState {
  const after = readParam(shape.cursor.unwrap(), params.after);
  const course = readParam(shape.subjectId.unwrap(), params.course);
  return {
    ...kindOf(params),
    who: readParam(Who, params.who),
    course,
    about: course === null ? readParam(Id, params.about) : null,
    ...range(readParam(Time, params.from), readParam(Time, params.to)),
    after,
    ...readNumbers(params, after),
  };
}

const ORDER = ['group', 'action', 'who', 'about', 'course', 'from', 'to', 'after'] as const;

/** The address of the log in this state. */
export function auditHref(state: AuditState): string {
  const kept = ORDER.flatMap((key) => {
    const value = state[key];
    return value === null ? [] : [[key, value] as [string, string]];
  });
  const query = new URLSearchParams([...kept, ...numberEntries(state)]).toString();
  return query === '' ? AUDIT_PATH : `${AUDIT_PATH}?${query}`;
}

function setWho(query: URLSearchParams, who: string | null): void {
  if (who === DIRECTORY) {
    query.set('actorType', 'scim_token');
  } else if (who !== null) {
    query.set('actorId', who);
  }
}

function actionsOf({ group, action }: AuditState): readonly AuditAction[] {
  if (action !== null) {
    return [action];
  }
  return group === null ? [] : ACTION_GROUPS[group];
}

function filtersOf(state: AuditState): URLSearchParams {
  const query = new URLSearchParams();
  setWho(query, state.who);
  const subject = state.course ?? state.about;
  if (subject !== null) {
    query.set('subjectType', state.course === null ? 'person' : 'course');
    query.set('subjectId', subject);
  }
  actionsOf(state).forEach((action) => query.append('action', action));
  const rest: [string, string | null][] = [
    ['from', state.from],
    ['to', state.to],
  ];
  rest.forEach(([name, value]) => value !== null && query.set(name, value));
  return query;
}

/** The query a file of the log is asked with: every record the filters leave, on any page. */
export const toApiFilters = (state: AuditState): string => filtersOf(state).toString();

/** The query the API is asked with: the same filters, one page. */
export function toApiQuery(state: AuditState): string {
  const query = filtersOf(state);
  if (state.after !== null) {
    query.set('cursor', state.after);
  }
  query.set('limit', String(state.size));
  query.set('total', 'true');
  return query.toString();
}

/** Where the page gets the file of what its filters leave. */
export const exportHref = (state: AuditState): string =>
  auditHref({ ...firstPage(state), size: USUAL_SIZE }).replace(AUDIT_PATH, `${AUDIT_PATH}/export`);

/** A new filter starts again at the first page. */
export const withFilters = (state: AuditState, change: Partial<AuditState>): AuditState => ({
  ...firstPage(state),
  ...change,
});

export const NO_FILTERS: AuditState = {
  group: null,
  action: null,
  who: null,
  about: null,
  course: null,
  from: null,
  to: null,
  after: null,
  page: null,
  size: USUAL_SIZE,
};

/** The log with no filter, with as many records to a page as now. */
export const clearHref = ({ size }: AuditState): string => auditHref({ ...NO_FILTERS, size });

export const hasFilters = (state: AuditState): boolean =>
  auditHref(firstPage(state)) !== clearHref(state);
