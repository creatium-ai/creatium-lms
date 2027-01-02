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
