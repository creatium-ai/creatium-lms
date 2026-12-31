# Signed results

How a score comes back from a coach, a roleplay or an assessment that runs on a site of your own.
It is the way back of the [context launch](context-launch.md). It is off until an install sets
`LAUNCH_RESULT_SENDERS` ([setup](../deploy.md#scores-from-your-own-coaches-roleplays-and-assessments)).

```
 LMS ── signed packet, by way of the browser ──► far end's page ──► far end's server
  ▲                                                                       │ verifies the packet,
  │                                                                       │ runs, scores
  └───────────── POST resultUrl { "result": "<signed result>" } ◄─────────┘
```

The learner's browser carries the packet, which says which launch this is, and never the score. A
learner can read their packet and can call `resultUrl`, but has none of the keys the LMS trusts, so
they cannot make a result. What the LMS's own page reports of a session is
[practice](context-launch.md#the-result-route): it is kept apart from signed scores, and no report
shows it.

## What the far end is handed

The packet of the [context launch](context-launch.md), an ES256 JWS signed by the LMS.

| Opens           | Where the packet is                                                            | What it holds                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Coach, roleplay | The start message of the page around it                                        | As described in [context packet](context-packet.md)                                                                              |
| Link            | The end of the address: `#lms_packet=<packet>`, after `&` if it had a fragment | `item.kind` is `assessment`; no learner, no skills. `tgt` is all that follows the origin in the saved link, such as `/take?id=7` |

A link gets a packet only when its origin is in `LAUNCH_RESULT_SENDERS`. Every other link opens
exactly as it was saved. Browsers send the fragment to no server and in no `Referer`, so the far
end's page reads it, takes it out of the address and hands it to its own server.

The far end's server checks the packet by the
[verifier rules](context-launch.md#verifier-rules-the-coach-server-and-the-roleplay-server). It
keeps `attemptId`, `resultUrl` and `tgt` with the session, on the server, and never takes them from
the browser on their own.

A packet names no company. One LMS can hold several, and every one of them may open the same link.
If the far end has to know whose session it is, save a link of its own for each company, such as
`/take?id=7&for=acme`: `tgt` is signed, so nobody can change it on the way. Two launches never
share an `attemptId`, so results can't be mixed up between companies.

## The result

`POST <resultUrl>` with `{ "result": "<compact JWS>" }`, `content-type: application/json`, and no
other credential. The JWS:

| Part         | Value                                                                               |
| ------------ | ----------------------------------------------------------------------------------- |
| Header `alg` | `ES256`                                                                             |
| Header `typ` | `lms-result+jwt`                                                                    |
| Header `kid` | A key of the sender's key set                                                       |
| `iss`        | The sender's origin, the packet's `aud`: `https://coach.example.com`, with no slash |
| `aud`        | The packet's `resultUrl`, unchanged                                                 |
| `jti`        | The packet's `attemptId`                                                            |
| `tgt`        | The packet's `tgt`. It must be the coach, agent or assessment that really ran       |
| `iat`, `exp` | Now, and at most 15 minutes later. Sign again for a later try                       |
| `score`      | From 0 to 1. Leave it out, or send null, when the session is over and has no score  |

The public keys are at `<iss>/.well-known/jwks.json`, or at the address after `=` in the setting.
The LMS keeps them for ten minutes and asks again, at most once a minute, for a `kid` it does not
know. So publish a new key before you sign with it, and send a result that was answered with 502 again.

| Answer                                                                                          | The sender                             |
| ----------------------------------------------------------------------------------------------- | -------------------------------------- |
| 200 `{ "recorded": true }`                                                                      | Is done                                |
| 401 `unauthenticated`: not signed by a trusted site for this launch                             | Stops, and looks at its key and claims |
| Other 403, 404, 409: not enrolled, no such launch, unpublished                                  | Stops                                  |
| 403 `company_closed`: the company is closed, or is being moved                                  | Tries again later, signed afresh       |
| 502 `provider_unavailable`: the LMS could not read the keys, or they do not hold this `kid` yet | Tries again later, signed afresh       |
| 429, other 5xx, no answer                                                                       | Tries again later, signed afresh       |

Send it before telling the page that the report is ready, so the page can show the score at once.
The same result may be sent again. For one launch the score with the latest `iat` counts, in whatever
order they arrive. So sign a score again only while it is still the newest one.

## What the LMS does with it

`apps/api/src/routes/signed-result.ts`; the checks are in
`apps/api/src/modules/context/signed-result.ts`.

- The signature is checked before the database is asked anything.
- Only refused results count toward the limit of one address. A good one is taken whatever else
  came from there.
- The sender must run what that launch opened: the same origin and the same id (`tgt`). So one
  assessment's result cannot be used for another.
- A result completes the course, or the item of a course.
- Each launch of a trusted site is written to `signed_launches` as it opens, with what it opened. The
  score lands on that row. A launch from before the site was in the setting takes no score.
- Opening the course again keeps the earlier launches. The latest launch that has a score is the one
  shown, so a late result of an earlier one never replaces it.
- Within one launch, the score with the latest signing time (`iat`) counts. At the same signing
  time, the higher score wins in either delivery order. Send corrections with a later `iat`.
- A result without a score leaves any score already recorded in place.
- An admin sees the score in the progress reports with no pass or fail, because these have no pass
  mark. It is left out once the course opens something else.
- The log has one line with ids and whether there was a score, never the score.

## What it does not prove

That the score is right, or who sat in front of the screen. The first is up to the sender: it has to
work the score out on its server, from what its server holds. A score worked out in the learner's
browser is still the learner's word after a server has signed it.
