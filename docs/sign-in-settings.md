# Manage sign-in from Admin Settings

Use this option for one organisation with its own Keycloak realm. Choices affect
the entire realm, including both portals. Do not enable it on a shared realm.
Without the binding, the existing read-only list stays in place.

## Connect the installation

1. Complete first-admin setup. Keep a separate Keycloak administration session open
   while testing. Use the matching LMS Keycloak image with the email-code provider
   installed, even if you only want password or external sign-in.
2. In the LMS realm, create a dedicated confidential OpenID Connect client with service
   accounts enabled. Turn off browser login and direct access grants for this client.
   It needs no realm management roles. Do not reuse the web or invite client.
3. Set `LMS_SIGN_IN_CLIENT_ID` on both services. Set `LMS_SIGN_IN_REALM` on Keycloak
   to the realm name at the end of the API's `OIDC_ISSUER`. Set
   `LMS_SIGN_IN_CLIENT_SECRET` and `LMS_SIGN_IN_ORG_ID` only on the API.
   Use the existing organisation ID. Supply the secret through the installation's
   secret manager. The API uses `SIGN_IN_ACCOUNTS_URL` when set, otherwise the issuer.
4. Configure only the providers you intend to offer, then restart both services.
   Docker Compose forwards the variables in the example environment file. For other
   deployments, supply them to the services directly.
5. Sign in with the `platform.manage` permission and open **Settings → Sign-in**.
   Test each new method in a private window before switching the previous one off.
   Keep an independent recovery path for the administrator.

## Provider checks

| Method      | Setup                                                                                                                                                                                                                                         |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email code  | Configure the realm SMTP host and sender, then set `LMS_EMAIL_CODE=true` on Keycloak. For new invitations also follow the [email invitation setup](deploy.md#accounts-made-by-an-invite), including the realm role and both invitation flags. |
| Google      | Configure [Google](sign-in-providers.md#google) with a client ID and secret. Set `LMS_SIGN_IN_GOOGLE_ALIAS` to the provider alias on Keycloak.                                                                                                |
| Company SSO | Configure [OIDC](sign-in-providers.md) or [SAML](sign-in-saml.md). Set `LMS_SIGN_IN_SSO_ALIAS` on Keycloak. Check the redirect, verified identity mapping and post-login flow before enabling it.                                             |

Connected means the required configuration is present. It does not prove that a
mailbox receives codes or that the external provider accepts its credentials.
Hidden and link-only providers are unavailable. Other broker aliases remain under
Keycloak control. Keep unrelated brokers disabled in this dedicated realm.

Email codes alone require invitation codes on both services and the
`lms-email-invite` realm role. Before disabling passwords, check older pending
invitations. Accounts without a credential or the invitation role need a working
sign-in method first. Test the remaining methods in a private window.

## Saving and recovery

The API reads and updates the realm through `/admin/sign-in-settings`. Each save
includes the version loaded by the page. Reload after a conflict. The provider
stores the method settings in realm attributes and changes the two assigned
brokers directly. Password reset is suspended when password login is off.
New requests to Keycloak use the updated policy. The web entry page can cache
the list for up to one minute. Existing sessions are not signed out.

The audit log records the administrator and the names of changed settings under
`sign_in.settings_updated`. The realm update and the audit write are separate.
If the database fails after Keycloak accepts a change, reload the settings and
check the audit log before retrying.

Production starts with admin MFA on. An explicit `REQUIRE_ADMIN_MFA=true` locks it
on. Keep the password option available while MFA is required. To turn MFA back on,
use an authenticator-verified session and first provision the required Keycloak
role for existing admins, IT admins and auditors. Changes do not remove existing
role assignments, authenticator enrollments or stricter identity-provider rules.
Learner-only accounts do not receive this extra requirement.

If a provider stops working, restore it in Keycloak or restore local password
login by setting the realm attribute `lms.signIn.password` to `true` and reviewing
the realm password-reset setting. Removing the API binding alone does not undo
saved realm policy. If the policy service cannot be reached, privileged access
still requires a verified second factor.
