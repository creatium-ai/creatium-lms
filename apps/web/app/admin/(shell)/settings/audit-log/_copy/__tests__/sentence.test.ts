import {
  AUDIT_ACTIONS,
  type AuditEvent,
  type AuditParty,
  type Permission,
} from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { anAuditEvent } from '../../../../../../../test/audit';
import { PERSON_ID } from '../../../../../../../test/people';
import { toAuditRow, type AuditRow, type Known } from '../sentence';

const KNOWN: Known = {
  units: { u1: 'Sales', u2: 'a deleted team or division' },
  connections: { t1: '2026-10-14T14:20:00.000Z' },
};
const ALL: Permission[] = ['people.read', 'courses.manage', 'audit.read'];
const party = (
  type: string,
  name: string | null,
  status: AuditParty['status'] = 'active',
): AuditParty => ({ type, id: 't1', name, status });

const row = (changes: Partial<AuditEvent>, permissions = ALL): AuditRow =>
  toAuditRow(anAuditEvent(changes), KNOWN, permissions);
/** The sentence as it is read, without what stands behind it. */
const said = ({ who, did, to, after, place }: AuditRow): string =>
  [who, did, to, after, place?.name].filter(Boolean).join(' ');

describe('the sentence', () => {
  it('says who did what to whom', () => {
    const given = row({});
    expect(said(given)).toBe('Maria Santos gave Farid Haddad the Creator role');
    expect(given.facts).toEqual([]);
  });

  it('ends with the course, which is a link for who may open it', () => {
    const within = { type: 'course', id: 'c1', name: 'Fire safety', status: 'active' } as const;
    const enrolled = { action: 'enrolment.added', details: { courseId: 'c1' }, within };
    expect(said(row(enrolled))).toBe('Maria Santos enrolled Farid Haddad in Fire safety');
    expect(row(enrolled).place?.href).toBe('/admin/courses/c1');
    expect(row(enrolled, ['audit.read']).place?.href).toBeNull();
    expect(row(enrolled).facts).toEqual([]);
  });

  it('says who marked a course as completed for whom, with the day and the reason', () => {
    const within = { type: 'course', id: 'c1', name: 'Fire safety', status: 'active' } as const;
    const details = { courseId: 'c1', day: '2026-12-01', reason: 'Attended the class' };
    const marked = row({ action: 'enrolment.marked_complete', details, within });
    expect(said(marked)).toBe('Maria Santos marked Farid Haddad as completed in Fire safety');
    expect(marked.facts).toEqual(['Completed on 1 December 2026', 'Why: Attended the class']);

    const undone = { action: 'enrolment.mark_removed', details: { courseId: 'c1' }, within };
    expect(said(row(undone))).toBe(
      'Maria Santos undid the completion of Farid Haddad in Fire safety',
    );
    expect(row(undone).facts).toEqual([]);
  });

  it('says whose attendance was marked, and when a classroom date starts', () => {
    const within = { type: 'course', id: 'c1', name: 'Fire safety', status: 'active' } as const;
    const details = { courseId: 'c1', mark: 'absent' };
    const marked = row({ action: 'enrolment.attendance_marked', details, within });
    expect(said(marked)).toBe('Maria Santos marked the attendance of Farid Haddad in Fire safety');
    expect(marked.facts).toEqual(['Absent']);

    const canceled = row({
      action: 'course.session_date_canceled',
      details: { itemId: 'i1', startsAt: '2027-05-04T08:00:00.000Z' },
      subject: party('course', 'Fire safety'),
    });
    expect(said(canceled)).toBe('Maria Santos canceled a classroom date of Fire safety');
    expect(canceled.facts).toContain('Starts on 4 May 2027 at 08:00 UTC');
  });

  it('says whose entry was removed, in which course, and not what was in it', () => {
    const within = { type: 'course', id: 'c1', name: 'Fire safety', status: 'active' } as const;
    const details = { courseId: 'c1', itemId: 'i1' };
    const removed = row({ action: 'enrolment.entry_removed', details, within });
    expect(said(removed)).toBe('Maria Santos removed an entry of Farid Haddad in Fire safety');
    expect(removed.facts).toEqual(['For one item of the course']);
  });

  it('says who marked a lesson as completed for whom, with the reason', () => {
    const within = { type: 'course', id: 'c1', name: 'Fire safety', status: 'active' } as const;
    const details = { courseId: 'c1', itemId: 'i1', lesson: 'Exits', reason: 'Attended' };
    const marked = row({ action: 'enrolment.lesson_marked', details, within });
    expect(said(marked)).toBe(
      'Maria Santos marked a lesson as completed for Farid Haddad in Fire safety',
    );
    expect(marked.facts).toEqual(['Lesson: Exits', 'Why: Attended']);

    const undone = { action: 'enrolment.lesson_mark_removed', details: { courseId: 'c1' }, within };
    expect(said(row(undone))).toBe(
      'Maria Santos undid a completed lesson of Farid Haddad in Fire safety',
    );
  });

  it('says how many due dates of a course were changed in one go', () => {
    const target = { type: 'course', id: 'c1', name: 'Fire safety', status: 'active' } as const;
    const action = 'course.due_dates_changed';
    const changed = row({
      action,
      subject: target,
      details: { people: '1200', due: 'fixed' },
    });
    expect(said(changed)).toBe('Maria Santos changed the due date of 1,200 people in Fire safety');
  });

  it('says whose assignment was reviewed, and with what answer', () => {
    const within = { type: 'course', id: 'c1', name: 'Fire safety', status: 'active' } as const;
    const details = { courseId: 'c1', decision: 'revise' };
    const reviewed = row({ action: 'enrolment.hand_in_reviewed', details, within });
    expect(said(reviewed)).toBe(
      'Maria Santos reviewed the assignment of Farid Haddad in Fire safety',
    );
    expect(reviewed.facts).toEqual(['Changes asked']);
  });

  it('says whose work another learner got to review, and whose review was taken away', () => {
    const within = { type: 'course', id: 'c1', name: 'Fire safety', status: 'active' } as const;
    const about = { details: { courseId: 'c1' }, within };
    expect(said(row({ action: 'enrolment.peer_review_given', ...about }))).toBe(
      'Maria Santos gave another learner the assignment of Farid Haddad in Fire safety',
    );
    expect(said(row({ action: 'enrolment.peer_review_removed', ...about }))).toBe(
      'Maria Santos took away a review of the assignment of Farid Haddad in Fire safety',
    );
  });

  it('names the team that Home calls "a team"', () => {
    const given = row({ action: 'unit.role_given', details: { role: 'manager', unitId: 'u1' } });
    expect(said(given)).toBe('Maria Santos gave Farid Haddad the Manager role in Sales');
    expect(given.place?.href).toBe('/admin/organisation?unit=u1');
    expect(given.facts).toEqual([]);
  });

  it('gives a deleted team no link', () => {
    const added = row({ action: 'unit.member_added', details: { unitId: 'u2' } });
    expect(said(added)).toBe('Maria Santos added Farid Haddad to a deleted team or division');
    expect(added.place?.href).toBeNull();
  });

  it('says the team in general when its name could not be read', () => {
    const added = row({ action: 'unit.member_added', details: { unitId: 'u9' } });
    expect(said(added)).toBe('Maria Santos added Farid Haddad to a team');
  });
});

describe('what the sentence does not say', () => {
  it('is where the account was that ended with somebody leaving', () => {
    const details = { provider: 'google_drive' };
    const ended = row({ action: 'person.account_disconnected', actor: null, details });
    expect(said(ended)).toBe('The system disconnected an account of Farid Haddad');
    expect(ended.facts).toEqual(['Connector: Google Drive']);
  });

  it('is how many people a removed connector was used by', () => {
    const subject = party('connector_app', null, 'deleted');
    const removed = (disconnected: string) =>
      row({
        action: 'connector_app.removed',
        subject,
        details: { provider: 'google_drive', disconnected },
      }).facts;
    expect(removed('1')).toEqual(['1 person disconnected']);
    expect(removed('0')).toEqual([]);
  });

  it('stands behind it', () => {
    const changed = row({ action: 'person.updated', details: { changed: ['displayName'] } });
    expect(changed.facts).toEqual(['Changed: name']);
  });

  it('is how someone stands today', () => {
    const subject = { ...party('person', 'Elena Petrova', 'deactivated'), id: PERSON_ID };
    expect(row({ action: 'person.deactivated', subject, details: {} }).toNote).toBe('deactivated');
    expect(row({ subject: party('person', 'Rosa Lind', 'removed') }).toNote).toBe(
      'removed by directory',
    );
  });

  it('is not said twice', () => {
    const subject = party('lti_tool', 'Practice coach', 'removed');
    expect(row({ action: 'lti_tool.changed', subject, details: {} }).toNote).toBe('removed');
    expect(row({ action: 'lti_tool.removed', subject, details: {} }).toNote).toBeNull();
    const rule = party('group_role_mapping', null, 'deleted');
    const deleted = { action: 'group_role_mapping.deleted', subject: rule };
    const gone = row({ ...deleted, details: { groupPath: '/Staff/Editors', role: 'author' } });
    expect(said(gone)).toBe('Maria Santos removed the role of the sign-in group /Staff/Editors');
    expect(gone.facts).toEqual(['Role: Creator']);
  });

  it.each([
    ['removed', 'removed by directory', ['person.removed']],
    ['deactivated', 'deactivated', []],
  ] as const)(
    'is said of a person who is %s, but for the record of just that',
    (status, note, unsaid) => {
      const subject = party('person', 'Rosa Lind', status);
      const notes = AUDIT_ACTIONS.map((action) => row({ action, subject, details: {} }).toNote);
      expect(AUDIT_ACTIONS.filter((_, index) => notes[index] !== note)).toEqual(unsaid);
      expect(notes.filter((said) => said !== note)).toEqual(unsaid.map(() => null));
    },
  );

  it('is said of a removed person who came back and was turned off', () => {
    const subject = party('person', 'Rosa Lind', 'deactivated');
    expect(row({ action: 'person.removed', subject, details: {} }).toNote).toBe('deactivated');
  });

  it('is that a directory connection made the change, and that it is gone', () => {
    const by = row({ actor: party('scim_token', 'Trial directory', 'revoked') });
    expect(by.whoNote).toBe('directory sync, disconnected');
    expect(by.whoHref).toBeNull();
  });

  it('is the name of a kind of change this version has no words for', () => {
    const newer = row({
      action: 'certificate.issued',
      subject: party('certificate', null, 'unknown'),
      details: {},
    });
    expect(said(newer)).toBe('Maria Santos made a change to something this version does not know');
    expect(newer.facts).toEqual(['Certificate issued']);
  });
});

describe('who is named', () => {
  it('is someone who is gone, without a face', () => {
    const gone = row({ actor: party('person', null, 'deleted') });
    expect([gone.who, gone.isGone]).toEqual(['A deleted person', true]);
    expect(row({}).isGone).toBe(false);
  });

  it('is a deleted person as such', () => {
    const created = row({ action: 'person.created', subject: party('person', null, 'deleted') });
    expect(created.to).toBe('a deleted person');
    expect(created.toNote).toBeNull();
  });

  it('is the system for the first setup, and the rule for a sign-in group', () => {
    expect(row({ actor: null }).who).toBe('The system');
    const byRule = row({ actor: null, details: { role: 'author', mappingId: 'm1' } });
    expect(byRule.who).toBe('Your sign-in groups');
    expect(byRule.facts).toEqual(['From a sign-in group']);
  });

  it.each([
    ['created', 'The system created Pine Creek'],
    ['sign_in_service_set', 'The system set a sign-in service for Pine Creek'],
    ['sign_in_service_removed', 'The system removed a sign-in service of Pine Creek'],
  ])('is the system for what the operator did to the organization (%s)', (change, expected) => {
    const subject = party('organisation', 'Pine Creek');
    const event = { action: `organisation.${change}`, actor: null, subject, details: {} };
    expect(said(row(event))).toBe(expected);
    expect(row(event).facts).toEqual([]);
  });

  it('is a connection with no name by when it was made', () => {
    const revoked = row({
      action: 'scim_token.revoked',
      subject: party('scim_token', null, 'revoked'),
      details: {},
    });
    expect(revoked.toMadeAt).toBe('2026-10-14T14:20:00.000Z');
    expect(revoked.toNote).toBe('disconnected');
  });

  it('is themselves for someone who changed their own account', () => {
    const self = { type: 'person', id: PERSON_ID, name: 'Farid Haddad', status: 'active' } as const;
    const own = row({ action: 'person.password_changed', actor: self, subject: self, details: {} });
    expect(said(own)).toBe('Farid Haddad changed the password of their own account');
  });

  it.each([
    ['person.calendar_link_made', 'made a calendar link for'],
    ['person.calendar_link_renewed', 'replaced the calendar link of'],
    ['person.calendar_link_ended', 'turned off the calendar link of'],
    ['badge.page_opened', 'made a badge public on'],
    ['badge.page_closed', 'took a badge off its public page on'],
    ['person.notice_choice_changed', 'changed the emails and alerts of'],
  ] as const)('says %s about the person themselves', (action, did) => {
    const self = { type: 'person', id: PERSON_ID, name: 'Farid Haddad', status: 'active' } as const;
    const own = row({ action, actor: self, subject: self, details: {} });
    expect(said(own)).toBe(`Farid Haddad ${did} their own account`);
  });
});
