import { ENROLMENT_LIST_LIMITS } from '@open-lms/contracts';
import { attribute, child, children, parseXml, type XmlElement } from '@open-lms/standards';
import { fileFault } from '../people/import/fault.js';
import { type ListFile, type ListLine } from './line.js';

// IMS Enterprise 1.1: people and groups (the courses) first, then who is a member of which group.
const LIMITS = { maxLength: ENROLMENT_LIST_LIMITS.bytes, maxDepth: 30 };
const LEARNER = new Set(['01', '1', 'learner']);
const DELETED = '3';
const RECORD_STATES = new Set(['', '1', '2', DELETED]);
const INACTIVE = '0';
const MEMBER_STATES = new Set(['', INACTIVE, '1']);
const GROUP_MEMBER = '2';

/** The text of the element at the end of this way, or nothing. */
const textAt = (from: XmlElement, ...way: string[]): string =>
  way.reduce<XmlElement | undefined>((at, name) => at && child(at, name), from)?.text ?? '';

const idOf = (of: XmlElement): string => textAt(of, 'sourcedid', 'id');
/** Two systems can use the same id, so it counts with the name of the system. */
const keyOf = (of: XmlElement): string =>
  JSON.stringify([textAt(of, 'sourcedid', 'source'), idOf(of)]);

const stateOf = (of: XmlElement): string => attribute(of, 'recstatus')?.trim() ?? '';

/** What the file calls each of these, by its id. */
const namesOf = (of: readonly XmlElement[], nameOf: (one: XmlElement) => string) =>
  new Map(of.map((one) => [keyOf(one), nameOf(one)]));

const emailOf = (person: XmlElement): string =>
  textAt(person, 'email') || textAt(person, 'userid') || idOf(person);
const titleOf = (group: XmlElement): string =>
  textAt(group, 'description', 'short') || textAt(group, 'description', 'long') || idOf(group);

const isLearner = (member: XmlElement, role: XmlElement): boolean =>
  textAt(member, 'idtype') !== GROUP_MEMBER &&
  LEARNER.has(attribute(role, 'roletype')?.trim().toLowerCase() ?? '');

/** What one role of a member asks for. */
function changeOf(member: XmlElement, role: XmlElement): Pick<ListLine, 'change' | 'reason'> {
  const state = stateOf(role);
  const status = textAt(role, 'status');
  const change = state === DELETED || status === INACTIVE ? 'remove' : 'add';
  if (!RECORD_STATES.has(state) || !MEMBER_STATES.has(status)) {
    return { change, reason: 'bad_change' };
  }
  return isLearner(member, role) ? { change } : { change, reason: 'not_learner' };
}

/** What a member asks for, one for each role. Without a role it does not say. */
function asksOf(member: XmlElement, isDeleted: boolean): Pick<ListLine, 'change' | 'reason'>[] {
  const roles = children(member, 'role');
  if (roles.length === 0) {
    return [{ change: 'add', reason: 'bad_change' }];
  }
  // Whoever the other system deleted has none of its courses any more, whatever the role says.
  return roles
    .map((role) => changeOf(member, role))
    .map((asked) => (isDeleted ? { ...asked, change: 'remove' as const } : asked));
}

function linesIn(root: XmlElement): ListLine[] {
  const people = children(root, 'person');
  const deleted = new Set(people.filter((one) => stateOf(one) === DELETED).map(keyOf));
  const emails = namesOf(people, emailOf);
  const titles = namesOf(children(root, 'group'), titleOf);
  const lines: ListLine[] = [];
  for (const membership of children(root, 'membership')) {
    const course = titles.get(keyOf(membership)) ?? idOf(membership);
    for (const member of children(membership, 'member')) {
      const email = emails.get(keyOf(member)) ?? idOf(member);
      for (const asked of asksOf(member, deleted.has(keyOf(member)))) {
        const typed = { email, course, change: asked.change };
        lines.push({ line: lines.length + 1, typed, extra: false, fromCourse: [], ...asked });
      }
    }
  }
  return lines;
}

/**
 * Reads who is in which course from an IMS Enterprise file. Nothing outside the file is ever
 * looked at: a file with a DOCTYPE, the only place where entities can be made, is refused.
 */
export function readEnterprise(text: string): Omit<ListFile, 'encoding'> {
  const read = parseXml(text, LIMITS);
  if (!read.ok) {
    // What the parser says can quote the file.
    throw fileFault('file.xml', `The XML cannot be read: ${read.code}`);
  }
  if (read.root.name.toLowerCase() !== 'enterprise') {
    throw fileFault('file.xml', 'This is not an IMS Enterprise file');
  }
  const lines = linesIn(read.root);
  if (lines.length > ENROLMENT_LIST_LIMITS.lines) {
    throw fileFault(
      'file.lines',
      `A file can hold at most ${ENROLMENT_LIST_LIMITS.lines} memberships`,
    );
  }
  return { format: 'xml', separator: ',', ignoredColumns: [], lines };
}
