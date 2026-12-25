# Try it with sample data

Fill an empty install with 50 made-up people, courses and progress, so every screen has something to show.

## Add it

Start the LMS once first, so the database is ready. Then, on your own server:

```bash
docker compose -f deploy/compose/docker-compose.yml --env-file .env run --rm \
  -e ALLOW_SAMPLE_DATA=true api \
  node node_modules/@open-lms/db/dist/sample-data/main.js load
```

Running it twice changes nothing.

## Take it out

```bash
docker compose -f deploy/compose/docker-compose.yml --env-file .env run --rm api \
  node node_modules/@open-lms/db/dist/sample-data/main.js remove
```

This deletes the sample organization only. If someone has added to it, the command stops and lists what else would go. Add `--force` to delete that too.

## Good to know

- `ALLOW_SAMPLE_DATA` has to be in the command itself. A line in `.env` does not count, so nobody fills a real install by accident.
- The sample people have no passwords. They are there to look at, not to sign in as.
