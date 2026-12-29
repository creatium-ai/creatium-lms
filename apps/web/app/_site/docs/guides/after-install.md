# After the install

Three checks, the first admin, then the setup wizard.

## Check it works

1. Open the API's `/ready` address. On your own server that is `http://localhost:4000/ready`. It should say `"ready":true`. On Railway, Coolify and Dokploy, skip this: the platform checks it for you.
2. On your own server, check the file store. The command should finish without an error.

```bash
curl -fsS http://127.0.0.1:8333/lms
```

3. Open your web address with `/admin` at the end. You should see the sign-in page. On a new Render, Google Cloud, AWS or Railway install, you see **Create your admin account** instead.

## Create the first admin

**On Render and Railway,** open your web address and create the account there. Do it right away: until then, anyone who finds the address can.

**On Google Cloud,** open the link that the install shows at the end. **On AWS,** [add the private code from the server](aws.md#create-your-admin-account) to the setup link first.

**On Coolify and Dokploy,** the install already made the account. [The guide](coolify-dokploy.md#sign-in-for-the-first-time) says where its password is.

**On Kubernetes,** follow **Create the first admin** in `docs/deploy.md`.

**On your own server,** run this. It prints the address to open and a temporary password, once.

```bash
bash scripts/first-admin.sh
```

With a temporary password, you give your name and choose your own password at the first sign-in. Then open the menu under your picture and check that it says **Admin**. Only after that, remove the first admin settings, as **First sign-in** in `docs/deploy.md` describes. On Render, Google Cloud, AWS and Railway there is nothing to remove.

## Finish the setup

The wizard has up to four steps: **Brand**, **Content**, **Email** and **People**. You can skip any of them. It leaves out **Email** when email cannot be set up in the LMS, such as when it is already set on the server.

Then add your [first course](courses.md), or look around with [sample data](sample-data.md).

## Keep it safe

- Set up [backups](backups.md) before you invite people.
- Read [Upgrades](upgrades.md) before each new version.
- To send [invites by email](email.md), add your mail account. Email stays off until you do.
