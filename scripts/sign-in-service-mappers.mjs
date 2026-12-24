import realm from '../deploy/keycloak/lms-realm.json' with { type: 'json' };

const web = realm.clients.find((c) => c.clientId === 'lms-web');
const named = web.protocolMappers.find((m) => m.config['claim.name'] === 'saml_idp');

/**
 * Names the outside sign-in service in the token, then says that this always happens. The second
 * is not in the realm file: `sign-in-services.mjs` adds it last, once the realm is ready.
 */
export const serviceMappers = [
  named,
  {
    name: 'sign_in_service_reported',
    protocol: 'openid-connect',
    protocolMapper: 'oidc-hardcoded-claim-mapper',
    config: {
      'claim.name': 'sign_in_service_reported',
      'claim.value': 'true',
      'jsonType.label': 'boolean',
      'access.token.claim': 'true',
      'id.token.claim': 'false',
      'userinfo.token.claim': 'false',
      'introspection.token.claim': 'false',
    },
  },
];
