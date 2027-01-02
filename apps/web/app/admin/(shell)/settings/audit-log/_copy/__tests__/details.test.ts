import { AUDIT_ACTIONS, type AuditAction, type AuditEvent } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { detailLines, type UnitNames } from '../details';

const ID = '11111111-1111-4111-8111-111111111101';
const ROLE = { role: 'manager', mappingId: ID };
const WEBHOOK = {
  webhookHost: 'hooks.example.test',
  webhookEvents: ['person.enrolled', 'course.completed'],
};
const RULE = { ruleId: ID, kind: 'group' };
const ASSIGNED = { assignmentId: ID, kind: 'unit', due: 'fixed' };
const MAPPING = { groupPath: '/Staff', role: 'manager', orgUnitId: ID };

/** Everything the API stores for each kind of change. A new kind has to be added here. */
const LESSON_MARK = { courseId: ID, itemId: ID, lesson: 'Intro', reason: 'On site' };
const STORED: Record<AuditAction, [type: string, details: AuditEvent['details']]> = {
  'scim_token.created': ['scim_token', {}],
  'scim_token.revoked': ['scim_token', {}],
  'group_role_mapping.created': ['group_role_mapping', MAPPING],
  'group_role_mapping.updated': [
    'group_role_mapping',
    {
      ...MAPPING,
      previousGroupPath: '/Old',
      previousRole: 'author',
      previousOrgUnitId: 'organisation',
    },
  ],
  'group_role_mapping.deleted': ['group_role_mapping', MAPPING],
  'group.created': ['group', {}],
  'group.updated': ['group', { changed: ['name', 'description', 'externalId'] }],
  'group.deleted': ['group', { name: 'Field sales', members: '3' }],
  'group.members_added': ['group', { people: '3' }],
  'group.members_removed': ['group', { people: '1' }],
  'group.person_added': ['person', { groupId: ID }],
  'group.person_removed': ['person', { groupId: ID }],
  'person.password_created': ['person', {}],
  'person.password_changed': ['person', {}],
  'person.two_step_on': ['person', {}],
  'person.two_step_off': ['person', {}],
  'person.google_linked': ['person', {}],
  'person.google_unlinked': ['person', {}],
  'person.account_disconnected': ['person', { provider: 'google_drive' }],
  'person.calendar_link_made': ['person', {}],
  'person.calendar_link_renewed': ['person', {}],
  'person.calendar_link_ended': ['person', {}],
  'person.notice_choice_changed': [
    'person',
    { notice: 'course_due', channel: 'email', choice: 'off' },
  ],
  'person.removed': ['person', {}],
  'person.restored': ['person', {}],
  'person.created': ['person', {}],
  'person.imported': ['person', { added: '2', updated: '3', existing: '1' }],
  'person.updated': [
    'person',
    {
      changed: [
        'displayName',
        'email',
        'userName',
        'name',
        'externalId',
        'invite',
        'ownFields',
        'directManager',
        'startDate',
      ],
      ownFields: [ID],
    },
  ],
  'person.deactivated': ['person', {}],
  'person.data_exported': ['person', {}],
  'person.reactivated': ['person', { status: 'invited' }],
  'badge.created': ['badge', {}],
  'badge.changed': ['badge', { changed: ['name', 'about', 'shape', 'active', 'goal'] }],
  'badge.deleted': ['badge', { name: 'First aid' }],
  'badge.given': ['person', { badgeId: ID }],
  'badge.taken_back': ['person', { badgeId: ID }],
  'badge.page_opened': ['person', { badgeId: ID }],
  'badge.page_closed': ['person', { badgeId: ID }],
  'company_policy.created': ['company_policy', {}],
  'company_policy.published': ['company_policy', { policyVersion: '2', acceptAgain: 'yes' }],
  'company_policy.changed': ['company_policy', { changed: ['title', 'content', 'mustAccept'] }],
  'company_policy.stopped': ['company_policy', {}],
  'company_policy.deleted': ['company_policy', { name: 'Code of conduct' }],
  'company_policy.people_exported': ['company_policy', { lines: '4' }],
  'saved_report.created': ['saved_report', {}],
  'saved_report.changed': ['saved_report', { changed: ['name', 'unitId', 'fields', 'shared'] }],
  'saved_report.deleted': ['saved_report', {}],
  'saved_report.exported': ['saved_report', { lines: '4' }],
  'saved_report.email_changed': ['saved_report', { every: 'week' }],
  'calendar_event.created': ['calendar_event', {}],
  'calendar_event.changed': ['calendar_event', { changed: ['title', 'time', 'where'] }],
  'calendar_event.deleted': ['calendar_event', { name: 'Town hall' }],
  'community.turned_on': ['organisation', {}],
  'community.turned_off': ['organisation', {}],
  'community.post_removed': ['organisation', {}],
  'community.post_closed': ['organisation', {}],
  'community.post_opened': ['organisation', {}],
  'community.post_pinned': ['organisation', {}],
  'community.post_unpinned': ['organisation', {}],
  'community.reports_closed': ['organisation', {}],
  'role.exported': ['organisation', { lines: '4' }],
  'role.given': ['person', ROLE],
  'role.removed': ['person', ROLE],
  'lti_tool.registered': ['lti_tool', {}],
  'lti_tool.changed': [
    'lti_tool',
    {
      changed: [
        'name',
        'loginUrl',
        'redirectUris',
        'jwksUrl',
        'publicJwk',
        'targetLinkUri',
        'custom',
        'allowedFields',
        'roster',
      ],
    },
  ],
  'lti_tool.removed': ['lti_tool', {}],
  'lti_tool.roster_read': ['lti_tool', { courseId: ID }],
  'addon.updated': [
    'lti_tool',
    { addonDomain: 'quiz.example.test', toldFields: ['name'], readsPeople: 'off' },
  ],
  'addon.paused': ['lti_tool', {}],
  'addon.resumed': ['lti_tool', {}],
  'addon.installed': [
    'lti_tool',
    { addonDomain: 'quiz.example.test', toldFields: ['name', 'email'], readsPeople: 'names' },
  ],
  'lti_key.rotated': ['lti_platform_key', {}],
  'webhook.added': ['organisation', WEBHOOK],
  'webhook.changed': ['organisation', WEBHOOK],
  'webhook.secret_renewed': ['organisation', { webhookHost: 'hooks.example.test' }],
  'webhook.removed': ['organisation', { webhookHost: 'hooks.example.test' }],
  'webhook.tested': ['organisation', { webhookHost: 'hooks.example.test' }],
  'lesson_file.uploaded': ['lesson_file', { contentType: 'application/pdf' }],
  'lesson_file.refused': ['lesson_file', {}],
  'video_upload.started': ['video', {}],
  'video_upload.cancelled': ['video', {}],
  'video_upload.refused': ['video', { reason: 'not_a_video' }],
  'video_captions.added': ['video', { language: 'de' }],
  'video_captions.replaced': ['video', { language: 'de' }],
  'video_captions.removed': ['video', { language: 'de' }],
  'course.video_attached': [
    'course',
    { videoId: ID, replacedVideoId: ID, contentType: 'video/mp4' },
  ],
  'course.video_detached': ['course', { videoId: ID }],
  'unit.role_given': ['person', { ...ROLE, unitId: ID }],
  'unit.role_removed': ['person', { ...ROLE, unitId: ID }],
  'organisation.language_changed': ['organisation', { language: 'es' }],
  'course_emails.changed': ['organisation', { courseEmails: 'on' }],
  'reminders.changed': [
    'organisation',
    {
      reminders: 'on',
      daysBefore: ['7', '1'],
      daysAfter: [],
      managerEmails: 'off',
      completionEmails: 'on',
    },
  ],
  'course_backups.changed': ['organisation', { courseFiles: 'weekly', filesKept: '4' }],
  'ai_coach.changed': [
    'organisation',
    { changed: ['coachOn', 'coachMemory', 'coachName', 'coachLink', 'coachPicture'] },
  ],
  'brand.look_changed': ['organisation', {}],
  'brand.font_licensed': ['organisation', { fontSlot: '1', fontVersion: ID }],
  'brand.font_removed': ['organisation', { fontSlot: '1', fontVersion: ID }],
  'brand.logo_changed': ['organisation', {}],
  'brand.logo_removed': ['organisation', {}],
  'brand.icon_changed': ['organisation', {}],
  'brand.icon_removed': ['organisation', {}],
  'brand.background_changed': ['organisation', {}],
  'brand.background_removed': ['organisation', {}],
  'brand.sign_in_picture_changed': ['organisation', {}],
  'brand.sign_in_picture_removed': ['organisation', {}],
  'brand.admin_home_picture_changed': ['organisation', {}],
  'brand.admin_home_picture_removed': ['organisation', {}],
  'brand.desktop_changed': ['organisation', {}],
  'brand.theme_changed': ['organisation', {}],
  'brand.layout_changed': ['organisation', {}],
  'course.created': ['course', { copiedFrom: ID }],
  'course.updated': [
    'course',
    { changed: ['title', 'description', 'category', 'thumbnailUrl', 'content'] },
  ],
  'course.published': ['course', {}],
  'course.unpublished': ['course', {}],
  'course.deleted': ['course', { name: 'Field sales', ruleIds: [ID], pathIds: [ID] }],
  'course.restored': ['course', {}],
  'course.item_restored': ['course', { itemId: ID }],
  'course.deleted_for_good': ['course', { name: 'Field sales' }],
  'course.scorm_package_added': ['course', { version: '1', scormVersion: '1.2', itemId: ID }],
  'course.cmi5_package_added': ['course', { version: '1', itemId: ID }],
  'course.survey_changed': ['course', { changed: ['enabled', 'withNames', 'questions'] }],
  'community.course_turned_on': ['course', {}],
  'community.course_turned_off': ['course', {}],
  'community.course_post_removed': ['course', {}],
  'community.course_post_closed': ['course', {}],
  'community.course_post_opened': ['course', {}],
  'community.course_post_pinned': ['course', {}],
  'community.course_post_unpinned': ['course', {}],
  'community.course_reports_closed': ['course', {}],
  'course.wiki_started': ['course', {}],
  'course.announcement_added': ['course', { title: 'New lesson' }],
  'course.announcement_changed': ['course', { title: 'New lesson' }],
  'course.announcement_deleted': ['course', { title: 'New lesson' }],
  'course.term_added': ['course', { title: 'Margin' }],
  'course.term_changed': ['course', { title: 'Margin' }],
  'course.term_deleted': ['course', { title: 'Margin' }],
  'course.term_declined': ['course', {}],
  'course.modules_changed': [
    'course',
    {
      modulesAdded: '1',
      modulesChanged: '1',
      modulesRemoved: '0',
      itemsAdded: '2',
      itemsChanged: '0',
      itemsRemoved: '3',
    },
  ],
  'course.backup_downloaded': ['course', {}],
  'course.backup_deleted': ['course', { name: 'Fire safety' }],
  'course.exported': ['course', { modules: '2', lessons: '12' }],
  'course.shared_with_lms': ['course', {}],
  'course.lms_sharing_changed': [
    'course',
    {
      changed: [
        'name',
        'issuer',
        'clientId',
        'deploymentId',
        'authenticationUrl',
        'tokenUrl',
        'jwksUrl',
        'sendScores',
      ],
    },
  ],
  'course.lms_sharing_ended': ['course', {}],
  'course.learners_exported': ['course', { filter: 'late', rows: '3' }],
  'course.group_added': ['course', { courseGroup: 'Morning class', people: '3' }],
  'course.group_changed': [
    'course',
    {
      courseGroup: 'Morning class',
      previousCourseGroup: 'Early class',
      peopleAdded: '2',
      peopleRemoved: '1',
    },
  ],
  'course.group_deleted': ['course', { courseGroup: 'Morning class', people: '3' }],
  'course.group_set_added': ['course', { groupSet: 'Day classes', groups: '2' }],
  'course.group_set_changed': [
    'course',
    { groupSet: 'Day classes', previousGroupSet: 'Classes', groups: '3' },
  ],
  'course.group_set_deleted': ['course', { groupSet: 'Day classes', groups: '3' }],
  'course.category_renamed': [
    'organisation',
    { category: 'Field sales', previousCategory: 'Sales', courses: '5' },
  ],
  'course.picture_ordered': ['course', { asked: 'new_course' }],
  'course.session_date_added': ['course', { itemId: ID, startsAt: '2027-05-04T08:00:00.000Z' }],
  'course.session_date_changed': ['course', { itemId: ID, startsAt: '2027-05-04T08:00:00.000Z' }],
  'course.session_date_canceled': ['course', { itemId: ID, startsAt: '2027-05-04T08:00:00.000Z' }],
  'enrolment.attendance_marked': ['person', { courseId: ID, mark: 'absent' }],
  'enrolment.added': ['person', { courseId: ID }],
  'enrolment.several_added': ['organisation', { people: '12', courses: '3', enrolments: '30' }],
  'enrolment.removed': ['person', { courseId: ID, keptBy: 'rule' }],
  'enrolment.due_changed': ['person', { courseId: ID, due: 'fixed' }],
  'enrolment.waitlisted': ['person', { courseId: ID }],
  'enrolment.declined': ['person', { courseId: ID }],
  'course.due_dates_changed': ['course', { people: '12', due: 'fixed' }],
  'enrolment.marked_complete': ['person', { courseId: ID, day: '2026-12-01', reason: 'On site' }],
  'enrolment.mark_removed': ['person', { courseId: ID }],
  'enrolment.lesson_marked': ['person', LESSON_MARK],
  'enrolment.lesson_mark_removed': ['person', { courseId: ID, itemId: ID, lesson: 'Intro' }],
  'enrolment.renewed': ['person', { courseId: ID }],
  'enrolment.entry_approved': ['person', { courseId: ID, itemId: ID }],
  'enrolment.entry_removed': ['person', { courseId: ID, itemId: ID }],
  'enrolment.grade_corrected': ['person', { courseId: ID }],
  'enrolment.hand_in_reviewed': ['person', { courseId: ID, decision: 'revise' }],
  'enrolment.peer_review_given': ['person', { courseId: ID }],
  'enrolment.peer_review_removed': ['person', { courseId: ID }],
  'enrolment.end_changed': ['person', { courseId: ID, from: 'none', to: '2027-01-14' }],
  'enrolment.exported': ['organisation', { filter: 'late', lines: '3', unitId: ID }],
  'enrolment_rule.created': ['course', RULE],
  'enrolment_rule.deleted': ['course', RULE],
  'enrolment_rule.due_changed': ['course', { ...RULE, due: 'relative' }],
  'enrolment_rule.category_added': ['organisation', { category: 'Safety', kind: 'group' }],
  'enrolment_rule.category_removed': ['organisation', { category: 'Safety', kind: 'group' }],
  'learning_path.created': ['learning_path', {}],
  'learning_path.updated': ['learning_path', { changed: ['title', 'description'] }],
  'learning_path.deleted': ['learning_path', { name: 'Field sales' }],
  'learning_path.courses_set': ['learning_path', {}],
  'learning_path.assigned': ['learning_path', ASSIGNED],
  'learning_path.assignment_changed': ['learning_path', ASSIGNED],
  'learning_path.unassigned': ['learning_path', ASSIGNED],
  'library_item.created': ['library_item', {}],
  'library_item.updated': [
    'library_item',
    { changed: ['title', 'description', 'content', 'thumbnail'] },
  ],
  'library_item.archived': ['library_item', {}],
  'library_item.restored': ['library_item', {}],
  'question.created': ['question', {}],
  'question.updated': ['question', {}],
  'question.archived': ['question', {}],
  'question.restored': ['question', {}],
  'skill.created': ['skill', {}],
  'skill.renamed': ['skill', {}],
  'unit.created': ['unit', {}],
  'notification_group.saved': ['notification_group', { name: 'West' }],
  'notification_group.renamed': ['notification_group', { name: 'North' }],
  'notification_group.deleted': ['notification_group', { name: 'North' }],
  'notification.reminded': ['notification', { title: 'News' }],
  'notification.created': ['notification', { title: 'Welcome' }],
  'notification.deleted': ['notification', { title: 'Welcome' }],
  'job_role.created': ['job_role', {}],
  'job_role.renamed': ['job_role', {}],
  'job_role.deleted': ['job_role', { name: 'Dock worker' }],
  'job_role.targets_updated': ['job_role', {}],
  'person.job_title_changed': ['person', {}],
  'person.prior_learning_added': ['person', { priorLearningId: ID }],
  'person.prior_learning_file_added': ['person', { priorLearningId: ID }],
  'person.prior_learning_removed': ['person', { priorLearningId: ID }],
  'person.prior_learning_accepted': ['person', { priorLearningId: ID }],
  'person.prior_learning_declined': ['person', { priorLearningId: ID }],
  'person.skill_plan_changed': ['person', {}],
  'own_field.created': ['own_field', {}],
  'own_field.updated': [
    'own_field',
    { changed: ['name', 'managersSee', 'isUnique', 'options'], people: '3' },
  ],
  'own_field.deleted': ['own_field', { name: 'Cost center', people: '3' }],
  'own_field.reordered': ['organisation', {}],
  'messages.turned_on': ['organisation', {}],
  'messages.turned_off': ['organisation', {}],
  'messages.reports_read': ['organisation', {}],
  'messages.report_closed': ['organisation', {}],
  'unit.updated': ['unit', { changed: ['name', 'kind', 'parentId'] }],
  'unit.deleted': ['unit', { name: 'Field sales' }],
  'unit.member_added': ['person', { unitId: ID }],
  'unit.member_removed': ['person', { unitId: ID }],
  'connector.connected': ['connector', { provider: 'hubspot' }],
  'connector.disconnected': ['connector', { provider: 'hubspot' }],
  'connector.own_connected': ['connector', { provider: 'google_drive' }],
  'connector.own_disconnected': ['connector', { provider: 'google_drive' }],
  'connector_app.saved': ['connector_app', { provider: 'google_drive' }],
  'connector_app.removed': ['connector_app', { provider: 'google_drive', disconnected: '3' }],
  'ai_provider.saved': [
    'ai_provider',
    { provider: 'azure_openai', changed: ['key', 'model', 'endpoint'] },
  ],
  'ai_provider.removed': ['ai_provider', { provider: 'openai' }],
  'ai_provider.chosen': ['ai_provider', { provider: 'openai' }],
  'ai_provider.new_course_pictures_set': ['organisation', { pictures: 'on' }],
  'ai_provider.lesson_explanations_set': ['organisation', { explanations: 'on' }],
  'creatium.key_saved': ['organisation', {}],
  'creatium.key_removed': ['organisation', {}],
  'creatium.course_asked': ['organisation', {}],
  'meeting_server.saved': ['organisation', { changed: ['address', 'secret'] }],
  'meeting_server.removed': ['organisation', {}],
  'background_job.retry_requested': ['organisation', { job: 'mail' }],
  'mail_settings.saved': ['organisation', { host: 'smtp.example.test', sender: 'a@example.test' }],
  'mail_settings.removed': [
    'organisation',
    { host: 'smtp.example.test', sender: 'a@example.test' },
  ],
  'mcp.settings_updated': [
    'organisation',
    {
      changed: ['enabled', 'chatgpt', 'claude', 'tools'],
      toolsOff: ['learning', 'courses'],
      toolsOn: ['people', 'progress'],
    },
  ],
  'context_policy.updated': [
    'course',
    {
      allowedFields: ['role', 'team', 'skills', 'accounts', 'deals', 'docs', 'tickets'],
      previousAllowedFields: [],
    },
  ],
  'organisation.created': ['organisation', {}],
  'organisation.closed': ['organisation', {}],
  'organisation.reopened': ['organisation', {}],
  'organisation.renamed': ['organisation', {}],
  'organisation.course_requests_changed': ['organisation', { managersAnswer: 'on' }],
  'organisation.move_code_made': ['organisation', {}],
  'organisation.move_connected': ['organisation', {}],
  'organisation.move_paused': ['organisation', {}],
  'organisation.move_finished': ['organisation', {}],
  'organisation.move_canceled': ['organisation', {}],
  'organisation.moved_here': ['organisation', {}],
  'organisation.sign_in_service_set': ['organisation', {}],
  'organisation.sign_in_service_removed': ['organisation', {}],
  'organisation.registration_changed': [
    'organisation',
    { changed: ['registration', 'approval', 'domains'] },
  ],
  'organisation.registration_declined': ['organisation', {}],
  'person.joined': ['person', {}],
  'organisation.account_released': ['organisation', { account: ID }],
  'organisation.setup_completed': [
    'organisation',
    { changed: ['name', 'signIn', 'people', 'content'] },
  ],
};
// A detail without words: "itemsAdded: 0", or a field such as "thumbnailUrl".
const RAW = /^[a-z]\w*: |\b[a-z]+[A-Z]\w*|\b[a-z]+_[a-z]+/;

const linesOf = (details: AuditEvent['details'], units: UnitNames = {}, type = 'person') =>
  detailLines({ details, subject: { type, id: ID, name: null, status: 'active' } }, units);

describe('the details of a record', () => {
  it('names the order of the lessons of a course as a change', () => {
    expect(linesOf({ changed: ['inOrder'] }, {}, 'course')).toEqual(['Changed: lesson order']);
    expect(linesOf({ changed: ['outlineLayout'] }, {}, 'course')).toEqual([
      'Changed: how learners see the lessons',
    ]);
  });

  it('names changed fields, roles and statuses in plain words', () => {
    expect(linesOf({ changed: ['displayName', 'email'] })).toEqual(['Changed: name, email']);
    expect(linesOf({ changed: ['isUnique'] }, {}, 'own_field')).toEqual([
      'Changed: whether two people can have the same value',
    ]);
    expect(linesOf({ role: 'it_admin' })).toEqual(['Role: Admin']);
    expect(linesOf({ provider: 'hubspot' })).toEqual(['Connector: HubSpot']);
    expect(linesOf({ provider: 'google', changed: ['key'] })).toEqual([
      'Provider: Google Gemini',
      'Changed: key',
    ]);
    expect(linesOf({ status: 'invited' })).toEqual(['Has not signed in yet']);
    expect(linesOf({ notice: 'course_due', channel: 'email', choice: 'off' })).toEqual([
      'About: Due dates',
      'Sent by: email',
      'Now: off',
    ]);
    expect(linesOf({})).toEqual([]);
  });

  it('says where a webhook sends and when, and does not call it a mail server', () => {
    expect(linesOf(WEBHOOK, {}, 'organisation')).toEqual([
      'Sent to: hooks.example.test',
      'Sent when: Person enrolled, Course completed',
    ]);
    expect(linesOf({ webhookEvents: ['something_new'] })).toEqual(['Sent when: something_new']);
    expect(linesOf({ webhookIds: 'directory' })).toEqual(['Ids for people: of the directory sync']);
  });

  it('says what an add-on was allowed when it was installed', () => {
    const agreed = { addonDomain: 'quiz.example.test', toldFields: ['name', 'email'] };
    expect(linesOf({ ...agreed, readsPeople: 'names' }, {}, 'lti_tool')).toEqual([
      'Add-on: quiz.example.test',
      'Told about a learner: name, email address',
      'People in a course: names only',
    ]);
    expect(linesOf({ toldFields: [], readsPeople: 'off' })).toEqual([
      'People in a course: not allowed',
    ]);
  });

  it('names the groups of tools an admin turned off and on for assistants', () => {
    const details = { changed: ['tools'], toolsOff: ['people', 'progress'], toolsOn: ['courses'] };
    expect(linesOf(details, {}, 'organisation')).toEqual([
      'Changed: what assistants can do',
      'Turned off: People and teams; Progress and reports',
      'Turned on: Courses',
    ]);
    expect(linesOf({ toolsOff: ['something_new'] })).toEqual(['Turned off: something_new']);
  });

  it('says why a video was refused, and keeps the ids of videos to itself', () => {
    const refused = (reason: string) => linesOf({ reason }, {}, 'video');
    expect(refused('codec')).toEqual(['Why: browsers cannot play it']);
    expect(refused('no_place')).toEqual(['Why: its module, lesson or course was removed']);
    expect(refused('item_changed')).toEqual([
      'Why: its lesson was changed after the upload started',
    ]);
    expect(refused('something_new')).toEqual(['Why: something_new']);
    const attached = { videoId: 'v2', replacedVideoId: 'v1', contentType: 'video/mp4' };
    expect(linesOf(attached)).toEqual([]);
  });

  it.each([
    ['group', 'Enrolls: a group'],
    ['unit', 'Enrolls: a team or division'],
    ['organisation', 'Enrolls: everyone'],
  ])('says who an enrolment rule for a %s covers, without its id', (kind, words) => {
    const ruleId = '11111111-1111-4111-8111-111111111109';
    expect(linesOf({ ruleId, kind })).toEqual([words]);
  });

  it('says that a rule is for whoever finishes another course, without the ids', () => {
    const afterCourseId = '11111111-1111-4111-8111-111111111107';
    expect(linesOf({ ...RULE, kind: 'course', afterCourseId })).toEqual([
      'Enrolls: whoever finishes another course',
    ]);
  });

  it.each([
    ['none', '2027-01-14', ['Before: no end', 'Access ends: 14 Jan 2027']],
    ['2027-01-14', 'none', ['Before: 14 Jan 2027', 'Access ends: no end']],
  ])('says when access ended before, %s, and ends now, %s', (from, to, said) => {
    expect(linesOf({ from, to }, {}, 'person')).toEqual(said);
  });

  it.each([
    ['person', 'none', 'Assigned to: a person', 'No due date'],
    ['group', 'fixed', 'Assigned to: a group', 'Due on a fixed date'],
    ['unit', 'relative', 'Assigned to: a team or division', 'Due a number of days after it starts'],
    ['organisation', 'none', 'Assigned to: everyone', 'No due date'],
  ])(
    'says who a learning path is assigned to (%s), and how it is due (%s)',
    (kind, due, ...said) => {
      const assignmentId = '11111111-1111-4111-8111-111111111108';
      expect(linesOf({ assignmentId, kind, due }, {}, 'learning_path')).toEqual(said);
    },
  );

  it('says which team or division a role is in, and when a sign-in group gave it', () => {
    const details = { role: 'manager', mappingId: 'm1', unitId: 'u1' };
    expect(linesOf(details, { u1: 'Sales' })).toEqual([
      'Role: Manager',
      'From a sign-in group',
      'Where: Sales',
    ]);
    expect(linesOf({ unitId: 'u1' })).toEqual(['Where: one team or division']);
  });

  it('names the course a person was enrolled in, and what keeps them enrolled', () => {
    const subject = { type: 'person', id: ID, name: 'Li Wei', status: 'active' } as const;
    const within = { ...subject, type: 'course', name: 'Fire safety' };
    const details = { courseId: ID };
    expect(detailLines({ details, subject, within })).toEqual(['Course: Fire safety']);
    expect(detailLines({ details: { ...details, keptBy: 'rule' }, subject, within })).toEqual([
      'Course: Fire safety',
      'Still enrolled by an enrollment rule',
    ]);
    expect(linesOf({ ...details, keptBy: 'path' })).toEqual([
      'Course: a course',
      'Still enrolled by a learning path',
    ]);
  });

  it('says the day and the reason of a course marked as completed, word for word', () => {
    // The last is also the code of a video that was refused.
    for (const reason of ['Attended the class on site', 'codec']) {
      expect(linesOf({ day: '2026-12-01', reason })).toEqual([
        'Completed on 1 December 2026',
        `Why: ${reason}`,
      ]);
    }
  });

  it('says both names of a category and how many courses it is on, also when only a capital changed', () => {
    const details = { category: 'Sales', previousCategory: 'sales', courses: '1' };
    expect(linesOf(details, {}, 'organisation')).toEqual([
      'Category: Sales',
      'Category before: sales',
      '1 course',
    ]);
    expect(linesOf({ ...details, courses: '5' }, {}, 'organisation')).toContain('5 courses');
  });

  it('names the course that another is a copy of', () => {
    const subject = {
      type: 'course',
      id: ID,
      name: 'Copy of Fire safety',
      status: 'active',
    } as const;
    const within = { ...subject, name: 'Fire safety' };
    expect(detailLines({ details: { copiedFrom: ID }, subject, within })).toEqual([
      'Copied from: Fire safety',
    ]);
  });

  it('says how much was in the file of a course, taken along or brought in', () => {
    expect(linesOf({ modules: '2', lessons: '12' }, {}, 'course')).toEqual([
      '2 modules and 12 items in the file',
    ]);
    expect(linesOf({ modules: '0', lessons: '1' }, {}, 'course')).toEqual(['1 item in the file']);
  });

  it('says how many people a group change was about, and which group for one person', () => {
    expect(linesOf({ people: '3' }, {}, 'group')).toEqual(['3 people']);
    expect(linesOf({ name: 'Wardens', members: '1' }, {}, 'group')).toEqual(['Had 1 person in it']);
    expect(linesOf({ name: 'Wardens', members: '0' }, {}, 'group')).toEqual([]);
    expect(linesOf({ changed: ['name', 'externalId'] }, {}, 'group')).toEqual([
      'Changed: name, directory id',
    ]);
    const subject = { type: 'person', id: ID, name: 'Li Wei', status: 'active' } as const;
    const within = { ...subject, type: 'group', name: null, status: 'deleted' as const };
    expect(detailLines({ details: { groupId: ID }, subject, within })).toEqual([
      'Group: a deleted group',
    ]);
  });

  it('says what changed about a team or division in its own words', () => {
    const details = { changed: ['name', 'kind', 'parentId'] };
    expect(linesOf(details, {}, 'unit')).toEqual([
      'Changed: name, type, place in the organization',
    ]);
    expect(linesOf({ changed: ['name'] })).toEqual(['Changed: full name']);
  });

  it.each([
    ['all', '1', ['Everyone, now or before', '1 person in the file']],
    ['finished', '12', ['Only people who are done', '12 people in the file']],
    ['late', '0', ['Only people who are overdue', '0 people in the file']],
    ['not_finished', '2', ['Only people who are not done', '2 people in the file']],
    ['not_started', '1', ['Only people who have not started', '1 person in the file']],
    ['newer', '2', ['Only: newer', '2 people in the file']],
  ])('says which learners were saved as a file (%s)', (filter, rows, lines) => {
    expect(linesOf({ filter, rows }, {}, 'course')).toEqual(lines);
  });

  it('says of which team or group the learners in a file are', () => {
    const file = { filter: 'late', rows: '3' };
    expect(linesOf({ ...file, unitId: 'u1' }, { u1: 'Sales' }, 'course')).toContain('Where: Sales');
    const subject = { type: 'course', id: ID, name: 'Fire safety', status: 'active' } as const;
    const within = { type: 'group', id: ID, name: 'Field sales', status: 'active' } as const;
    const details = { ...file, groupId: ID };
    expect(detailLines({ details, subject, within }, {})).toContain('Group: Field sales');
  });

  it('says which learners of every course were saved as a file, and of which team', () => {
    expect(linesOf({ filter: 'late', lines: '1' }, {}, 'organisation')).toEqual([
      'Only people who are overdue',
      '1 line in the file',
    ]);
    const ofOneTeam = { filter: 'all', lines: '12', unitId: 'u1' };
    expect(linesOf(ofOneTeam, { u1: 'Sales' }, 'organisation')).toEqual([
      'Everyone, now or before',
      '12 lines in the file',
      'Where: Sales',
    ]);
  });

  it('says what changed about a course in its own words', () => {
    const details = { changed: ['title', 'category', 'thumbnailUrl', 'content'] };
    expect(linesOf(details, {}, 'course')).toEqual(['Changed: name, category, picture, content']);
  });

  it('says which rules and learning paths a course was taken out of, if any', () => {
    expect(linesOf({ ruleIds: ['r1', 'r2'], pathIds: ['p1'] }, {}, 'course')).toEqual([
      'Enrollment rules removed: r1, r2',
      'Taken out of learning paths: p1',
    ]);
    expect(linesOf({ ruleIds: [], pathIds: [] }, {}, 'course')).toEqual([]);
  });

  it('says what changed about an outside tool in its own words', () => {
    const details = { changed: ['name', 'redirectUris', 'jwksUrl', 'allowedFields'] };
    expect(linesOf(details, {}, 'lti_tool')).toEqual([
      'Changed: name, return addresses, key address, what it may know about learners',
    ]);
  });

  it('says how often course files are made, and how many of each course stay', () => {
    const said = (details: AuditEvent['details']) => linesOf(details, {}, 'organisation');
    expect(said({ courseFiles: 'monthly', filesKept: '4' })).toEqual([
      'Automatic course files: monthly',
      'Files kept of each course: 4',
    ]);
    expect(said({ courseFiles: 'off' })).toEqual(['Automatic course files: off']);
  });

  it.each(['on', 'off'])('says when weekly emails to team managers are %s', (stands) => {
    const details = { managerEmails: stands, completionEmails: stands };
    expect(linesOf(details, {}, 'organisation')).toEqual([
      `Weekly emails to team managers about who is late: ${stands}`,
      `Weekly emails to team managers about who finished: ${stands}`,
    ]);
  });

  it('names the settings changed during setup', () => {
    const details = { changed: ['name', 'signIn', 'people', 'content'] };
    expect(linesOf(details, {}, 'organisation')).toEqual([
      'Changed: organization name, sign-in, people, content',
    ]);
    expect(linesOf({ changed: [] }, {}, 'organisation')).toEqual([]);
  });

  it('says what a rule for a sign-in group was before, for what changed only', () => {
    const details = {
      groupPath: '/Staff',
      role: 'manager',
      orgUnitId: 'u1',
      previousGroupPath: '/Staff',
      previousRole: 'author',
      previousOrgUnitId: 'organisation',
    };
    expect(linesOf(details, { u1: 'Sales' })).toEqual([
      'Group: /Staff',
      'Role: Manager',
      'Covers: Sales',
      'Role before: Creator',
      'Covered before: the whole organization',
    ]);
  });

  it('says what a coach may read now and could read before', () => {
    const details = {
      allowedFields: ['role', 'team', 'skills', 'accounts'],
      previousAllowedFields: ['docs', 'tickets', 'deals'],
    };
    expect(linesOf(details, {}, 'course')).toEqual([
      'May read: job role, teams, skills to work on, accounts',
      'Could read before: documents, support tickets, deals',
    ]);
    expect(linesOf({ allowedFields: ['role'], previousAllowedFields: [] }, {}, 'course')).toEqual([
      'May read: job role',
      'Could read before: nothing',
    ]);
  });

  it('does not repeat the name a deletion kept, which stands beside it already', () => {
    expect(linesOf({ name: 'Field sales' }, {}, 'unit')).toEqual([]);
  });

  it('shows a detail this build does not know by its own name', () => {
    expect(linesOf({ constructor: 'a', scope: ['b', 'c'] })).toEqual([
      'constructor: a',
      'scope: b, c',
    ]);
  });

  it('counts what changed in the modules, and leaves the zeros out', () => {
    const none = {
      itemsAdded: '0',
      itemsChanged: '0',
      itemsRemoved: '0',
      modulesAdded: '0',
      modulesChanged: '0',
      modulesRemoved: '0',
    };
    expect(linesOf({ ...none, modulesAdded: '1', itemsAdded: '1' }, {}, 'course')).toEqual([
      '1 module and 1 item added',
    ]);
    expect(
      linesOf({ ...none, modulesChanged: '2', itemsAdded: '3', itemsRemoved: '1' }, {}, 'course'),
    ).toEqual(['3 items added', '2 modules changed', '1 item removed']);
    expect(linesOf(none, {}, 'course')).toEqual([]);
  });

  it.each([
    ['12', '1', ['12 people added', '1 person was already here']],
    ['1', '0', ['1 person added']],
    ['0', '3', ['3 people were already here']],
  ])('counts the people of a file (%s new, %s known)', (added, existing, said) => {
    expect(linesOf({ added, existing }, {}, 'organisation')).toEqual(said);
  });

  it('counts the people a file changed', () => {
    expect(linesOf({ added: '1', updated: '2', existing: '0' }, {}, 'organisation')).toEqual([
      '1 person added',
      '2 people changed',
    ]);
  });

  it('says how often somebody gets a report by email', () => {
    const said = ['week', 'month', 'never'].map((every) => linesOf({ every }, {}, 'saved_report'));
    expect(said).toEqual([
      ['They get it by email every week'],
      ['They get it by email every month'],
      ['They get no more emails about it'],
    ]);
  });

  it('says which package was added', () => {
    expect(linesOf({ prerequisite: 'followed' }, {}, 'course')).toEqual(['Lesson rule followed']);
    expect(linesOf({ version: '2', scormVersion: '2004' }, {}, 'course')).toEqual([
      'Package version 2',
      'SCORM 2004',
    ]);
    expect(linesOf({ scormVersion: 'ims' }, {}, 'course')).toEqual(['IMS content package']);
    expect(linesOf({ scormVersion: 'h5p' }, {}, 'course')).toEqual(['Interactive content (H5P)']);
    expect(linesOf({ itemId: ID, version: '1' }, {}, 'course')).toEqual([
      'For one item of the course',
      'Package version 1',
    ]);
  });

  it.each([
    [
      'library_item',
      ['title', 'description', 'content', 'thumbnail'],
      'name, description, content, picture',
    ],
    ['learning_path', ['title', 'description'], 'name, description'],
    [
      'organisation',
      ['enabled', 'chatgpt', 'claude'],
      'access for the organization, ChatGPT, Claude',
    ],
    ['person', ['invite'], 'invitation'],
  ])('says what changed about a %s in its own words', (type, changed, said) => {
    expect(linesOf({ changed }, {}, type)).toEqual([`Changed: ${said}`]);
  });

  it('shows no stored name of a detail for any kind of change the contract lists', () => {
    expect(Object.keys(STORED).sort()).toEqual([...AUDIT_ACTIONS].sort());
    const raw = Object.entries(STORED).flatMap(([action, [type, details]]) =>
      linesOf(details, {}, type)
        .filter((line) => RAW.test(line))
        .map((line) => `${action}: ${line}`),
    );
    expect(raw).toEqual([]);
  });
});
