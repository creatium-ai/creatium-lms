# Two-step sign-in

A one-time code from an authenticator app, after the password or the emailed code. Nobody is asked for one until you require it.

Without it, whoever can read an admin's email can get into the admin pages.

## Require it of every admin

1. Set `REQUIRE_ADMIN_MFA=true`, best before the first admin account is made. It is off by default on every kind of install.
2. Restart. On Render, Railway and CapRover, set it on `auth` as well as on `api`. With a Keycloak of your own, set it there too.
3. If that Keycloak doesn't run our image, also run `apply-authenticator-step.sh` once. The official image doesn't read the setting, so admins would not be asked for a code and could not open the admin pages. See [how to run it](https://github.com/creatium-ai/creatium-lms/blob/main/docs/deploy.md#require-it-of-every-admin).

**Never set it on `api` alone.** The first admin could then not open the admin pages.

Every admin also needs the `lms-admin` role in Keycloak. When invites create accounts for you, this happens by itself. Otherwise, open [Keycloak's console](own-server.md#open-the-keycloak-console).

**They sign in with a password:** in the `lms` realm, open the person, then **Role mapping**, and assign the role.

**They sign in through a school or company:** the device comes first. If not, whoever controls that sign-in could add their own.

1. Have them set up the app on the account page, `https://auth.example.org/realms/lms/account/`, under **Account security**, **Signing in**.
2. In the console, under **Credentials**, check with them that only their device is listed.
3. Under **Role mapping**, assign `lms-admin`.
4. Under **Sessions**, sign them out everywhere. Check the device list again.
5. Have them sign in to the LMS with a fresh code.

## A lost phone

1. Make sure it is really that person, by phone or face to face.
2. In [Keycloak's console](own-server.md#open-the-keycloak-console), open the person and end their sessions.
3. Under **Credentials**, remove the lost device.
4. Have them set up the app again.

If they sign in through a school or company, remove their `lms-admin` role before step 2. After step 4:

1. Under **Credentials**, check with them that only their new device is listed.
2. Under **Role mapping**, assign `lms-admin` again.
3. Under **Sessions**, sign them out everywhere. Check the device list again.

## Forgotten passwords

With [email](email.md) set up, the sign-in page has a **Forgot password?** link. It works once, for 30 minutes. Where you require a one-time code, it never replaces that.

## Stop requiring it

Set `REQUIRE_ADMIN_MFA=false` in the same places and restart. Nobody is asked for a code from then on. An admin who no longer needs their authenticator can turn it off under **Your account**, in the menu under their picture.
