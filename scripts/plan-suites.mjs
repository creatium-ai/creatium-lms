// Chooses the slow suites a pull request has to pass from the files it changes. pr-gate.yml runs them.
// Reads what `git diff --name-only -z` prints and writes `suite=true` or `suite=false` lines to
// $GITHUB_OUTPUT.
import { appendFileSync, readFileSync } from 'node:fs';
import process from 'node:process';

/** By the name of the workflow file: the paths, written as in `on.pull_request.paths`. */
export const SUITES = {
  smoke: [
    'apps/**',
    'packages/**',
    'deploy/**',
    'scripts/smoke.sh',
    'scripts/__tests__/web-sign-in-test.py',
    'scripts/__tests__/keycloak_sign_in.py',
    'scripts/register-mcp-client.mjs',
    'pnpm-lock.yaml',
    'render.yaml',
    '.do/deploy.template.yaml',
    'app.json',
    'Dockerfile.heroku',
    'heroku.yml',
    'fly.toml',
    '.github/workflows/smoke.yml',
  ],
  upgrade: [
    'deploy/compose/**',
    'deploy/docker/**',
    'deploy/keycloak/**',
    'scripts/upgrade*',
    'scripts/__tests__/upgrade*',
    'scripts/__tests__/keycloak_sign_in.py',
    'scripts/__tests__/admin-otp-test.py',
    'scripts/backup*',
    'scripts/__tests__/backup*',
    'scripts/restore.sh',
    '.github/workflows/upgrade.yml',
    '.env.example',
    '.dockerignore',
    'packages/db/**',
    // How the API starts.
    'apps/api/src/index.ts',
    'apps/api/src/instrument.ts',
    'apps/api/src/config.ts',
    'apps/api/src/migrate.ts',
    'apps/api/src/first-admin.ts',
    'apps/api/src/readiness.ts',
    'apps/api/src/storage/**',
    'apps/api/src/**/start.ts',
    'apps/api/src/**/settings.ts',
    // What the health checks ask.
    'apps/api/src/routes/status.ts',
  ],
  backup: [
    'scripts/backup*.sh',
    'scripts/__tests__/backup*.sh',
    'scripts/restore.sh',
    'scripts/__tests__/upgrade-sign-in.py',
    'scripts/__tests__/admin-otp-test.py',
    'deploy/keycloak/**',
    'scripts/__tests__/keycloak_sign_in.py',
    'deploy/docker/keycloak-start.sh',
    'deploy/compose/**',
    'packages/db/migrations/**',
    '.github/workflows/backup.yml',
  ],
  helm: [
    'deploy/helm/**',
    'deploy/docker/*.Dockerfile',
    'deploy/keycloak/lms-realm.json',
    'deploy/compose/docker-compose.yml',
    'scripts/__tests__/helm-install-test.sh',
    'scripts/__tests__/helm-install-test.test.mjs',
    '.github/workflows/helm.yml',
  ],
  'admin-otp': [
    'deploy/keycloak/lms-realm.json',
    'deploy/keycloak/apply-authenticator-step.sh',
    'deploy/compose/**',
    'deploy/docker/keycloak-start.sh',
    'deploy/keycloak/create-first-admin.sh',
    'scripts/first-admin.sh',
    'scripts/__tests__/first-admin-test.py',
    'apps/api/src/auth/**',
    'apps/api/src/http/access.ts',
    'apps/api/src/http/route.ts',
    'apps/api/src/routes/scim-tokens.ts',
    'packages/contracts/src/access.ts',
    'scripts/__tests__/admin-otp-test.py',
    'scripts/__tests__/test_admin_otp.py',
    'scripts/__tests__/wait-for-code-step.sh',
    'scripts/__tests__/keycloak_sign_in.py',
    'scripts/__tests__/saml-broker-test.py',
    '.github/workflows/admin-otp.yml',
  ],
  scim: [
    'apps/api/src/scim/**',
    'apps/api/src/routes/scim-tokens.ts',
    'apps/api/src/routes/me.ts',
    'apps/api/src/routes/group*.ts',
    'apps/api/src/routes/people*.ts',
    'apps/api/src/auth/**',
    'apps/api/src/first-admin.ts',
    'apps/api/src/app.ts',
    'apps/api/src/http/**',
    'packages/contracts/src/access.ts',
    'packages/contracts/src/groups.ts',
    'packages/contracts/src/people.ts',
    'packages/db/src/scim*.ts',
    'packages/db/src/schema/scim.ts',
    'packages/db/src/schema/people.ts',
    'packages/db/src/schema/groups.ts',
    'packages/db/migrations/*scim*.sql',
    'packages/db/src/people/**',
    'packages/db/src/groups/**',
    'packages/db/src/first-admin.ts',
    'packages/db/src/sign-in.ts',
    'deploy/compose/docker-compose.yml',
    'deploy/docker/api.Dockerfile',
    'deploy/docker/keycloak-start.sh',
    'deploy/keycloak/**',
    'scripts/__tests__/keycloak_sign_in.py',
    'scripts/__tests__/admin-otp-test.py',
    'scripts/__tests__/session-end-test.py',
    'scripts/__tests__/scim-test.py',
    'scripts/__tests__/test_scim.py',
    'scripts/__tests__/wait-for-code-step.sh',
    'docs/scim.md',
    '.github/workflows/scim.yml',
  ],
  saml: [
    'deploy/keycloak/**',
    'deploy/compose/docker-compose.yml',
    'scripts/__tests__/authenticator_step.py',
    'scripts/*saml*',
    'scripts/__tests__/*saml*',
    'scripts/__tests__/wait-for-code-step.sh',
    'scripts/__tests__/keycloak_sign_in.py',
    'apps/api/src/auth/group-claims.ts',
    'apps/api/src/auth/token.ts',
    'packages/contracts/src/group-role-mappings.ts',
    'docs/sign-in-saml.md',
    'docs/group-role-mappings.md',
    '.github/workflows/saml.yml',
  ],
  ldap: [
    'deploy/compose/**',
    'deploy/keycloak/**',
    'scripts/*ldap*',
    'scripts/__tests__/*ldap*',
    'scripts/sign-in-services.mjs',
    'docs/sign-in-ldap.md',
    'deploy/docker/keycloak-start.sh',
    '.github/workflows/ldap.yml',
  ],
  'session-end': [
    'deploy/keycloak/**',
    'deploy/docker/keycloak*',
    'deploy/docker/api.Dockerfile',
    'apps/api/src/auth/**',
    'apps/api/src/routes/me.ts',
    'scripts/__tests__/keycloak_sign_in.py',
    'scripts/__tests__/session-end-test.py',
    'scripts/__tests__/test_session_end.py',
    '.github/workflows/session-end.yml',
  ],
  https: [
    'deploy/compose/**',
    'deploy/docker/**',
    'deploy/keycloak/**',
    'apps/web/app/auth/**',
    'apps/web/app/_auth/**',
    'scripts/__tests__/https-test.sh',
    'scripts/__tests__/web-sign-in-test.py',
    'scripts/__tests__/keycloak_sign_in.py',
    '.github/workflows/https.yml',
  ],
  'email-code': [
    'deploy/keycloak/email-code/**',
    'deploy/keycloak/themes/open-lms/login/footer.ftl',
    'deploy/keycloak/lms-realm.json',
    'deploy/keycloak/apply-authenticator-step.sh',
    'scripts/__tests__/authenticator_step.py',
    'deploy/docker/keycloak.Dockerfile',
    'deploy/docker/keycloak-start.sh',
    'scripts/__tests__/email-code-*',
    'scripts/__tests__/keep-links-test.sh',
    'scripts/__tests__/wait-for-code-step.sh',
    'scripts/sign-in-service-mappers.mjs',
    'scripts/sign-in-services.mjs',
    '.github/workflows/email-code.yml',
  ],
  'forgot-password': [
    'deploy/keycloak/lms-realm.json',
    'deploy/keycloak/apply-authenticator-step.sh',
    'scripts/__tests__/authenticator_step.py',
    'deploy/keycloak/*password-reset*',
    'deploy/keycloak/themes/open-lms/email/**',
    'deploy/keycloak/themes/open-lms/login/**',
    'deploy/docker/keycloak-start.sh',
    'deploy/compose/forgot-password-test.yml',
    'scripts/__tests__/forgot-password-*',
    'scripts/__tests__/*forgot_password.py',
    'scripts/__tests__/keycloak_pages.py',
    'scripts/__tests__/mail_catcher.py',
    '.github/workflows/forgot-password.yml',
  ],
  'invite-client': [
    'deploy/docker/keycloak*',
    'deploy/keycloak/create-invite-client.sh',
    'deploy/keycloak/lms-realm.json',
    'scripts/__tests__/invite-client-test.sh',
    '.github/workflows/invite-client.yml',
  ],
};

// A change to the gate runs everything.
const GATE = ['.github/workflows/pr-gate.yml', 'scripts/plan-suites.mjs'];

// GitHub's rules for paths. Node's own matchesGlob does not see a name that starts with a dot.
const WILDCARDS = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' };
const pattern = (glob) =>
  glob
    .split(/(\*\*\/|\*\*|\*)/)
    .map((part) => WILDCARDS[part] ?? RegExp.escape(part))
    .join('');
export const matches = (path, globs) =>
  new RegExp(`^(?:${globs.map(pattern).join('|')})$`, 's').test(path);

export function planSuites(files) {
  // Something went wrong before this, so it does not mean that nothing has to run.
  if (files.length === 0) {
    throw new Error('No changed files, so there is nothing to choose suites by.');
  }
  const touches = (globs) => files.some((file) => matches(file, globs));
  const all = touches(GATE);
  return Object.fromEntries(
    Object.entries(SUITES).map(([suite, globs]) => [suite, all || touches(globs)]),
  );
}

if (import.meta.main) {
  const plan = planSuites(readFileSync(0, 'utf8').split('\0').filter(Boolean));
  // Never the names of the files: a pull request chooses those, and GitHub reads commands from the log.
  const lines = Object.entries(plan).map((entry) => `${entry.join('=')}\n`);
  process.stdout.write(lines.join(''));
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, lines.join(''));
  }
}
