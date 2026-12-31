# Check background jobs

On the install host, from the repository root, run:

```sh
pnpm --filter @open-lms/db db:jobs list
```

The command uses `DATABASE_URL` or reads the database address from the checkout's `.env` file. It lists jobs that have started on this server. A job can be running, worked, partly worked, or failed. If a running job has not reported a heartbeat for two minutes, its `stopped` field is true. A stopped status can also mean its heartbeat is delayed.

The `lesson-files` job runs at startup and every 15 minutes when file storage is available. Other replicas skip their scheduled round while the current worker has a healthy heartbeat. A stale heartbeat allows takeover. If an object cannot be removed, its record stays available for a later sweep. An operator retry uses the same retention and company checks.

The `notifications` job checks at startup and every 30 seconds. Each run processes up to ten due notifications per company, for up to 100 companies. It delivers to active members through their LMS inbox. Deleted teams and courses receive nothing. For chosen people and saved groups, the job uses the people selected when the message was created. Even if you delete a saved group, scheduled messages still go to those people if they are active at delivery. Inbox delivery needs no mail server or extra settings. The job result covers inbox delivery. Optional phone alert failures appear separately in the API logs.

The `package-files` job runs at startup and every 15 minutes, with up to 50 storage prefixes per round. Other replicas skip their scheduled round while the current sweep is healthy. A stale heartbeat still allows takeover. Ordinary rounds continue if job tracking is unavailable, so an older worker may still finish an in-flight deletion during takeover or a tracking outage.

The `video-files` job uses the same healthy-run guard. One round claims up to 50 video rows and still checks for stray multipart uploads and expired playback grants. Other replicas skip their round while the current worker is healthy, so adding replicas does not increase the video row limit for that round.

Company import checks for work every five seconds. An idle check leaves the last recorded result and any pending retry in place. A claimed import is tracked as soon as it starts. A retry request uses the normal claim rules. If a company move is blocked, resume it from the company move screen.

To ask for one more round of a failed or stopped job, use its current name and run ID from the list:

```sh
pnpm --filter @open-lms/db db:jobs retry <job> <run-id>
```

The retry uses the existing worker, its usual claim rules, and its feature settings. It is picked up on a scheduled or retry poll. A newer run makes the old run ID ineligible. If the original run recovers before its pending retry is picked up, the request is cleared. Mail with an uncertain delivery result stays in that state.

Only one worker claims a retry for `package-files`. Ordinary sweeps on different API replicas can still overlap, so the same storage prefix can be checked or deleted more than once. Deleting a prefix that is already gone is safe.

The list contains server-level counts, timestamps and short error codes. Use existing worker logs to investigate individual failures.

The mail job counts messages marked as given up or uncertain during the round as failures. Queue entries from one attempted delivery count once in that round, even after a retry releases the claim. Older retries without a recorded delivery ID count per entry. If cleanup fails partway through, completed cleanup batches still count. Send totals are available only after sending finishes. A round that also sends mail is listed as partly worked. Waiting for a mail server alone is not a failed delivery. Retrying the job never resends uncertain messages.
