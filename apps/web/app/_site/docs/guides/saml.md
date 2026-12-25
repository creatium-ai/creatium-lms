# SAML

For schools and companies that ask for SAML. It takes about an hour, with someone who manages your identity provider.

## Before you start

- The public HTTPS address of your sign-in service
- A short name for the connection, such as `work-sso`. Do not change it later
- Mail settings and **Verify email** turned on in Keycloak's `lms` realm. People are matched by a verified email
- Access to [Keycloak's console](own-server.md#open-the-keycloak-console)
- A test person who is already in the LMS and is not an admin

## Steps

1. Give your identity provider these two addresses.

| Field                     | Value                                                          |
| ------------------------- | -------------------------------------------------------------- |
| Entity ID (audience)      | `https://auth.example.org/realms/lms`                          |
| ACS or reply URL, by POST | `https://auth.example.org/realms/lms/broker/work-sso/endpoint` |

2. Have it send signed assertions with `email`, `firstName` and `lastName`. Add `groups` if you want [roles from groups](group-roles.md).
3. Choose an ID that stays with a person for good, such as the Entra object ID or the Okta user ID. Never use the email address: it can pass to someone else.
4. Copy `deploy/keycloak/saml-idp.template.json` to a place outside the repo. Fill in the short name, both entity IDs, the sign-in address and the certificate.
5. Run the installer, as described under **Install the connection** in `docs/sign-in-saml.md`.
6. Open the LMS in a private window and sign in as your test person.

## Where to click

| Provider         | Start here                                                                 |
| ---------------- | -------------------------------------------------------------------------- |
| Microsoft Entra  | A non-gallery enterprise application, then **Single sign-on** and **SAML** |
| Okta             | **Create App Integration**, then **SAML 2.0**                              |
| Google Workspace | **Web and mobile apps**, then **Add custom SAML app**                      |
| AD FS            | A claims-aware **Relying Party Trust**                                     |

Each one is written out in `docs/sign-in-saml.md`.

## Keep it safe

- If you require two-step sign-in, set up an admin's authenticator app before you give them the admin role.
- Before an email address goes to a new person, remove the old person's link in Keycloak and turn off their LMS account.
