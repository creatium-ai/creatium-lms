/** What the log calls each setting of an outside tool. */
export const TOOL_FIELDS: Readonly<Record<string, string>> = {
  name: 'name',
  loginUrl: 'sign-in address',
  redirectUris: 'return addresses',
  jwksUrl: 'key address',
  publicJwk: 'public key',
  targetLinkUri: 'launch address',
  deepLinkUrl: 'content picker address',
  custom: 'custom settings',
  allowedFields: 'what it may know about learners',
  roster: 'whether it may read who is in a course',
};

/** The same for a course that another LMS opens. */
export const SHARED_FIELDS: Readonly<Record<string, string>> = {
  name: 'name of the other LMS',
  issuer: 'issuer',
  clientId: 'client ID',
  deploymentId: 'deployment ID',
  authenticationUrl: 'sign-in address',
  tokenUrl: 'token address',
  jwksUrl: 'key address',
  sendScores: 'whether scores are sent back',
};
