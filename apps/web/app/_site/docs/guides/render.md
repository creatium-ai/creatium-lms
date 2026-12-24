# Render

The blueprint creates everything the LMS needs in your own Render account. Best for a trial.

**Status:** tested on a live Render account on 24 December 2026. It was ready in about 6 minutes.

## Before you start

- A Render account
- A card on your Render account. The blueprint creates six paid or metered resources, so check the total Render shows you first

## Install

1. Open the [Render deploy page](https://render.com/deploy?repo=https://github.com/creatium-ai/creatium-lms).
2. Give the blueprint a name. Render asks for nothing else.
3. Select **Deploy Blueprint** and wait until every service is live.

Render connects the services and makes the secrets for you.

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

To require [two-step sign-in](two-step.md) of every admin, set `REQUIRE_ADMIN_MFA` to `true` on `api` and `auth` and redeploy both, before you create the account.

## Good to know

- **Invites work at once.** Pass on the link the LMS shows you. To send them by email, [set up email](email.md).
- **SCORM and cmi5 courses** are off until you give them their own address. See [Videos and packages](videos-packages.md).
- **Your own domain:** set `LMS_WEB_URL` on `web`, `api` and `auth`, then redeploy the three.

Next: [After the install](after-install.md).
