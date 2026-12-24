# Railway

A template creates everything the LMS needs in your own Railway account. Best for a trial.

**Status:** tested from a template on a live Railway account on 24 December 2026. It was ready in about 3 minutes. There is no public link to the template yet, so you make it once yourself.

## Before you start

- A Railway account with a payment method. The template creates six services, so check Railway's prices first
- The first admin's real email address

## Install

1. Make the template with the steps in `deploy/one-click/railway.md` in the repository, then open its link.
2. Select **Deploy Now**, open `api`, and enter the first admin's email address. It is the only thing Railway asks for.
3. Select **Deploy** and wait until every service is online.

Railway connects the services and makes the secrets for you.

## Sign in for the first time

1. In Railway, open `auth`, then **Variables**, and copy `FIRST_ADMIN_PASSWORD`.
2. Open the address of `web` with `/admin` at the end.
3. Sign in with the admin's email address and that password.
4. Choose your own password.
5. Open the **Account** menu and check that **Roles** says **Admin**.
6. Only then remove `FIRST_ADMIN_PASSWORD` and `BOOTSTRAP_ADMIN_EMAIL` from `auth`. After that, remove `BOOTSTRAP_ADMIN_EMAIL` from `api`.

Can't sign in? The `auth` log should say `First admin account applied.`

## Good to know

- **Invites work at once.** Pass on the link the LMS shows you. To send them by email, [set up email](email.md).
- **SCORM and cmi5 courses** work without more settings. They play from the public address of `api`.
- **Your name and logo** are settings on `web`. See [Name, logo and coach](brand.md).

Next: [After the install](after-install.md).
