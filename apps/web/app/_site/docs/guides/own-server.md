# Your own server

One machine, one settings file, one command. Your data never leaves the server.

**Status:** tested by a real install on every change, and on a new DigitalOcean server with HTTPS.

## Before you start

- A server with Docker and Compose v2
- 15 GB of free disk space
- For a public address: ports 80 and 443 open, and two names pointing at the server, such as `learn.example.org` and `auth.example.org`

## Steps

1. Get the code and copy the settings file.

```bash
git clone https://github.com/creatium-ai/creatium-lms.git
cd creatium-lms
cp .env.example .env
```

2. Make two different passwords. Run this twice.

```bash
openssl rand -hex 24
```

3. In `.env`, set `POSTGRES_PASSWORD` and `KEYCLOAK_ADMIN_PASSWORD` to those values, and `BOOTSTRAP_ADMIN_EMAIL` to the first admin's email.
4. For a public address with HTTPS, set these too. Certificates are fetched and renewed for you.

```dotenv
COMPOSE_PROFILES=https
LMS_WEB_URL=https://learn.example.org
KC_HOSTNAME=https://auth.example.org
KC_PROXY_HEADERS=xforwarded
LMS_WEB_PORT=127.0.0.1:3000
LMS_API_PORT=127.0.0.1:4000
```

5. So that people you invite can choose their own password, set these too. Leave them out if everyone signs in through a school, a company or LDAP.

```dotenv
SIGN_IN_ACCOUNTS_URL=http://keycloak:8080
SIGN_IN_ACCOUNTS_CLIENT_ID=lms-accounts
SIGN_IN_ACCOUNTS_CLIENT_SECRET=your-client-secret
```

Run `openssl rand -hex 32` and put what it prints in place of `your-client-secret`.

6. Start it. The command waits until everything is healthy.

```bash
docker compose -f deploy/compose/docker-compose.yml --env-file .env up -d --build --wait
```

7. Continue with [After the install](after-install.md).

## Without a public address

Leave out step 4, but set these two. Without them, others on your network can reach the LMS, even when `ufw` blocks the ports.

```dotenv
LMS_WEB_PORT=127.0.0.1:3000
LMS_API_PORT=127.0.0.1:4000
```

The LMS then runs on `http://localhost:3000`, on this machine only.

## Open the Keycloak console

Some guides send you to Keycloak, the sign-in service. With HTTPS on, its console is closed to everyone.

1. In `.env`, let in your own public IP address. Never use a private range.

```dotenv
KEYCLOAK_ADMIN_FROM=203.0.113.7
```

2. [Restart the LMS](settings.md#after-a-change), then open `https://auth.example.org/admin`.
3. When you are done, remove the line and restart it once more.
