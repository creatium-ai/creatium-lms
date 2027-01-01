import type { AuditAction } from '@open-lms/contracts';

/** What an action is about, by the word before its dot. Others read as they are written. */
const THINGS: Readonly<Record<string, string>> = {
  ai_coach: 'AI coach',
  ai_provider: 'AI provider',
  background_job: 'Background job',
  company_policy: 'Policy',
  connector_app: 'Connector app',
  context_policy: 'Shared learner data',
  enrolment: 'Enrollment',
  enrolment_rule: 'Enrollment rule',
  group_role_mapping: 'Sign-in group role',
  job_role: 'Job title',
  lesson_file: 'File',
  library_item: 'Library item',
  lti_key: 'Outside tool key',
  lti_tool: 'Outside tool',
  mail_settings: 'Mail server',
  mcp: 'Claude and ChatGPT',
  organisation: 'Organization',
  own_field: 'Field',
  scim_token: 'Directory connection',
  unit: 'Team',
  video_captions: 'Captions',
};

/** The actions that the words of their name do not say well. */
const NAMES: Readonly<Partial<Record<AuditAction, string>>> = {
  'ai_provider.lesson_explanations_set': 'Explanations of lessons changed',
  'ai_provider.new_course_pictures_set': 'Pictures for new courses changed',
  'background_job.retry_requested': 'Background job run again',
  'brand.sign_in_picture_changed': 'Sign-in picture changed',
  'brand.sign_in_picture_removed': 'Sign-in picture removed',
  'company_policy.people_exported': 'List of who accepted a policy saved',
  'connector.own_connected': 'Own account connected',
  'connector.own_disconnected': 'Own account disconnected',
  'course.cmi5_package_added': 'cmi5 package added',
  'course.deleted_for_good': 'Course deleted for good',
  'course.item_restored': 'Lesson brought back',
  'course.learners_exported': 'Learners of a course saved as a file',
  'course.modules_changed': 'Modules and lessons changed',
  'course.picture_ordered': 'Course picture made by AI',
  'course.scorm_package_added': 'SCORM package added',
  'course.survey_changed': 'Course feedback changed',
  'creatium.course_asked': 'Course asked of Creatium',
  'enrolment.added': 'Person enrolled',
  'enrolment.due_changed': 'Due date changed',
  'enrolment.end_changed': 'End of access changed',
  'enrolment.exported': 'Learners of every course saved as a file',
  'enrolment.mark_removed': 'Completion undone',
  'enrolment.marked_complete': 'Marked as completed',
  'enrolment_rule.due_changed': 'Due date of a rule changed',
  'group.members_added': 'People added to a group',
  'group.members_removed': 'People removed from a group',
  'group.person_added': 'Person added to a group',
  'group.person_removed': 'Person removed from a group',
  'job_role.targets_updated': 'Skill targets changed',
  'learning_path.courses_set': 'Courses of a learning path changed',
  'organisation.moved_here': 'Organization moved here',
  'organisation.registration_changed': 'Joining with a work email changed',
  'organisation.registration_declined': 'Request to join declined',
  'organisation.sign_in_service_removed': 'Sign-in service removed',
  'organisation.sign_in_service_set': 'Sign-in service set',
  'person.data_exported': "Person's data saved as a file",
  'person.google_linked': 'Google sign-in linked',
  'person.google_unlinked': 'Google sign-in unlinked',
  'person.imported': 'People added from a file',
  'person.password_changed': 'Password changed',
  'person.password_created': 'Password created',
  'person.prior_learning_accepted': 'Certificate from elsewhere accepted',
  'person.prior_learning_added': 'Certificate from elsewhere added',
  'person.prior_learning_declined': 'Certificate from elsewhere declined',
  'person.prior_learning_file_added': 'File of a certificate from elsewhere added',
  'person.prior_learning_removed': 'Certificate from elsewhere removed',
  'person.skill_plan_changed': 'Skill plan changed',
  'person.two_step_off': 'Two-step sign-in turned off',
  'person.two_step_on': 'Two-step sign-in turned on',
  'role.exported': 'Role assignments saved as a file',
  'unit.member_added': 'Person added to a team',
  'unit.member_removed': 'Person removed from a team',
  'unit.role_given': 'Role in a team given',
  'unit.role_removed': 'Role in a team removed',
  'video_upload.cancelled': 'Video upload canceled',
};

const wordsOf = (name: string): string => name.replaceAll('_', ' ');
const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** One action as a choice in the filter. */
export function actionName(action: AuditAction): string {
  const [thing = '', what = ''] = action.split('.');
  return NAMES[action] ?? sentence(`${THINGS[thing] ?? wordsOf(thing)} ${wordsOf(what)}`);
}
