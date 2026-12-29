# Sign-in with Google, Microsoft or Okta

For Google alone, [Continue with Google](google.md) is simpler.

Add a sign-in button next to the password. It takes about 15 minutes and happens in Keycloak, the sign-in service that comes with the LMS.

## Before you start

- The public HTTPS address of your sign-in service, such as `https://auth.example.org`
- Mail settings and **Verify email** turned on in Keycloak's `lms` realm. People are matched by a verified email
- Each person added to the LMS first. The button does not create accounts

## Steps

1. Choose a short name: `google`, `entra` or `okta`. Do not change it later. It is part of this redirect address:

```text
https://auth.example.org/realms/lms/broker/SHORT-NAME/endpoint
```

2. Register the LMS with your provider and give it that redirect address. You get a client ID and a client secret.

| Provider        | Where to register                                                         |
| --------------- | ------------------------------------------------------------------------- |
| Google          | An OAuth client of type **Web application**, in the Google Cloud console  |
| Microsoft Entra | **App registrations**, for this directory only, with the platform **Web** |
| Okta            | **Create App Integration**, then **OIDC** and **Web Application**         |

3. In [Keycloak's console](own-server.md#open-the-keycloak-console), open the `lms` realm and then **Identity providers**. Choose **Google**, or **OpenID Connect v1.0** for Entra and Okta. Fill in:

| Field                            | Value                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| **Alias**                        | The short name from step 1. Google sets its own                                            |
| **Discovery endpoint**           | Entra: `https://login.microsoftonline.com/TENANT-ID/v2.0/.well-known/openid-configuration` |
|                                  | Okta: `https://YOUR-ORG.okta.com/.well-known/openid-configuration`                         |
|                                  | Google does not need one                                                                   |
| **Client ID**, **Client secret** | From step 2                                                                                |
| **Hosted Domain**                | Google only: your Workspace domain, so other Google accounts are refused                   |

4. Under **Advanced settings**, set **Scopes** to `openid profile email` and **Post login flow** to **LMS after SSO**. Leave **Trust email** off.
5. Open the LMS in a private window. Sign in as one person who is not an admin and is already in the LMS.

To let employees join as learners with a confirmed work address, see [Join with a work email](people.md#let-people-join-with-a-work-email).

## Other ways to sign in

- [SAML](saml.md), for schools and companies that ask for it
- [LDAP or Active Directory](ldap.md)
- [Account sync](account-sync.md), so your directory adds and turns off people
- [Roles from sign-in groups](group-roles.md)
