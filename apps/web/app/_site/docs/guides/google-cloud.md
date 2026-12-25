# Google Cloud

One button installs the LMS on one server in your own Google Cloud project, with HTTPS. Best for a trial.

**Status:** tested on a live Google Cloud project on 25 December 2026: the install, a backup and a restore. It was ready in about 10 minutes.

## Before you start

- A Google account
- A Google Cloud project with billing turned on. You can make one in the first step. Google asks for a payment card if you have never used it
- About 30 US dollars a month for the server, until you delete it. The daily backups cost a little more

## Install

1. Open the [install guide in Google Cloud](https://shell.cloud.google.com/cloudshell/editor?cloudshell_git_repo=https://github.com/creatium-ai/creatium-lms&cloudshell_git_branch=main&cloudshell_tutorial=deploy/google-cloud/tutorial.md&show=terminal). Tick **Trust repo** and confirm.
2. Choose a project in the guide. No project in the list? Check at the top right that you use the right Google account.
3. Copy the one line into the black window with a click, and press **Enter**. It asks where your learners are. There is nothing else to fill in.
4. Wait 5 to 10 minutes, until a link appears.

## Create your admin account

Open the link and enter your name, your email address and a password of your own. The [setup wizard](after-install.md#finish-the-setup) opens.

Only someone with that link can create the account. If you closed the window, run the same line again and it shows the link again.

## Backups

A copy of the whole server is made every day by itself and kept for 14 days. To go back to one, open the install guide from step 1 again, choose the same project, run this in the black window and pick a day. The LMS is closed for a few minutes.

```bash
bash deploy/google-cloud/install.sh --restore
```

## Delete it

Run this in the same place. It deletes every course, person and file, and all the backups. Google then stops charging for the server.

```bash
bash deploy/google-cloud/install.sh --remove
```

## Good to know

- **Invites work at once.** Pass on the link the LMS shows you. To send them by email, [set up email](email.md).
- **SCORM and cmi5 courses** work without more settings.
- **The web address** comes from sslip.io, a free service that turns the server's number into a name. It is fine for a trial, but the LMS stops opening if that service stops.

Next: [After the install](after-install.md).
