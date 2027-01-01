// @vitest-environment node
import { AUDIT_ACTIONS, type AuditEvent, type Permission } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { toActivity } from '../activity';

const PERSON = {
  type: 'person',
  id: '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11',
  status: 'active',
} as const;
const event = (extra: Partial<AuditEvent> = {}): AuditEvent => ({
  id: '0c1d7e2b-6c0a-4e59-b0a4-1f2a3b4c5d66',
  at: '2026-12-22T09:00:00.000000Z',
  action: 'person.created',
  actor: { ...PERSON, name: 'Asha Rao' },
  subject: { ...PERSON, name: 'Li Wei' },
  details: {},
  requestId: null,
  ...extra,
});
const READER = ['audit.read', 'people.read', 'courses.manage'] as const;
const sentence = (given: AuditEvent): string => {
  const { who, did, to, after } = toActivity(given, READER);
  return [who, did, to, after].filter(Boolean).join(' ');
};

describe('an audit record as a sentence', () => {
  it('says who did what to whom', () => {
    expect(sentence(event())).toBe('Asha Rao added Li Wei');
  });

  it('says a person changed their own account, not their name twice', () => {
    const own = { action: 'person.updated', subject: { ...PERSON, name: 'Asha Rao' } };
    expect(sentence(event(own))).toBe('Asha Rao changed the details of their own account');
    const another = { ...own, subject: { ...PERSON, id: 'another', name: 'Asha Rao' } };
    expect(sentence(event(another))).toBe('Asha Rao changed the details of Asha Rao');
  });

  it('says whose data was downloaded, and when it was their own', () => {
    const subject = { ...PERSON, id: 'another', name: 'Li Wei' };
    const made = event({ action: 'person.data_exported', subject });
    expect(sentence(made)).toBe('Asha Rao downloaded the data of Li Wei');
    const own = event({ action: 'person.data_exported' });
    expect(sentence(own)).toBe('Asha Rao downloaded the data of their own account');
  });

  it('says who completed setup without needing the organisation name', () => {
    const subject = { ...PERSON, type: 'organisation', name: null };
    expect(sentence(event({ action: 'organisation.setup_completed', subject }))).toBe(
      'Asha Rao completed setup for this organization',
    );
  });

  it('names the assistants whose settings were changed', () => {
    const subject = { ...PERSON, type: 'organisation', name: 'Northwind' };
    expect(sentence(event({ action: 'mcp.settings_updated', subject }))).toBe(
      'Asha Rao changed the Claude and ChatGPT settings for Northwind',
    );
  });

  it.each([
    ['role.given', 'Asha Rao gave Li Wei the Manager role'],
    ['role.removed', 'Asha Rao removed Li Wei from the Manager role'],
  ])('names the role for %s', (action, expected) => {
    expect(sentence(event({ action, details: { role: 'manager' } }))).toBe(expected);
  });

  it.each([
    ['unit.role_given', 'Asha Rao gave Li Wei the Manager role in a team'],
    ['unit.role_removed', 'Asha Rao removed Li Wei from the Manager role in a team'],
  ])('says a role in a team is in a team for %s', (action, expected) => {
    const details = { role: 'manager', unitId: '7a1b2c3d-0000-4000-8000-000000000001' };
    expect(sentence(event({ action, details }))).toBe(expected);
  });

  it.each([
    ['unit.member_added', 'Asha Rao added Li Wei to a team'],
    ['unit.member_removed', 'Asha Rao removed Li Wei from a team'],
  ])('says a person joined or left a team, not the organisation, for %s', (action, expected) => {
    const details = { unitId: '7a1b2c3d-0000-4000-8000-000000000001' };
    expect(sentence(event({ action, details }))).toBe(expected);
  });

  it.each([
    ['unit.created', 'Sales', 'Asha Rao created the team or division Sales'],
    ['unit.updated', 'Sales', 'Asha Rao changed the team or division Sales'],
    ['unit.deleted', null, 'Asha Rao deleted a team or division'],
  ])('names the team or division a change is about (%s)', (action, name, expected) => {
    const subject = { ...PERSON, type: 'unit', name };
    expect(sentence(event({ action, subject }))).toBe(expected);
  });

  it.each([
    ['group_role_mapping.created', 'Asha Rao gave the sign-in group /Engineering the Manager role'],
    ['group_role_mapping.updated', 'Asha Rao changed the role of the sign-in group /Engineering'],
    ['group_role_mapping.deleted', 'Asha Rao removed the role of the sign-in group /Engineering'],
  ])('names the sign-in group a role mapping is for (%s)', (action, expected) => {
    const subject = { ...PERSON, type: 'group_role_mapping', name: '/Engineering' };
    const details = { groupPath: '/Engineering', role: 'manager' };
    expect(sentence(event({ action, subject, details }))).toBe(expected);
  });

  it.each([['/Engineering'], [['/Engineering']]])(
    'names a role mapping that is gone by the group in its record (%j)',
    (groupPath) => {
      const subject = { ...PERSON, type: 'group_role_mapping', name: null };
      const gone = event({
        action: 'group_role_mapping.deleted',
        subject,
        details: { groupPath },
      });
      expect(sentence(gone)).toBe('Asha Rao removed the role of the sign-in group /Engineering');
    },
  );

  it.each([
    ['7a1b2c3d-0000-4000-8000-000000000001', 'the Manager role in a team'],
    ['organisation', 'the Manager role'],
  ])('says a role mapping is for a team only when it is (%s)', (orgUnitId, role) => {
    const subject = { ...PERSON, type: 'group_role_mapping', name: '/Engineering' };
    const details = { role: 'manager', orgUnitId };
    expect(sentence(event({ action: 'group_role_mapping.created', subject, details }))).toBe(
      `Asha Rao gave the sign-in group /Engineering ${role}`,
    );
  });

  it('has words for a role mapping that is gone with no group in its record', () => {
    const subject = { ...PERSON, type: 'group_role_mapping', name: null };
    expect(sentence(event({ action: 'group_role_mapping.deleted', subject }))).toBe(
      'Asha Rao removed the role of a sign-in group',
    );
  });

  it('does not repeat a role name this build does not know', () => {
    const given = event({ action: 'role.given', details: { role: 'librarian' } });
    expect(sentence(given)).toBe('Asha Rao gave Li Wei a role');
  });

  it('has words for every kind of change the contract lists', () => {
    const wordless = AUDIT_ACTIONS.filter((action) =>
      sentence(event({ action })).includes('made a change'),
    );
    expect(wordless).toEqual([]);
  });

  it.each([
    ['hubspot', 'Asha Rao disconnected the LMS from HubSpot'],
    ['google_calendar', 'Asha Rao disconnected the LMS from Google Calendar'],
    ['newer_one', 'Asha Rao disconnected the LMS from newer_one'],
  ])('names the provider %s after its connector is gone', (provider, expected) => {
    const subject = { ...PERSON, type: 'connector', name: null };
    const action = 'connector.disconnected';
    expect(sentence(event({ action, subject, details: { provider } }))).toBe(expected);
  });

  it.each(['course.archived', 'constructor'])('still reads well for an unknown %s', (action) => {
    expect(sentence(event({ action }))).toBe('Asha Rao made a change to Li Wei');
  });

  it.each([
    ['registered', 'Practice coach', 'Asha Rao added the outside tool Practice coach'],
    ['changed', 'Practice coach', 'Asha Rao changed the outside tool Practice coach'],
    ['removed', 'Practice coach', 'Asha Rao removed the outside tool Practice coach'],
    ['removed', null, 'Asha Rao removed an outside tool'],
    ['roster_read', 'Coach', 'Asha Rao gave the people in a course to the outside tool Coach'],
  ])('names the outside tool that is %s (%s)', (change, name, expected) => {
    const subject = { ...PERSON, type: 'lti_tool', name };
    expect(sentence(event({ action: `lti_tool.${change}`, subject }))).toBe(expected);
  });

  it('says what a replaced signing key is for, as it has no name', () => {
    const subject = { ...PERSON, type: 'lti_platform_key', name: null };
    expect(sentence(event({ action: 'lti_key.rotated', subject }))).toBe(
      'Asha Rao replaced the key that signs launches of outside tools',
    );
  });

  it('says so when nobody is recorded, or the directory did it', () => {
    const directory = { ...PERSON, type: 'scim_token', name: null };
    expect(sentence(event({ actor: null }))).toBe('The system added Li Wei');
    expect(sentence(event({ actor: directory }))).toBe('Your directory added Li Wei');
  });

  it.each([
    ['role.given', 'Your sign-in groups gave Li Wei the Creator role'],
    ['role.removed', 'Your sign-in groups removed Li Wei from the Creator role'],
  ])('says that a sign-in group changed the role for %s', (action, expected) => {
    const details = { role: 'author', mappingId: '7a1b2c3d-0000-4000-8000-000000000002' };
    expect(sentence(event({ action, details, actor: null }))).toBe(expected);
  });

  it.each([
    ['Safety basics', 'Asha Rao added an enrollment rule to Safety basics'],
    [null, 'Asha Rao added an enrollment rule to a course (deleted since)'],
  ])('names the course an enrolment rule is for (%s)', (name, expected) => {
    const status = name === null ? 'deleted' : 'active';
    const subject = { ...PERSON, type: 'course', name, status } as const;
    expect(sentence(event({ action: 'enrolment_rule.created', subject }))).toBe(expected);
  });

  it.each([
    ['learning_path.assigned', 'New managers', 'Asha Rao assigned the learning path New managers'],
    ['learning_path.deleted', null, 'Asha Rao deleted a learning path'],
  ])('names the learning path for %s', (action, name, expected) => {
    const subject = { ...PERSON, type: 'learning_path', name };
    expect(sentence(event({ action, subject }))).toBe(expected);
  });

  it.each([
    ['video_upload.started', 'Asha Rao started to upload the video ladders.mp4'],
    ['video_upload.cancelled', 'Asha Rao canceled the upload of the video ladders.mp4'],
    ['video_upload.refused', 'Asha Rao could not upload the video ladders.mp4'],
  ])('names the file an upload is for (%s)', (action, expected) => {
    const subject = { ...PERSON, type: 'video', name: 'ladders.mp4' };
    expect(sentence(event({ action, subject }))).toBe(expected);
  });

  it.each([
    ['course.video_attached', 'Asha Rao added a video file to Using a ladder'],
    ['course.video_detached', 'Asha Rao removed the video file from Using a ladder'],
  ])('names the course whose video file changed (%s)', (action, expected) => {
    const subject = { ...PERSON, type: 'course', name: 'Using a ladder' };
    expect(sentence(event({ action, subject }))).toBe(expected);
  });

  it.each([
    ['lesson_file.uploaded', 'Asha Rao uploaded the file handbook.pdf'],
    ['lesson_file.refused', 'Asha Rao could not upload the file handbook.pdf'],
  ])('names the file for a lesson (%s)', (action, expected) => {
    const subject = { ...PERSON, type: 'lesson_file', name: 'handbook.pdf' };
    expect(sentence(event({ action, subject }))).toBe(expected);
  });

  it('has words for an upload that is gone', () => {
    const subject = { ...PERSON, type: 'video', name: null };
    expect(sentence(event({ action: 'video_upload.cancelled', subject }))).toBe(
      'Asha Rao canceled the upload of a video',
    );
  });

  it.each([
    ['course.created', 'Asha Rao created Safety basics'],
    ['course.updated', 'Asha Rao changed Safety basics'],
    ['course.published', 'Asha Rao published Safety basics'],
    ['course.unpublished', 'Asha Rao unpublished Safety basics'],
    ['course.restored', 'Asha Rao restored Safety basics'],
    ['course.deleted_for_good', 'Asha Rao deleted Safety basics for good'],
    ['course.scorm_package_added', 'Asha Rao added a SCORM package to Safety basics'],
    ['course.cmi5_package_added', 'Asha Rao added a cmi5 package to Safety basics'],
    ['course.modules_changed', 'Asha Rao changed the modules of Safety basics'],
    ['course.item_restored', 'Asha Rao brought a lesson back into Safety basics'],
    ['course.survey_changed', 'Asha Rao changed the feedback asked for in Safety basics'],
    ['course.wiki_started', 'Asha Rao started the wiki of Safety basics'],
    ['course.announcement_added', 'Asha Rao added an announcement to Safety basics'],
    ['course.announcement_changed', 'Asha Rao changed an announcement in Safety basics'],
    ['course.announcement_deleted', 'Asha Rao deleted an announcement from Safety basics'],
    ['course.term_added', 'Asha Rao added a glossary term to Safety basics'],
    ['course.term_declined', 'Asha Rao declined a suggested glossary term in Safety basics'],
    ['course.exported', 'Asha Rao exported Safety basics'],
    ['course.backup_downloaded', 'Asha Rao downloaded an automatic file of Safety basics'],
    ['course.backup_deleted', 'Asha Rao deleted an automatic file of Safety basics'],
    ['course.shared_with_lms', 'Asha Rao let another LMS open Safety basics'],
    ['course.lms_sharing_changed', 'Asha Rao changed how another LMS opens Safety basics'],
    ['course.lms_sharing_ended', 'Asha Rao stopped another LMS from opening Safety basics'],
    ['course.learners_exported', 'Asha Rao exported the learners of Safety basics'],
    ['course.group_added', 'Asha Rao added a group to Safety basics'],
    ['course.group_set_changed', 'Asha Rao changed a set of groups of Safety basics'],
    ['course.picture_ordered', 'Asha Rao had a picture made for Safety basics'],
  ])('names the course that was changed (%s)', (action, expected) => {
    const subject = { ...PERSON, type: 'course', name: 'Safety basics' };
    expect(sentence(event({ action, subject }))).toBe(expected);
  });

  it('names the administrator who downloaded role assignments', () => {
    const subject = { ...PERSON, type: 'organisation', name: null };
    expect(sentence(event({ action: 'role.exported', subject }))).toBe(
      'Asha Rao exported the role assignments in this organization',
    );
  });

  it('says that someone took the learners of every course along', () => {
    const subject = { ...PERSON, type: 'organisation', name: null };
    expect(sentence(event({ action: 'enrolment.exported', subject }))).toBe(
      'Asha Rao exported the learners of every course in this organization',
    );
  });

  it('says that someone gave several courses at once', () => {
    const subject = { ...PERSON, type: 'organisation', name: null };
    expect(sentence(event({ action: 'enrolment.several_added', subject }))).toBe(
      'Asha Rao gave courses to people in this organization',
    );
  });

  it('says that a category of courses got another name', () => {
    const subject = { ...PERSON, type: 'organisation', name: 'Acme' };
    expect(sentence(event({ action: 'course.category_renamed', subject }))).toBe(
      'Asha Rao renamed a course category of Acme',
    );
  });

  it('says that a course is gone', () => {
    const subject = { ...PERSON, type: 'course', name: null };
    expect(sentence(event({ action: 'course.deleted', subject }))).toBe(
      'Asha Rao deleted a course',
    );
    expect(sentence(event({ action: 'course.deleted_for_good', subject }))).toBe(
      'Asha Rao deleted a course for good',
    );
  });

  it.each([
    ['library_item.created', 'Asha Rao added Welcome video to the library'],
    ['library_item.updated', 'Asha Rao changed Welcome video in the library'],
    ['library_item.archived', 'Asha Rao archived Welcome video in the library'],
    ['library_item.restored', 'Asha Rao restored Welcome video in the library'],
  ])('names the library item (%s)', (action, expected) => {
    const subject = { ...PERSON, type: 'library_item', name: 'Welcome video' };
    expect(sentence(event({ action, subject }))).toBe(expected);
  });

  it.each([
    ['question.created', 'Asha Rao added Who calls first? to the question bank'],
    ['question.updated', 'Asha Rao changed Who calls first? in the question bank'],
    ['question.archived', 'Asha Rao archived Who calls first? in the question bank'],
    ['question.restored', 'Asha Rao restored Who calls first? in the question bank'],
  ])('names the question (%s)', (action, expected) => {
    const subject = { ...PERSON, type: 'question', name: 'Who calls first?' };
    expect(sentence(event({ action, subject }))).toBe(expected);
  });

  it('names the coach whose access to learner data changed', () => {
    const subject = { ...PERSON, type: 'course', name: 'Discovery call coach' };
    expect(sentence(event({ action: 'context_policy.updated', subject }))).toBe(
      'Asha Rao changed what learner data is shared with Discovery call coach',
    );
  });

  it('has words for a person whose name is gone', () => {
    const subject = { ...PERSON, name: null, status: 'deleted' as const };
    expect(sentence(event({ action: 'person.removed', subject }))).toBe(
      'Asha Rao removed a person',
    );
  });

  it.each([
    ['learning_path', 'learning_path.created', 'created a learning path (deleted since)'],
    ['learning_path', 'learning_path.updated', 'changed a learning path (deleted since)'],
    ['learning_path', 'learning_path.assigned', 'assigned a learning path (deleted since)'],
    ['group', 'group.created', 'created a group (deleted since)'],
    ['group', 'group.members_added', 'added people to a group (deleted since)'],
    ['group', 'group.deleted', 'deleted a group'],
    ['unit', 'unit.updated', 'changed a team or division (deleted since)'],
    ['course', 'course.published', 'published a course (deleted since)'],
    ['video', 'video_upload.started', 'started to upload a video (deleted since)'],
    ['video', 'video_upload.refused', 'could not upload a video'],
    ['lesson_file', 'lesson_file.uploaded', 'uploaded a file (deleted since)'],
    ['lesson_file', 'lesson_file.refused', 'could not upload a file'],
    ['lti_tool', 'lti_tool.registered', 'added an outside tool (deleted since)'],
    ['scim_token', 'scim_token.created', 'created a directory connection (deleted since)'],
    ['library_item', 'library_item.created', 'added an item (deleted since) to the library'],
    ['person', 'role.given', 'gave a person (deleted since) the Manager role'],
    ['group_role_mapping', 'group_role_mapping.created', 'gave a sign-in group the Manager role'],
  ])('says what a %s without a name was (%s)', (type, action, expected) => {
    const subject = { ...PERSON, type, name: null, status: 'deleted' as const };
    expect(sentence(event({ action, subject, details: { role: 'manager' } }))).toBe(
      `Asha Rao ${expected}`,
    );
  });

  it('does not call a directory connection deleted because it has no name', () => {
    const subject = { ...PERSON, type: 'scim_token', name: null };
    expect(sentence(event({ action: 'scim_token.created', subject }))).toBe(
      'Asha Rao created a directory connection',
    );
  });

  it('tells a directory connection with no name by when it was made', () => {
    const madeAt = '2026-12-01T09:00:00.000Z';
    const unnamed = { ...PERSON, type: 'scim_token', name: null };
    const known = { [unnamed.id]: madeAt };
    expect(toActivity(event({ actor: unnamed }), READER, known)).toMatchObject({
      who: 'Directory connection made',
      whoMadeAt: madeAt,
      did: 'added',
      to: 'Li Wei',
      toMadeAt: null,
    });
    const created = event({ action: 'scim_token.created', subject: unnamed });
    expect(toActivity(created, READER, known)).toMatchObject({
      who: 'Asha Rao',
      whoMadeAt: null,
      did: 'created the directory connection',
      to: 'made',
      toMadeAt: madeAt,
    });
  });

  it('keeps the name a directory connection was given', () => {
    const subject = { ...PERSON, type: 'scim_token', name: 'Head office directory' };
    expect(sentence(event({ action: 'scim_token.revoked', subject }))).toBe(
      'Asha Rao turned off the directory connection Head office directory',
    );
  });

  it('has words for a kind this build cannot look up', () => {
    const subject = { ...PERSON, type: 'newer_kind', name: null, status: 'unknown' as const };
    expect(sentence(event({ action: 'newer_kind.created', subject }))).toBe(
      'Asha Rao made a change to something',
    );
  });

  it.each([
    ['unit', 'unit.created', 'created the team or division Sales (deleted since)'],
    ['unit', 'unit.deleted', 'deleted the team or division Sales'],
    ['course', 'course.published', 'published Sales (deleted since)'],
    ['job_role', 'job_role.deleted', 'deleted the job title Sales'],
    ['learning_path', 'learning_path.deleted', 'deleted the learning path Sales'],
    ['group', 'group.members_added', 'added people to the group Sales (deleted since)'],
  ])('names a deleted %s that kept its name (%s)', (type, action, expected) => {
    const subject = { ...PERSON, type, name: 'Sales', status: 'deleted' as const };
    expect(sentence(event({ action, subject }))).toBe(`Asha Rao ${expected}`);
  });

  it('does not say a company system is deleted when only the connection is', () => {
    const subject = { ...PERSON, type: 'connector', name: null, status: 'deleted' as const };
    const details = { provider: 'hubspot' };
    expect(sentence(event({ action: 'connector.connected', subject, details }))).toBe(
      'Asha Rao connected the LMS to HubSpot',
    );
  });

  it.each([
    ['enrolment.added', 'Asha Rao enrolled Li Wei in Fire safety'],
    ['enrolment.removed', 'Asha Rao took back the enrollment of Li Wei in Fire safety'],
  ])('says who was enrolled by hand, and in which course (%s)', (action, expected) => {
    const within = { ...PERSON, type: 'course', name: 'Fire safety' };
    const details = { courseId: within.id };
    expect(sentence(event({ action, details, within }))).toBe(expected);
  });

  it('has words for the course of an enrollment when it is gone', () => {
    const within = { ...PERSON, type: 'course', name: null, status: 'deleted' as const };
    const details = { courseId: within.id };
    expect(sentence(event({ action: 'enrolment.added', details, within }))).toBe(
      'Asha Rao enrolled Li Wei in a deleted course',
    );
  });

  it.each([
    ['group.person_added', 'Sales', 'Asha Rao added Li Wei to the group Sales'],
    ['group.person_removed', 'Sales', 'Asha Rao removed Li Wei from the group Sales'],
    ['group.person_added', null, 'Asha Rao added Li Wei to a group'],
  ])('says which group a person was put in or taken out of (%s, %s)', (action, name, expected) => {
    const within = { ...PERSON, type: 'group', name };
    const details = { groupId: within.id };
    expect(sentence(event({ action, details, within }))).toBe(expected);
  });

  it.each([
    ['badge.given', 'Asha Rao gave Li Wei the badge First aid'],
    ['badge.taken_back', 'Asha Rao took back from Li Wei the badge First aid'],
  ])('says which badge a person was given or lost (%s)', (action, expected) => {
    const within = { ...PERSON, type: 'badge', name: 'First aid' };
    const details = { badgeId: within.id };
    expect(sentence(event({ action, details, within }))).toBe(expected);
  });
});

describe('how many people a change was about', () => {
  const GROUP = { type: 'group', id: PERSON.id, status: 'active', name: 'Warehouse team' } as const;

  it.each([
    ['group.members_added', '12', 'Asha Rao added 12 people to the group Warehouse team'],
    ['group.members_added', '1', 'Asha Rao added 1 person to the group Warehouse team'],
    [
      'group.members_removed',
      '1200',
      'Asha Rao removed 1,200 people from the group Warehouse team',
    ],
  ])('counts them for %s (%s)', (action, people, expected) => {
    expect(sentence(event({ action, subject: GROUP, details: { people } }))).toBe(expected);
  });

  it.each([undefined, 'many'])('says no number for an older record (%s)', (people) => {
    const details: AuditEvent['details'] = people === undefined ? {} : { people };
    const given = event({ action: 'group.members_added', subject: GROUP, details });
    expect(sentence(given)).toBe('Asha Rao added people to the group Warehouse team');
  });
});

describe('the page a name leads to', () => {
  const { id } = PERSON;
  const href = (subject: Partial<AuditEvent['subject']>, may: readonly Permission[] = READER) =>
    toActivity(event({ subject: { ...PERSON, name: 'Li Wei', ...subject } }), may).href;

  it.each([
    ['person', `/admin/people/${id}`],
    ['group', `/admin/people/groups/${id}`],
    ['unit', `/admin/organisation?unit=${id}`],
    ['course', `/admin/courses/${id}`],
    ['organisation', null],
    ['constructor', null],
  ])('is the page of a %s', (type, expected) => {
    expect(href({ type })).toBe(expected);
  });

  it.each(['removed', 'deleted', 'revoked', 'unknown'] as const)(
    'is none for something that is %s',
    (status) => {
      expect(href({ status })).toBeNull();
    },
  );

  it('is none for a reader who may not open it', () => {
    expect(href({}, ['audit.read'])).toBeNull();
    expect(href({ type: 'course' }, ['audit.read', 'people.read'])).toBeNull();
  });
});

describe('the mark beside a change', () => {
  const mark = (action: string) => toActivity(event({ action }), READER).mark;

  it.each([
    ['role.given', 'shieldCheck'],
    ['unit.role_given', 'shieldCheck'],
    ['person.created', 'person'],
    ['group.members_added', 'users'],
    ['unit.created', 'orgTree'],
    ['course.published', 'bookOpen'],
    ['course.newer_than_this', 'bookOpen'],
    ['brand.look_changed', 'palette'],
    ['constructor', 'cog'],
  ])('shows what %s was about', (action, icon) => {
    expect(mark(action)).toEqual({ icon, ends: false });
  });

  it.each(['person.removed', 'person.deactivated', 'role.removed', 'course.deleted'])(
    'stands out when %s takes something away',
    (action) => {
      expect(mark(action).ends).toBe(true);
    },
  );

  it('tells a directory or a sign-in rule from a person', () => {
    const by = (actor: AuditEvent['actor'], details = {}) =>
      toActivity(event({ actor, details }), READER).automatic;
    expect(by({ ...PERSON, name: 'Asha Rao' })).toBe(false);
    expect(by({ ...PERSON, type: 'scim_token', name: 'Head office directory' })).toBe(true);
    expect(by(null, { mappingId: PERSON.id })).toBe(true);
    expect(by(null)).toBe(false);
  });
});
