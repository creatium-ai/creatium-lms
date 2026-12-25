# Backups

One command saves the database, the sign-in accounts and the files. On Google Cloud, use [its own daily backup](google-cloud.md#backups) instead, and [the same on AWS](aws.md#backups).

## Take a backup

1. Run this from the repo folder. You need Docker Compose, AWS CLI v2 and `jq`.

```bash
backup=$(scripts/backup.sh) && cat "$backup/manifest.json"
```

2. Check that `keycloak` is `true`. That means the sign-in accounts are in it.
3. Copy the folder to another place, and protect it like a password. Save your `.env` separately, because it is not in the backup.

## Every night

This runs at 02:17. Create the backup folder first, on a disk of its own.

```text
PATH=/usr/local/bin:/usr/bin:/bin
BACKUP_DIR=/var/backups/open-lms
17 2 * * * cd /opt/open-lms && flock -n "$BACKUP_DIR/.lock" scripts/backup.sh
```

Old backups are never deleted for you. A good start is 14 daily and 8 weekly copies.

## Restore

**Status:** a restore replaces the whole database. Take a fresh backup first if you can.

Follow **Restore** in `docs/backup.md` in the repo, in order. Practice it once on a spare machine before you need it.
