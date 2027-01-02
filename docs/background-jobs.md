# Check background jobs

## In Settings

Open **Settings > Company > Background jobs** beside **Email**. Like the email server settings, this page requires `platform.manage` on an installation with one company and company sign-up off. On a shared installation, use the command below.

Failed and stopped jobs appear first. A stopped job shows when it started. A run that partly worked shows as failed with the failure count. **Try again** appears only for a fully failed or stopped job with a worker running on this server. **Turned off** follows the last result when the worker has not started on the server that answers: another server may run it. A request says **Will run again shortly** until the worker picks it up or the run recovers. The page asks for the newest results every minute while somebody uses it. After five minutes without a key press or pointer move it stops, so an open page does not keep anybody signed in, and it reads again when the person is back.

## Company imports

With no move in progress, there is nothing to retry. A move that can continue on its own follows the usual retry rules. A move waiting for an admin needs a separate step.

On the new server, use an admin account with `platform.manage`. Check `GET /admin/move-in` and fix any problem shown in `trouble`. Send `POST /admin/move-in/start` with no body to start or resume the move. A 204 response means the worker can continue. Check progress with the same GET request. See [move setup](deploy.md#an-lms-that-moves-to-its-own-server) for server requirements.

## API

`GET /admin/jobs` returns `items` for all known jobs, including ones that never ran. Each item has a `job` key, plain `name`, `outcome` (worked, failed, running, stopped or never), `runId`, `startedAt`, `finishedAt`, `lastSuccess`, `failures`, `canRetry` and `retryRequested`. A job without a worker has `turnedOff: true`. A blocked company import has `importBlocked: true`. Both retry flags are false in either case and when there is no move to import. Missing times and run IDs are null. The only error category is `work_failed`. No error text is returned.

Send `POST /admin/jobs/:job/retry` with `{"runId":"<seen run ID>"}`. A successful response has `result` set to `requested` or `already_requested`. Only a new request adds `background_job.retry_requested` to the audit log. A 409 with `job_changed` means the run changed or cannot be retried. Read the list again before trying another run. An unknown job returns 400. Both routes enforce the same access rules as the page. The list and the check are read together.

## Command line

On the install host, from the repository root, run:

```sh
pnpm --filter @open-lms/db db:jobs list
```

The command uses `DATABASE_URL` or reads the database address from the checkout's `.env` file. It lists jobs recorded in this database. A job can be running, worked, partly worked, or failed. If a running job has not reported a heartbeat for two minutes, its `stopped` field is true. A stopped status can also mean its heartbeat is delayed.

The `lesson-files` job runs at startup and every 15 minutes when file storage is available. Other replicas skip their scheduled round while the current worker has a healthy heartbeat. A stale heartbeat allows takeover. If an object cannot be removed, its record stays available for a later sweep. An operator retry uses the same retention and company checks.

The `notifications` job checks at startup and every 30 seconds. Each run processes up to ten due notifications per company, for up to 100 companies. It delivers to active members through their LMS inbox. Deleted teams and courses receive nothing. For chosen people and saved groups, the job uses the people selected when the message was created. Even if you delete a saved group, scheduled messages still go to those people if they are active at delivery. Inbox delivery needs no mail server or extra settings. The job result covers inbox delivery. Optional phone alert failures appear separately in the API logs.

The `course-places` job runs at startup and every minute. It gives free places in a course to the people on its waitlist, in the order they came, and tells the people who can answer requests about new ones, at most once a day for each course. Where [direct managers answer](manager-requests.md), it tells that manager instead, once for each request. Each course is locked while it is looked after, so several servers can run it at once. Most places are given at once when somebody is removed. The job finds the rest, such as access that ended by itself. It also counts learners again when a group or a field of theirs changed and a lesson is for [some people](optional-lessons.md#for-some-people) only: 2,000 learners in each run, the next ones in the next run.

The `course-backups` job runs at startup and every 15 minutes when video storage is available. Each run first removes files that a newer one replaced, then makes the file of up to 50 courses, one after the other. Large companies therefore need several runs for a full round. Other replicas skip their round while the current worker is healthy. A course that is too large, or a company with no room left, does not count as a failure: **Settings > Course backups** names the course and the reason. A file that failed for another reason is tried again after six hours. Parts of an upload that a stopped server left behind are dropped after a day.

The `package-files` job runs at startup and every 15 minutes, with up to 50 storage prefixes per round. Other replicas skip their scheduled round while the current sweep is healthy. A stale heartbeat still allows takeover. Ordinary rounds continue if job tracking is unavailable, so an older worker may still finish an in-flight deletion during takeover or a tracking outage.

The `video-files` job uses the same healthy-run guard. One round claims up to 50 video rows and still checks for stray multipart uploads and expired playback grants. Other replicas skip their round while the current worker is healthy, so adding replicas does not increase the video row limit for that round.

Company import checks for work every five seconds. An idle check leaves the last recorded result and any pending retry in place. A claimed import is tracked as soon as it starts. A retry request uses the normal claim rules. If a company move is blocked, an admin must resume it before the worker can continue.

In the command output, a retry is pending only when `retryRunId` equals `runId`. A different, non-null `retryRunId` identifies the earlier run that triggered this retry. It can remain visible even after the retry fails.

Only a run with `outcome: "failed"` or `stopped: true` can be retried. Runs marked `worked` or `partly` are ineligible. Use the current `name` and `runId` from the list, even when retrying a failed retry.

```sh
pnpm --filter @open-lms/db db:jobs retry <job> <run-id>
```

The command writes directly to the database. Check that a worker is running and has work to claim before requesting a retry. The worker checks on its usual schedule or on a retry poll. A newer run makes the old run ID ineligible. If the original run recovers before its pending retry is picked up, the request is cleared. Mail with an uncertain delivery result stays in that state.

Only one worker claims a retry for `package-files`. Two sweeps overlap only during a takeover or while job tracking is unavailable, and then the same storage prefix can be checked or deleted more than once. Deleting a prefix that is already gone is safe.

The list contains server-level counts, timestamps and short error codes. Use existing worker logs to investigate individual failures.

The mail job counts messages marked as given up or uncertain during the round as failures. Queue entries from one attempted delivery count once in that round, even after a retry releases the claim. Older retries without a recorded delivery ID count per entry. If cleanup fails partway through, completed cleanup batches still count. Send totals are available only after sending finishes. A round that also sends mail is listed as partly worked. Waiting for a mail server alone is not a failed delivery. Retrying the job never resends uncertain messages.
