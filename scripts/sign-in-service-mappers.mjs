import realm from '../deploy/keycloak/lms-realm.json' with { type: 'json' };

const CLAIMS = ['saml_idp', 'sign_in_service_reported'];
const web = realm.clients.find((c) => c.clientId === 'lms-web');

/**
 * Names the outside sign-in service in the token, then says that it always does. In this order:
 * the second claim is only true once the first mapper is there.
 */
export const serviceMappers = CLAIMS.map((claim) =>
  web.protocolMappers.find((m) => m.config['claim.name'] === claim),
);
