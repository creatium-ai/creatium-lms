# After the install

Three checks, the first admin, then the setup wizard.

## Check it works

1. Open the API's `/ready` address. On your own server that is `http://localhost:4000/ready`. It should say `"ready":true`.
2. On your own server, check the file store. The command should finish without an error.

```bash
curl -fsS http://127.0.0.1:8333/lms
```

3. Open your web address with `/admin` at the end. You should see the sign-in page.

## Create the first admin

On your own server, run this. It prints the address to open and a temporary password, once.

```bash
bash scripts/first-admin.sh
```

On Render, Railway, Coolify and Dokploy, the install already made this account. Its password is where the guide for your platform says. On Kubernetes, follow **Create the first admin** in `docs/deploy.md`.

Then remove `BOOTSTRAP_ADMIN_EMAIL` from your settings.

Sign in with it. You then give your name and choose your own password. We recommend that every admin turns on [two-step sign-in](two-step.md).

## Finish the setup

The wizard asks how people sign in, how you add them and where your content comes from. Then add your [first course](courses.md), or look around with [sample data](sample-data.md).

## Keep it safe

- Set up [backups](backups.md) before you invite people.
- Read [Upgrades](upgrades.md) before each new version.
- To send [invites by email](email.md), add your mail settings. Email stays off until you do.
