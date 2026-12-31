# Certificate preview

The SQL here is an unnumbered experiment. It has no migration journal entry. The regular
schema export excludes these tables. Only `openCertificateTestDb` loads the SQL, into a
disposable PGlite database. Leave it out of shared and live databases.

## What the tests cover

A new completion on an enabled course creates a private award in the same transaction.
If a later operation rolls back the completion, the award rolls back too. A failed award
insert raises a warning with a SQLSTATE and leaves the completion intact. Repeated writes
for the same completion cannot add a second active award. A missing name leaves a pending
row until the learner supplies a usable name. A manual mark keeps the day the author
chose. Undoing the mark withdraws its award.

A null term means the certificate never expires. A fixed term is 1 to 120 calendar months.
An early renewal starts on the previous expiry day. A late renewal starts on the new
completion day. Tests simulate a later completion directly. They do not start a new
learner attempt.

## Before integration

- Check migration ordering, the generated schema snapshot, organisation moves, exports and
  retention. Test permissions, lock contention and concurrent writes on PostgreSQL 17.
- A failed award currently has no automatic replay. Reconciliation must handle missed
  completions, names saved concurrently with completion and manual corrections.
- The settings control and private API are for local review. The course page does not
  request the card, and the live API does not register the routes.
- The learner certificate list, name prompt, renewal workflow, PDF storage and download,
  admin list, verification and provider integrations are separate work.
