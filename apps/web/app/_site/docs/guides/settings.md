# Settings

On your own server, every setting is a line in one file, `.env`. The full list, with a comment on each, is `.env.example` in the repo.

## Needed

| Setting                   | What it is                                |
| ------------------------- | ----------------------------------------- |
| `POSTGRES_PASSWORD`       | The database password                     |
| `KEYCLOAK_ADMIN_PASSWORD` | The first password of the sign-in service |
| `BOOTSTRAP_ADMIN_EMAIL`   | The first admin's email                   |

## Your address

| Setting            | What it is                                   |
| ------------------ | -------------------------------------------- |
| `LMS_WEB_URL`      | The address people open                      |
| `KC_HOSTNAME`      | The address of the sign-in service           |
| `COMPOSE_PROFILES` | Set to `https` to get certificates by itself |

## Your look

| Setting             | What it is                                                                            |
| ------------------- | ------------------------------------------------------------------------------------- |
| `LMS_NAME`          | The name beside the menu and in the browser tab                                       |
| `LMS_ICON`          | Browser tab icon for the LMS and Keycloak, as an https address or a path on this site |
| `LMS_LOGO`          | Your logo for dark backgrounds, as an https address                                   |
| `LMS_LOGO_ON_LIGHT` | The same logo for light pages                                                         |

See [Name, logo and coach](brand.md) for where each one shows.

## Your content

| Setting                | What it is                                                       |
| ---------------------- | ---------------------------------------------------------------- |
| `VIDEO_MAX_BYTES`      | The largest video, in bytes. Empty means 20 GiB                  |
| `LESSON_FILE_MAX_MB`   | The largest PDF, Word file or slide deck, in MB. Empty means 100 |
| `SCORM_CONTENT_ORIGIN` | A separate address that SCORM courses play from                  |
| `LMS_COACH_URL`        | The coach on the learners' home page                             |

## Turn things on

| Setting                                    | What it turns on                                    |
| ------------------------------------------ | --------------------------------------------------- |
| `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`      | [Emails](email.md) and password resets              |
| `SIGN_IN_ACCOUNTS_URL` and two more        | [Sign-in accounts from invites](people.md)          |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | [Continue with Google](google.md)                   |
| `LMS_PUBLIC_URL`, `LTI_KEY_ENCRYPTION_KEY` | [Coaches and outside tools](outside-tools.md)       |
| `MCP_ENABLED`                              | [Claude and ChatGPT for learners](ai-assistants.md) |

## After a change

On your own server, run all of these lines in the LMS folder. `docker compose restart` keeps the old values.

```bash
compose=(docker compose -f deploy/compose/docker-compose.yml --env-file .env)
if [[ -f .env.installed ]]; then
  compose+=(-f deploy/compose/images.yml --env-file .env.installed)
fi
"${compose[@]}" up -d --wait
```

The middle lines keep the version you installed. Without them, an install from ready images would be replaced by a build of the code in the folder.
