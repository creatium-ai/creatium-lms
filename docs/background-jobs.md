# Check background jobs

## In Settings

Open **Settings > Company > Background jobs** beside **Email**. Like the email server settings, this page requires `platform.manage` on an installation with one company and company sign-up off. On a shared installation, use the command below.

Failed and stopped jobs appear first. A stopped job shows when it started. A run that partly worked shows as failed with the failure count. Only a fully failed or stopped run offers **Try again**. A blocked company import says **Resume the company move** instead. A request says **Will run again shortly** until the worker picks it up or the run recovers. Reload to check the latest result.

## API

`GET /admin/jobs` returns `items` for all known jobs, including ones that never ran. Each item has a `job` key, plain `name`, `outcome` (worked, failed, running, stopped or never), `runId`, `startedAt`, `finishedAt`, `lastSuccess`, `failures`, `canRetry` and `retryRequested`. A blocked company import also has `importBlocked: true`. Both retry flags are false. Missing times and run IDs are null. The only error category is `work_failed`. No error text is returned.

Send `POST /admin/jobs/:job/retry` with `{"runId":"<seen run ID>"}`. A successful response has `result` set to `requested` or `already_requested`. Only a new request adds `background_job.retry_requested` to the audit log. A 409 with `job_changed` means the run changed or cannot be retried. Read the list again before trying another run. An unknown job returns 404. Both routes enforce the same access rules as the page. The list and the check are read together.

## Command line

On the install host, from the repository root, run:

```sh
pnpm --filter @open-lms/db db:jobs list
```

The command uses `DATABASE_URL` or reads the database address from the checkout's `.env` file. It lists jobs that have started on this server. A job can be running, worked, partly worked, or failed. If a running job has not reported a heartbeat for two minutes, its `stopped` field is true. A stopped status can also mean its heartbeat is delayed.

The `notifications` job checks at startup and every 30 seconds. Each run delivers up to ten due notifications to active members through their LMS inbox. A deleted audience receives nothing. This job needs no mail server or extra settings.

Company import checks for work every five seconds. An idle check leaves the last recorded result and any pending retry in place. A claimed import is tracked as soon as it starts. A retry request uses the normal claim rules. If a company move is blocked, an admin must resume it before the worker can continue.

To ask for one more round of a failed or stopped job, use its current name and run ID from the list:

```sh
pnpm --filter @open-lms/db db:jobs retry <job> <run-id>
```

The retry uses the existing worker, its usual claim rules, and its feature settings. It is picked up on a scheduled or retry poll. A newer run makes the old run ID ineligible. If the original run recovers before its pending retry is picked up, the request is cleared. Mail with an uncertain delivery result stays in that state.

The list contains server-level counts, timestamps and short error codes. Use existing worker logs to investigate individual failures.

The mail job counts messages marked as given up or uncertain during the round as failures. Queue entries from one attempted delivery count once in that round, even after a retry releases the claim. Older retries without a recorded delivery ID count per entry. If cleanup fails partway through, completed cleanup batches still count. Send totals are available only after sending finishes. A round that also sends mail is listed as partly worked. Waiting for a mail server alone is not a failed delivery. Retrying the job never resends uncertain messages.
