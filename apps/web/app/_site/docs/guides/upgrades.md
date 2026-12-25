# Upgrades

The upgrade script takes a backup first. If a step fails, it stops and prints how to go back.

## Before you start

- Keep your `.env`. Never copy `.env.example` over it
- Docker Compose 2.24.4 or later, and the tools from [Backups](backups.md)
- All six services running and healthy
- Read `docs/upgrade.md` in the repo for changes you make by hand

## Steps

1. Get the new code.

```bash
git pull
```

2. Upgrade the sign-in service. This also makes the backup. Keep the folder it prints, and go on only when it says it worked.

```bash
scripts/upgrade.sh --keycloak-only
```

3. Build and start the rest.

```bash
docker compose -f deploy/compose/docker-compose.yml --env-file .env up -d --build --wait
```

4. Check that it is healthy, then sign in and open a course and a file.

```bash
curl -fsS http://localhost:4000/health
```

Numbered releases with ready images come later. **Releases** in `docs/upgrade.md` has the steps for those.

## If it fails

Run the commands it printed, in order, in the same window. Do not delete a database or a volume. After a power cut, follow **If an upgrade fails** in `docs/upgrade.md` before you start anything again.
