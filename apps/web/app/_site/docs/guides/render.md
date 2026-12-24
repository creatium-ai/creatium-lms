# Render

The blueprint creates everything the LMS needs in your own Render account. Best for a trial.

**Status:** tested on a live Render account on 24 December 2026. It was ready in about 6 minutes.

## Before you start

- A Render account
- A card on your Render account. The blueprint creates six paid or metered resources, so check the total Render shows you first
- The first admin's real email address

## Install

1. Open the [Render deploy page](https://render.com/deploy?repo=https://github.com/creatium-ai/creatium-lms).
2. Give the blueprint a name, and enter the first admin's email address.
3. Select **Deploy Blueprint** and wait until every service is live.

Render connects the services and makes the secrets for you.

## Sign in for the first time

1. In Render, open `auth`, then **Environment**, and copy `FIRST_ADMIN_PASSWORD`.
2. Open your `web` address with `/admin` at the end.
3. Sign in with the admin's email address and that password.
4. Choose your own password.
5. Open the **Account** menu and check that **Roles** says **Admin**.
6. Only then remove `FIRST_ADMIN_PASSWORD` and `BOOTSTRAP_ADMIN_EMAIL` from `auth`, and `BOOTSTRAP_ADMIN_EMAIL` from `api`.

Can't sign in? Render starts `auth` a second time on its own, so wait a minute after the install. The `auth` log should say `First admin account applied.`

To require [two-step sign-in](two-step.md) of every admin, set `REQUIRE_ADMIN_MFA` to `true` on `api` and `auth` before the first sign-in, then redeploy both.

## Good to know

- **Invites work at once.** Pass on the link the LMS shows you. To send them by email, [set up email](email.md).
- **SCORM and cmi5 courses** are off until you give them their own address. See [Videos and packages](videos-packages.md).
- **Your own domain:** set `LMS_WEB_URL` on `web`, `api` and `auth`, then redeploy the three.

Next: [After the install](after-install.md).
