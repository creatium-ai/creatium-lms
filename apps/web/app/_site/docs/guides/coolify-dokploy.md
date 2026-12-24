# Coolify and Dokploy

One file installs the LMS on your own server, from ready images. Nothing is built there.

**Status:** tested with a real install on Coolify 4.7 and Dokploy 0.31, on a new DigitalOcean server. The LMS was ready in about two minutes.

## Before you start

- A server with 4 GB of memory, with Coolify or Dokploy on it
- Two names with HTTPS, one for the LMS and one for sign-in
- The first admin's real email address
- Access to the images. While they are private, you need a token that can read packages. For Coolify, run `docker login ghcr.io` on the server. For Dokploy, add the registry in Dokploy itself

## Coolify

1. Give the server a **wildcard domain** that starts with `https://`.
2. Create a **Docker Compose Empty** resource and paste `deploy/one-click/docker-compose.yml` from the repository.
3. Under **Environment Variables**, enter the first admin's email as `BOOTSTRAP_ADMIN_EMAIL`. Coolify makes the addresses and passwords.
4. Check that the domains of `web` and `auth` start with `https://`, then deploy.

## Dokploy

1. In a copy of the repository, run this and copy what it prints.

```bash
node scripts/dokploy-import.mjs
```

2. Create an empty **Compose** service. Under **Advanced**, paste the text at **Import**.
3. Under **Environment**, enter the first admin's email as `BOOTSTRAP_ADMIN_EMAIL`. For your own domains, also change `SERVICE_URL_WEB` and `SERVICE_URL_AUTH`. Both start with `https://`.
4. Under **Domains**, edit both `web` and `auth`: enter your own domain if you have one, turn on **HTTPS**, and choose **Let's Encrypt** as the **Certificate Provider**. Then deploy.

Use two domains of your own if you can. For a trial, the `sslip.io` names that Dokploy makes can also work, although Dokploy does not promise HTTPS on them. Sign in only when the address opens with `https://` and the browser shows no warning. Otherwise the password travels unprotected.

## Sign in for the first time

1. Wait until every service is healthy. The first start takes a few minutes.
2. Copy `SERVICE_PASSWORD_FIRSTADMIN` from the environment variables.
3. Open the address of `web` with `/admin` at the end, and sign in with the admin's email and that password.

Can't sign in? The `auth` log should say `First admin account applied.`

SCORM and cmi5 courses stay off with this file. Next: [After the install](after-install.md).
