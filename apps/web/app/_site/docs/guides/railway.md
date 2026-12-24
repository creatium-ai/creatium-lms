# Railway

A template creates everything the LMS needs in your own Railway account. Best for a trial.

**Status:** tested from a template on a live Railway account on 24 December 2026. It was ready in about 3 minutes. That test named its admin in the settings, not on the page below. There is no public link to the template yet, so you make it once yourself.

## Before you start

- A Railway account with a payment method. The template creates six services, so check Railway's prices first

## Install

1. Make the template with the steps in `deploy/one-click/railway.md` in the repository, then open its link.
2. Deploy it. There is nothing to fill in.
3. Wait until every service is online.

Railway connects the services and makes the secrets for you.

## Create your admin account

**Do this right away.** Until you do, anyone who finds the address can create the admin account.

1. Open the address of `web` with `/admin` at the end.
2. Under **Create your admin account**, enter your name, your email address and a password of your own.
3. Sign in with them. The [setup wizard](after-install.md#finish-the-setup) opens.

| What you see                       | What to do                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| The sign-in service did not answer | Wait until the `auth` log says `LMS invite client applied.`, then try again     |
| This setup page has closed         | It closes four hours after `api` starts. Restart `api` and reload the page      |
| This LMS already has an admin      | If that was not you or someone you know, delete the install and deploy it again |

To require [two-step sign-in](two-step.md) of every admin, set `REQUIRE_ADMIN_MFA` to `true` on `api` before you deploy. `auth` takes it from there.

## Good to know

- **Invites work at once.** Pass on the link the LMS shows you. To send them by email, [set up email](email.md).
- **SCORM and cmi5 courses** work without more settings. They play from the public address of `api`.
- **Your name:** set `LMS_NAME` on `api`. On `web` and `auth`, set it to `${{api.LMS_NAME}}`. Then redeploy all three.
- **Your logo** is a setting on `web`. See [Name, logo and coach](brand.md).

Next: [After the install](after-install.md).
