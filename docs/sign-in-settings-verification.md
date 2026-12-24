# Sign-in settings verification

The checks below used disposable data. The web, API and identity server were tested
in separate runs. No shared database or external identity account was used.

| Boundary          | Evidence                                                                                                                                                                                                                                                               |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contracts and API | 228 targeted checks across the contract, policy, access, invitation and import suites. The database runs used PostgreSQL 18, signed test sessions and a simulated policy service. A later explicit MFA opt-out regression also passed in the nine-test policy suite.   |
| Admin page        | 148 targeted web tests. The desktop and phone Playwright projects passed with a mock API, including persistence after reload, the last-method and MFA guards, keyboard dismissal, accessibility checks and layout checks at 11 sizes.                                  |
| Login pages       | 15 non-empty method combinations on both portals in local Keycloak. Checked both password paths, four email-code flows with a local mail sink, a stale password attempt and the bootstrap password-change prompt with a temporary account requiring a password update. |
| Policy resource   | Anonymous calls refused. All 15 combinations saved and read back. Empty, stale, malformed and unsafe changes refused. Two concurrent saves produced a single winner. The API adapter also wrote three policies and read them back from Keycloak.                       |
| Deployment        | 16 targeted configuration and theme checks. Both Java assertion suites passed on JDK 21.                                                                                                                                                                               |

## Repeat the checks

Run the API sign-in settings integration suite with a disposable database in
`TEST_POSTGRES_URL`. Run the web login-options journey in both Playwright projects.
The Docker harness in `scripts/__tests__/email-code-test.sh` adds the settings resource
checks to a temporary realm after the invitation tests. Use a clean disposable
installation and keep the test clients out of existing realms.

## Still to verify on an installation

- Complete a Google and a company SSO round trip with test accounts. Check the
  resulting identity, organisation and role after each redirect.
- Confirm a configured sender delivers to a real test mailbox. Use separate
  learner and administrator invitations and repeat sign-in after signing out.
- Confirm the deployment's recovery route before disabling password login.
  The local tests used a direct Keycloak process. The Docker harness and full
  repository-wide browser suite were not run in this verification.
