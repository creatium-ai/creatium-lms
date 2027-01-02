import { AUDIT_ACTIONS, AUDIT_LIMITS } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { ACTION_GROUPS, GROUP_KEYS, GROUP_LABELS, newAction } from '../actions';

describe('what the log calls each change', () => {
  it('spells out the name of an action this build does not know, and no other', () => {
    expect(newAction('certificate.issued')).toBe('Certificate issued');
    expect(AUDIT_ACTIONS.filter((action) => newAction(action) !== null)).toEqual([]);
  });

  it('lets the log be filtered by what was done to courses', () => {
    expect([...ACTION_GROUPS.courses].sort()).toEqual([
      'course.announcement_added',
      'course.announcement_changed',
      'course.announcement_deleted',
      'course.category_renamed',
      'course.created',
      'course.deleted',
      'course.deleted_for_good',
      'course.due_dates_changed',
      'course.item_restored',
      'course.learners_exported',
      'course.modules_changed',
      'course.picture_ordered',
      'course.published',
      'course.restored',
      'course.survey_changed',
      'course.unpublished',
      'course.updated',
      'course.wiki_started',
    ]);
    expect(GROUP_LABELS.courseFiles).toBe('Course files and uploads');
    expect([...ACTION_GROUPS.courseFiles].sort()).toEqual([
      'course.backup_deleted',
      'course.backup_downloaded',
      'course.cmi5_package_added',
      'course.exported',
      'course.scorm_package_added',
      'course.video_attached',
      'course.video_detached',
      'course_backups.changed',
      'video_upload.cancelled',
      'video_upload.refused',
      'video_upload.started',
    ]);
  });

  it('has the groups inside courses on their own, apart from the groups of people', () => {
    expect(GROUP_LABELS.courseGroups).toBe('Groups in courses');
    expect([...ACTION_GROUPS.courseGroups].sort()).toEqual([
      'course.group_added',
      'course.group_changed',
      'course.group_deleted',
      'course.group_set_added',
      'course.group_set_changed',
      'course.group_set_deleted',
    ]);
  });

  it('has the dates of classroom sessions, and the words of glossaries, on their own', () => {
    expect([...ACTION_GROUPS.sessions].sort()).toEqual([
      'course.session_date_added',
      'course.session_date_canceled',
      'course.session_date_changed',
    ]);
    expect([...ACTION_GROUPS.glossaries].sort()).toEqual([
      'course.term_added',
      'course.term_changed',
      'course.term_declined',
      'course.term_deleted',
    ]);
  });

  it('has the courses that another LMS opens beside the outside tools', () => {
    expect(ACTION_GROUPS.tools).toEqual(
      expect.arrayContaining([
        'course.shared_with_lms',
        'course.lms_sharing_changed',
        'course.lms_sharing_ended',
      ]),
    );
  });

  it('keeps the library in its own filter', () => {
    expect(GROUP_LABELS.library).toBe('Library');
    expect([...ACTION_GROUPS.library].sort()).toEqual([
      'library_item.archived',
      'library_item.created',
      'library_item.restored',
      'library_item.updated',
      'question.archived',
      'question.created',
      'question.restored',
      'question.updated',
    ]);
  });

  it('keeps video captions in their own filter', () => {
    expect(GROUP_LABELS.captions).toBe('Video captions');
    expect([...ACTION_GROUPS.captions].sort()).toEqual([
      'video_captions.added',
      'video_captions.removed',
      'video_captions.replaced',
    ]);
  });

  it('keeps the files of lessons in their own filter', () => {
    expect(GROUP_LABELS.files).toBe('Files for lessons');
    expect([...ACTION_GROUPS.files].sort()).toEqual([
      'lesson_file.refused',
      'lesson_file.uploaded',
    ]);
  });

  it('keeps what was done to one enrollment apart from the rules', () => {
    expect([...ACTION_GROUPS.enrolment].sort()).toEqual([
      'enrolment.added',
      'enrolment.attendance_marked',
      'enrolment.declined',
      'enrolment.due_changed',
      'enrolment.end_changed',
      'enrolment.entry_approved',
      'enrolment.entry_removed',
      'enrolment.exported',
      'enrolment.grade_corrected',
      'enrolment.hand_in_reviewed',
      'enrolment.lesson_mark_removed',
      'enrolment.lesson_marked',
      'enrolment.mark_removed',
      'enrolment.marked_complete',
      'enrolment.peer_review_given',
      'enrolment.peer_review_removed',
      'enrolment.removed',
      'enrolment.renewed',
      'enrolment.several_added',
      'enrolment.waitlisted',
    ]);
    const rules = ACTION_GROUPS.enrolmentRules.filter((action) => action.startsWith('enrolment'));
    expect(rules.sort()).toEqual([
      'enrolment_rule.category_added',
      'enrolment_rule.category_removed',
      'enrolment_rule.created',
      'enrolment_rule.deleted',
      'enrolment_rule.due_changed',
    ]);
    expect(GROUP_LABELS.enrolment).toBe('Enrollment');
    expect(GROUP_LABELS.enrolmentRules).toBe('Enrollment rules');
  });

  it('lets the log be filtered by changes to the settings of Claude and ChatGPT', () => {
    expect(ACTION_GROUPS.mcp).toContain('mcp.settings_updated');
    expect(GROUP_LABELS.mcp).toBe('Claude and ChatGPT');
  });

  it('keeps what was done to learning paths, with the rules that give courses', () => {
    const paths = ACTION_GROUPS.enrolmentRules.filter((action) =>
      action.startsWith('learning_path.'),
    );
    expect(paths).toHaveLength(7);
    expect(Object.values(GROUP_LABELS)).not.toContain('Learning paths');
  });

  it('lets the log be filtered by what AI may read and whose AI is used', () => {
    expect(ACTION_GROUPS.ai).toEqual([
      'context_policy.updated',
      'ai_provider.saved',
      'ai_provider.removed',
      'ai_provider.chosen',
      'ai_provider.new_course_pictures_set',
      'ai_provider.lesson_explanations_set',
      'creatium.key_saved',
      'creatium.key_removed',
      'creatium.course_asked',
    ]);
    expect(GROUP_LABELS.ai).toBe('AI and data');
  });

  it('lets the log be filtered by changes to the emails', () => {
    expect(ACTION_GROUPS.email).toEqual([
      'mail_settings.saved',
      'mail_settings.removed',
      'course_emails.changed',
      'reminders.changed',
    ]);
    expect(GROUP_LABELS.email).toBe('Email');
  });

  it('lists setup under Organization', () => {
    expect(GROUP_LABELS.organisation).toBe('Organization');
    expect(ACTION_GROUPS.organisation).toContain('organisation.setup_completed');
  });

  it('has policies, badges and saved reports on their own, apart from the company', () => {
    expect(ACTION_GROUPS.policies).toContain('company_policy.published');
    expect(ACTION_GROUPS.badges).toContain('badge.given');
    expect(ACTION_GROUPS.reports).toContain('saved_report.exported');
    expect(GROUP_LABELS).toMatchObject({ policies: 'Policies', badges: 'Badges' });
    expect(GROUP_LABELS.reports).toBe('Saved reports');
  });

  it('puts every action in exactly one group, small enough to ask for', () => {
    const grouped = GROUP_KEYS.flatMap((key) => [...ACTION_GROUPS[key]]);
    expect([...grouped].sort()).toEqual([...AUDIT_ACTIONS].sort());
    expect(Object.keys(GROUP_LABELS)).toEqual([...GROUP_KEYS]);
    // All of them at once, so that a failure names every group that is too large.
    const tooLarge = GROUP_KEYS.filter((key) => ACTION_GROUPS[key].length > AUDIT_LIMITS.actions);
    expect(tooLarge).toEqual([]);
  });
});
