# Troubleshooting

The common problems, and what to check first.

## See what is wrong

```bash
docker compose -f deploy/compose/docker-compose.yml --env-file .env ps
docker compose -f deploy/compose/docker-compose.yml --env-file .env logs api --tail 100
```

## Install

| What you see                              | What to check                                                              |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| The API stops with "Mail is half set up"  | The message names the missing mail setting. Add it, or remove them all     |
| It refuses to start without `KEYCLOAK_DB` | An older install. Follow [Upgrades](upgrades.md), and never add it by hand |
| `/ready` does not say `"ready":true`      | The database or the file store is not up yet                               |

## Files

| What you see                           | What to check                                                             |
| -------------------------------------- | ------------------------------------------------------------------------- |
| An upload says the storage may be full | Free up space until more than 6 GB are free, wait a minute, and try again |

## Sign-in

| What you see                                    | What to check                                          |
| ----------------------------------------------- | ------------------------------------------------------ |
| The provider says the redirect address is wrong | It must match exactly, with `https` and the short name |
| The LMS says there is no account                | The email in the LMS is different, or not verified yet |
| A sign-in button stopped working for everyone   | The client secret expired. Create a new one            |

## Still stuck

Open an issue on [GitHub](https://github.com/creatium-ai/creatium-lms/issues). Leave passwords, keys and people's names out of it.
