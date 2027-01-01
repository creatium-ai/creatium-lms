import { id, oneOf } from './audit-roles.js';

const LTI_TOOL_FIELDS = [
  'name',
  'loginUrl',
  'redirectUris',
  'jwksUrl',
  'publicJwk',
  'targetLinkUri',
  'deepLinkUrl',
  'custom',
  'allowedFields',
  'roster',
] as const;
export type LtiToolField = (typeof LTI_TOOL_FIELDS)[number];
const LTI_SHARED_FIELDS = [
  'name',
  'issuer',
  'clientId',
  'deploymentId',
  'authenticationUrl',
  'tokenUrl',
  'jwksUrl',
  'sendScores',
] as const;
export type LtiSharedField = (typeof LTI_SHARED_FIELDS)[number];
type ToolChange = { changed: LtiToolField[] };

const FIELDS = ['name', 'email', 'roles'] as const;
const ROSTER = ['off', 'names', 'emails'] as const;
/** What an admin said yes to when the add-on was installed or updated. */
interface Agreed {
  addonDomain: string;
  toldFields: (typeof FIELDS)[number][];
  readsPeople: (typeof ROSTER)[number];
}

export interface LtiAuditDetails {
  'lti_tool.registered': Record<string, never>;
  'lti_tool.changed': ToolChange;
  'lti_tool.removed': Record<string, never>;
  /** The tool asked who is in this course. Kept once a day for each course. */
  'lti_tool.roster_read': { courseId: string };
  'addon.installed': Agreed;
  'addon.updated': Agreed;
  'addon.paused': Record<string, never>;
  'addon.resumed': Record<string, never>;
  'lti_key.rotated': Record<string, never>;
  'course.shared_with_lms': Record<string, never>;
  'course.lms_sharing_changed': { changed: LtiSharedField[] };
  'course.lms_sharing_ended': Record<string, never>;
}

function oneOf<T extends string>(fields: readonly T[], value: unknown): T {
  const known = fields.find((field) => field === value);
  if (known === undefined) {
    throw new Error('audit: expected a changed field');
  }
  return known;
}

function agreed({ addonDomain, toldFields, readsPeople }: Agreed): Agreed {
  if (typeof addonDomain !== 'string') {
    throw new Error('audit: expected the domain of an add-on');
  }
  return {
    addonDomain,
    toldFields: toldFields.map((field) => oneOf(FIELDS, field, 'what a tool is told')),
    readsPeople: oneOf(ROSTER, readsPeople, 'what a tool reads'),
  };
}

const none = (): Record<string, never> => ({});

/** What an LTI record keeps: the names of the changed fields only. */
export const LTI_DETAILS: {
  [A in keyof LtiAuditDetails]: (given: LtiAuditDetails[A]) => LtiAuditDetails[A];
} = {
  'lti_tool.registered': none,
  'lti_tool.changed': (given) => ({
    changed: given.changed.map((field) => oneOf(LTI_TOOL_FIELDS, field)),
  }),
  'lti_tool.removed': none,
  'lti_tool.roster_read': ({ courseId }) => ({ courseId: id(courseId) }),
  'addon.installed': agreed,
  'addon.updated': agreed,
  'addon.paused': none,
  'addon.resumed': none,
  'lti_key.rotated': none,
  'course.shared_with_lms': none,
  'course.lms_sharing_changed': (given) => ({
    changed: given.changed.map((field) => oneOf(LTI_SHARED_FIELDS, field)),
  }),
  'course.lms_sharing_ended': none,
};

export const LTI_TARGETS: Record<keyof LtiAuditDetails, string> = {
  'lti_tool.registered': 'lti_tool',
  'lti_tool.changed': 'lti_tool',
  'lti_tool.removed': 'lti_tool',
  'lti_tool.roster_read': 'lti_tool',
  'addon.installed': 'lti_tool',
  'addon.updated': 'lti_tool',
  'addon.paused': 'lti_tool',
  'addon.resumed': 'lti_tool',
  'lti_key.rotated': 'lti_platform_key',
  'course.shared_with_lms': 'course',
  'course.lms_sharing_changed': 'course',
  'course.lms_sharing_ended': 'course',
};
