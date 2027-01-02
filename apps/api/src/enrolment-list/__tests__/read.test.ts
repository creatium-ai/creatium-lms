import { describe, expect, it } from 'vitest';
import { ENROLMENT_LIST_LIMITS } from '@open-lms/contracts';
import { ApiError } from '../../errors.js';
import { readList } from '../read.js';

const read = (text: string) => readList(Buffer.from(text));
const short = (text: string) =>
  read(text).lines.map(({ typed: { email, course }, change, reason }) =>
    [email, course, change, ...(reason ? [reason] : [])].join(' | '),
  );
function faultOf(text: string): string | undefined {
  try {
    read(text);
  } catch (err) {
    return err instanceof ApiError ? err.details?.[0]?.path : String(err);
  }
  return undefined;
}

const person = (id: string, inside: string) =>
  `<person><sourcedid><source>HR</source><id>${id}</id></sourcedid>${inside}</person>`;
const group = (id: string, inside = '') =>
  `<group><sourcedid><source>HR</source><id>${id}</id></sourcedid>${inside}</group>`;
const member = (id: string, role: string, source = 'HR') =>
  `<member><sourcedid><source>${source}</source><id>${id}</id></sourcedid><idtype>1</idtype>${role}</member>`;
const membership = (id: string, ...members: string[]) =>
  `<membership><sourcedid><source>HR</source><id>${id}</id></sourcedid>${members.join('')}</membership>`;
const enterprise = (...parts: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><enterprise>${parts.join('')}</enterprise>`;
const ADD = '<role roletype="01"><status>1</status></role>';
const ANA = person('p1', '<email>ana@example.test</email>');
const FIRE = group('c1', '<description><short>Fire &amp; smoke</short></description>');

describe('a CSV list', () => {
  it('reads what to do with each person, whatever the word and the order of the columns', () => {
    const file = 'Course,Status,E-mail\nFire,Enrolled,ana@x.test\nFire,DROP,ben@x.test\n';
    expect(short(file)).toEqual(['ana@x.test | Fire | add', 'ben@x.test | Fire | remove']);
  });

  it('does not guess when a line says neither', () => {
    const file = 'email,course,change\nana@x.test,Fire,\nana@x.test,Water,maybe\n';
    expect(read(file).lines.map(({ reason }) => reason)).toEqual(['bad_change', 'bad_change']);
  });

  it('says so when the column that tells the two apart is missing', () => {
    expect(faultOf('email,course\nana@x.test,Fire\n')).toBe('file.columns');
  });
});

describe('an IMS Enterprise list', () => {
  it('finds the email of each member and the title of each course', () => {
    const file = enterprise(ANA, FIRE, membership('c1', member('p1', ADD)));
    expect(read(file).format).toBe('xml');
    expect(short(file)).toEqual(['ana@example.test | Fire & smoke | add']);
  });

  it.each([
    ['deleted', '<role roletype="01" recstatus="3"><status>1</status></role>', 'remove'],
    ['not active', '<role roletype="01"><status>0</status></role>', 'remove'],
    ['changed', '<role roletype="01" recstatus="2"><status>1</status></role>', 'add'],
    ['unknown', '<role roletype="01" recstatus="7"/>', 'add | bad_change'],
    ['a teacher', '<role roletype="02"><status>1</status></role>', 'add | not_learner'],
  ])('reads a role that is %s', (_, role, said) => {
    const file = enterprise(ANA, FIRE, membership('c1', member('p1', role)));
    expect(short(file)).toEqual([`ana@example.test | Fire & smoke | ${said}`]);
  });

  it('says so when a member has no role, and adds nobody', () => {
    const file = enterprise(ANA, FIRE, membership('c1', member('p1', '')));
    expect(short(file)).toEqual(['ana@example.test | Fire & smoke | add | bad_change']);
  });

  it('takes the courses of a person who is marked as deleted', () => {
    const gone = ANA.replace('<person>', '<person recstatus="3">');
    const file = enterprise(gone, FIRE, membership('c1', member('p1', ADD)));
    expect(short(file)).toEqual(['ana@example.test | Fire & smoke | remove']);
  });

  it('does not take the same id of another system for the same person', () => {
    const file = enterprise(ANA, FIRE, membership('c1', member('p1', ADD, 'Other')));
    expect(short(file)).toEqual(['p1 | Fire & smoke | add']);
  });

  it('refuses a file that could reach outside itself or grow', () => {
    const outside = '<!DOCTYPE enterprise [<!ENTITY all SYSTEM "file:///etc/passwd">]>';
    expect(faultOf(`${outside}<enterprise>&all;</enterprise>`)).toBe('file.xml');
    const grows = '<!DOCTYPE enterprise [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]>';
    expect(faultOf(`${grows}<enterprise>&b;</enterprise>`)).toBe('file.xml');
    expect(faultOf('<enterprise>&all;</enterprise>')).toBe('file.xml');
  });

  it.each([
    ['another kind of XML', '<html></html>', 'file.xml'],
    ['XML that is cut off', '<enterprise><person>', 'file.xml'],
    ['one that names nobody', enterprise(ANA, FIRE), 'file.empty'],
    ['one that is far too deep', `${'<a>'.repeat(50)}${'</a>'.repeat(50)}`, 'file.xml'],
  ])('refuses %s', (_, file, problem) => {
    expect(faultOf(file)).toBe(problem);
  });

  it('refuses more people than a CSV file may hold', () => {
    const many = member('p1', ADD.repeat(ENROLMENT_LIST_LIMITS.lines + 1));
    expect(faultOf(enterprise(ANA, FIRE, membership('c1', many)))).toBe('file.lines');
  });
});
