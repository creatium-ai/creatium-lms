import { JOB_LABELS, JobKey, type AuditEvent, type AuditParty } from '@open-lms/contracts';
import { placeName } from '../../../../_ui/place-name';
import { providerDetail } from '../../../../_ui/providers';
import { roleLabel } from '../../../people/_copy/roles';
import { CATEGORY_DETAILS } from './category-details';
import { coversText } from './covers';
import { EMAIL_DETAILS } from './email-details';
import { languageName } from './language-name';
import { MEMBERSHIP_DETAILS, PEOPLE_COUNTS } from './membership-details';
import { MODULE_COUNTS, moduleLines } from './module-details';
import { OWN_FIELD_PARTS } from './own-field-parts';
import { PACKAGE_DETAILS } from './package-details';
import { POLICY_DETAILS, POLICY_FIELDS } from './policy-details';
import { TOOL_FIELDS } from './tool-fields';
import { TOOL_GROUP_DETAILS } from './tool-group-details';
import { UNIT_FIELDS } from './unit-fields';
import { VIDEO_REFUSED } from './video-refused';

const FIELDS: Readonly<Record<string, string>> = {
  displayName: 'name',
  name: 'full name',
  email: 'email',
  userName: 'directory user name',
  externalId: 'directory id',
  invite: 'invitation',
  ownFields: 'your own fields',
};
const COURSE_FIELDS: Readonly<Record<string, string>> = {
  title: 'name',
  description: 'description',
  objectives: 'learning objectives',
  category: 'category',
  thumbnailUrl: 'picture',
  content: 'content',
  inOrder: 'lesson order',
  certificates: 'certificate settings',
  grades: 'grade settings',
  catalog: 'whether people can enroll themselves',
  joining: 'how people join',
  joinCode: 'the code to join',
  enabled: 'whether it asks for feedback',
  withNames: 'whether answers show names',
  questions: 'feedback questions',
};
const GROUP_FIELDS: Readonly<Record<string, string>> = { name: 'name', externalId: 'directory id' };
const LIBRARY_FIELDS: Readonly<Record<string, string>> = { title: 'name', thumbnail: 'picture' };
const PATH_FIELDS: Readonly<Record<string, string>> = { title: 'name' };
// The first setup, what an assistant may connect to, and the AI coach.
const ORGANISATION_FIELDS: Readonly<Record<string, string>> = {
  name: 'organization name',
  signIn: 'sign-in',
  enabled: 'access for the organization',
  write: 'Create drafts',
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  tools: 'what assistants can do',
  coachOn: 'on or off',
  coachName: 'name',
  coachLink: 'link',
  coachPicture: 'picture',
};
const FIELDS_OF: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  unit: UNIT_FIELDS,
  course: COURSE_FIELDS,
  group: GROUP_FIELDS,
  library_item: LIBRARY_FIELDS,
  learning_path: PATH_FIELDS,
  lti_tool: TOOL_FIELDS,
  organisation: ORGANISATION_FIELDS,
  own_field: OWN_FIELD_PARTS,
  company_policy: POLICY_FIELDS,
  ai_provider: { endpoint: 'address' },
};
const LEARNER_FIELDS: Readonly<Record<string, string>> = {
  role: 'job role',
  team: 'teams',
  skills: 'skills to work on',
  docs: 'documents',
  tickets: 'support tickets',
};
const learnerFields = (fields: string[]): string =>
  fields.length === 0
    ? 'nothing'
    : fields.map((field) => LEARNER_FIELDS[field] ?? field).join(', ');
// Only of use to a machine. A kept name is said already, as what the record is about.
const UNSAID: readonly string[] = [
  'fontVersion',
  'name',
  'title',
  'ruleId',
  'afterCourseId',
  // Ids. The person's page says what each field is called.
  'ownFields',
  'assignmentId',
  'videoId',
  'replacedVideoId',
  'contentType',
];
const DUE: Readonly<Record<string, string>> = {
  none: 'No due date',
  fixed: 'Due on a fixed date',
  relative: 'Due a number of days after it starts',
};
const ORGANISATION = 'organisation';
/** Today's names of the teams and divisions the records are about, by id. */
export type UnitNames = Readonly<Record<string, string>>;
export const UNIT_DETAILS = ['unitId', 'orgUnitId', 'previousOrgUnitId'] as const;
export const DELETED_UNIT = 'a deleted team or division';
export const isUnitId = (value: unknown): value is string =>
  typeof value === 'string' && value !== ORGANISATION;
const unitText = ([unit = '']: string[], units: UnitNames): string => {
  if (unit === ORGANISATION) {
    return 'the whole organization';
  }
  return (Object.hasOwn(units, unit) ? units[unit] : undefined) ?? 'one team or division';
};

const roleNames = (roles: string[]): string => roles.map(roleLabel).join(', ');
const list = (value: string | string[]): string[] => (Array.isArray(value) ? value : [value]);

const DAY = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' } as const;
/** The day access ends, as recorded: a UTC day, or `none`. */
const endDay = (day: string): string =>
  day === 'none' ? 'no end' : new Intl.DateTimeFormat('en-GB', DAY).format(new Date(day));

/** One line per detail. They are names only: which field, role or status, and for an end its days. */
const DETAILS: Readonly<Record<string, (value: string[], units: UnitNames) => string>> = {
  role: (roles) => `Role: ${roleNames(roles)}`,
  unitId: (unit, units) => `Where: ${unitText(unit, units)}`,
  orgUnitId: (unit, units) => `Covers: ${unitText(unit, units)}`,
  groupPath: ([path]) => `Group: ${path}`,
  mappingId: () => 'From a sign-in group',
  previousRole: (roles) => `Role before: ${roleNames(roles)}`,
  previousOrgUnitId: (unit, units) => `Covered before: ${unitText(unit, units)}`,
  previousGroupPath: ([path]) => `Group before: ${path}`,
  status: ([status]) => (status === 'invited' ? 'Has not signed in yet' : 'Can sign in again'),
  job: ([key]) => {
    const job = JobKey.safeParse(key);
    return job.success ? JOB_LABELS[job.data] : 'Background job';
  },
  host: ([host]) => `Mail server: ${host}`,
  sender: ([sender]) => `Sender: ${sender}`,
  provider: ([provider = '']) => providerDetail(provider),
  allowedFields: (fields) => `May read: ${learnerFields(fields)}`,
  previousAllowedFields: (fields) => `Could read before: ${learnerFields(fields)}`,
  due: ([due = '']) => DUE[due] ?? `Due: ${due}`,
  language: ([language = '']) => `Language: ${languageName(language)}`,
  from: ([day = '']) => `Before: ${endDay(day)}`,
  to: ([day = '']) => `Access ends: ${endDay(day)}`,
  reason: ([reason = '']) => `Why: ${VIDEO_REFUSED[reason] ?? reason}`,
  fontSlot: ([slot]) => `Font file ${slot}`,
  account: ([account = '']) => `Sign-in account ${account}`,
  itemId: () => 'For one item of the course',
  lesson: ([title]) => `Lesson: ${title}`,
  ruleIds: (rules) => `Enrollment rules removed: ${rules.join(', ')}`,
  pathIds: (paths) => `Taken out of learning paths: ${paths.join(', ')}`,
  ...CATEGORY_DETAILS,
  ...EMAIL_DETAILS,
  ...POLICY_DETAILS,
  asked: ([asked]) => (asked === 'new_course' ? 'Made for a new course' : 'Asked for by hand'),
  pictures: ([pictures]) => `Pictures for new courses: ${pictures}`,
  ...MEMBERSHIP_DETAILS,
  ...PACKAGE_DETAILS,
  ...TOOL_GROUP_DETAILS,
};

const NONE = '0';
const BEFORE = /^previous([A-Z])/;
/** `previousRole` and `role` are both sent even when only something else changed. */
function isUnchanged(details: AuditEvent['details'], key: string): boolean {
  const now = key.replace(BEFORE, (_, first: string) => first.toLowerCase());
  return now !== key && details[now] === details[key];
}

function changedText(fields: string[], subject: AuditParty): string {
  const words = FIELDS_OF[subject.type] ?? FIELDS;
  return `Changed: ${fields.map((field) => words[field] ?? field).join(', ')}`;
}

/** Lists that say nothing when nothing is in them. */
const CAN_BE_EMPTY: readonly string[] = ['ruleIds', 'pathIds', 'changed'];

// A count of nobody and nothing says nothing.
const isSaid = (details: AuditEvent['details'], key: string): boolean =>
  !UNSAID.includes(key) &&
  !MODULE_COUNTS.has(key) &&
  !isUnchanged(details, key) &&
  // The name of the lesson says more.
  !(key === 'itemId' && 'lesson' in details) &&
  !(PEOPLE_COUNTS.includes(key) && details[key] === NONE) &&
  !(CAN_BE_EMPTY.includes(key) && details[key]?.length === 0);

export function detailLines(
  { details, subject, within }: Pick<AuditEvent, 'details' | 'subject' | 'within'>,
  units: UnitNames = {},
): string[] {
  const said = Object.entries(details).filter(([key]) => isSaid(details, key));
  const lines = said.map(([key, value]) => {
    if (key === 'changed') {
      return changedText(list(value), subject);
    }
    if (key === 'kind') {
      return coversText(list(value), subject);
    }
    if (key === 'courseId') {
      return `Course: ${placeName('course', within)}`;
    }
    if (key === 'copiedFrom') {
      return `Copied from: ${placeName('course', within)}`;
    }
    if (key === 'groupId') {
      return `Group: ${placeName('group', within)}`;
    }
    // Somebody's own words, not one of the codes a video is refused with.
    if (key === 'reason' && subject.type === 'person') {
      return `Why: ${list(value).join(', ')}`;
    }
    const say = Object.hasOwn(DETAILS, key) ? DETAILS[key] : undefined;
    return say ? say(list(value), units) : `${key}: ${list(value).join(', ')}`;
  });
  return [...moduleLines(details), ...lines];
}
