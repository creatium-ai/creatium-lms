import { readFileSync } from 'node:fs';

/** The realm a new install is made with. It asks nobody for a code from an authenticator app. */
export const newRealmFile = () =>
  JSON.parse(readFileSync('deploy/keycloak/lms-realm.json', 'utf8'));

/** The same once the install requires that code, which is also how older installs were made. */
export function askingRealmFile() {
  const realm = newRealmFile();
  delete realm.attributes['lms.authenticator-step'];
  for (const step of realm.authenticationFlows.flatMap((flow) => flow.authenticationExecutions)) {
    if (step.requirement === 'DISABLED') step.requirement = 'CONDITIONAL';
  }
  return realm;
}
