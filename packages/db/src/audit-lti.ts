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

export interface LtiAuditDetails {
  'lti_tool.registered': Record<string, never>;
  'lti_tool.changed': ToolChange;
  'lti_tool.removed': Record<string, never>;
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
  'lti_key.rotated': 'lti_platform_key',
  'course.shared_with_lms': 'course',
  'course.lms_sharing_changed': 'course',
  'course.lms_sharing_ended': 'course',
};
