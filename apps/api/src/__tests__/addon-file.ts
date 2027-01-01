const HOST = 'https://addon.example.test';

/** What the made-up maker of these tests asks for: everything there is. */
export const ADDON = {
  client_name: 'Made-up quiz',
  initiate_login_uri: `${HOST}/login`,
  redirect_uris: [`${HOST}/launch`],
  jwks_uri: `${HOST}/keys`,
  scope: [
    'https://purl.imsglobal.org/spec/lti-ags/scope/score',
    'https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly',
  ].join(' '),
  'https://purl.imsglobal.org/spec/lti-tool-configuration': {
    domain: 'addon.example.test',
    description: 'Quizzes that are not real.',
    target_link_uri: `${HOST}/launch`,
    claims: ['sub', 'name', 'email', 'https://purl.imsglobal.org/spec/lti/claim/roles'],
    messages: [{ type: 'LtiDeepLinkingRequest', target_link_uri: `${HOST}/choose` }],
  },
  open_lms_addon: {
    maker: 'A made-up maker',
    webhook: { url: `${HOST}/hook`, events: ['course.completed', 'person.enrolled'] },
  },
};

export const anAddonFile = (changes: object = {}): string =>
  JSON.stringify({ ...ADDON, ...changes });
