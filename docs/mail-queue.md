# The mail queue

The emails the LMS sends by itself wait in the table `mail_queue`. Invites, sign-in codes and test
emails do not: they are sent at once, while somebody waits for the answer.

## Sign-in changes

A person gets an email each time they add or change their password under **Your account**, turn
two-step sign-in on or off, or disconnect Google. A first password chosen from an invite sends none.
There is no switch for these emails.

- **What it says**: the change, the company where they made it, and when, in UTC. It has the logo and
  colors of the company when it has an address of its own. It holds no link, password or code. A
  company whose name could become a link, as "acme.com", is "your company" in it. A name such as
  "Acme S.p.A." stays.
- **One email a change, in order.** The next one waits until it is known how the one before went. So
  do those of somebody who uses the same account in several companies, whatever company each change
  was made in.
- **It always goes to the owner of the account**, also when they are deactivated or the company is
  closed before it is sent. Otherwise somebody who takes over an account could keep them from
  hearing of it.
- **The change never waits for the mail server.** If the email cannot be added to the queue, the
  change stands, and the API logs `own sign-in: notice not queued`.
- **Two-step sign-in** is turned on at the sign-in server. Where it is required of admins, the LMS
  sends the email when it first sees the new authenticator on the person's page, within a day. The
  time in it is that of the setup. For an account in several companies, only the first one that sees
  it sends an email.

## For whoever runs the server

Each API server looks once a minute and sends up to 30 emails, one after the other. Several servers
share the work, and the database keeps two of them from sending the same email.

Companies take turns. On each turn the server shuffles the kinds of email, so a course email can
go out even when thousands of reminders are ahead of it.

- **The mail server cannot be used, or gives no answer for two people in a row.** All sending pauses, and
  goes on after 1, 5, 15 and then every 60 minutes, until an email goes out. After 12 hours the emails
  that waited all that time have failed.
- **It gives no answer for one address** within 10 seconds, before it was given the email. Only that email
  waits, like one that it asks to send later. Each such try holds up the server's other emails for those
  10 seconds.
- **It never answered after it was given an email.** That email may have arrived, so it is not sent
  again, and all sending pauses. An email is also not sent again when the API stops halfway.
- **It refuses an email.** The email is tried again after 1, 4, 12 and 24 hours, each counted from the
  try before, because a provider also refuses everybody for a while, as after a daily limit. The fifth
  time it has failed.
- **It asks to come back later.** The email is tried again after 1, 5, 15 and then every 60 minutes. It
  has failed after 12 hours and at least 4 tries.
- **An email may not be sent yet**, as its course is not published or the person has no invite
  that works. It is back in line about a minute after it may be sent. Its 12 hours start then. A
  reminder more than 7 UTC days past its scheduled day is skipped.
- **There is no mail server.** The emails wait for 12 hours as well.
- **There is no `LMS_WEB_URL` for the links.** Course emails, reminders, saved
  reports and the weekly emails to team managers wait for 12 hours and then have failed, whatever
  else goes out meanwhile. Those about a sign-in have no link, and go out. While one of several API servers has the address and can send, it
  sends them all, and none fails for this.
- **A company is closed, or a person is deactivated.** Their emails wait for a day, in case that is undone.
  Then they have failed, so somebody who is activated again after months gets no old news. Those about
  a sign-in go out all the same.
- **A backup is put back.** What waited in it may have been sent since the backup was made, so none
  of it is sent. The LMS sees this by itself for a dump of the database, however old. For a copy of
  the disk it sees it when the copy is more than a day old. From a newer one, an email that waited
  when the copy was made can go out twice.
- **Every API server stands still for more than a day.** What waited is not sent, as this looks the
  same as a copy of the disk.

After a backup or such a standstill, emails that were held are not sent either.

An email that is over is removed from the table after 90 days.

The API log says how each one went, by the person's id and never with an address or a text:

| Log line                     | What it means                                                                                                                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `email sent`                 | The mail server took it                                                                                                                                                                       |
| `email not sent yet`         | It is tried again. [What the reason means](deploy.md#test-it)                                                                                                                                 |
| `email refused`              | The mail server refused the address or the email. The fifth time it has failed                                                                                                                |
| `email may not have arrived` | The connection or the API stopped halfway, or the LMS stood still or was put back from a backup (`RESTORED`). It is not sent again                                                            |
| `emails paused`              | All sending waits for `minutes`, because of `reason`                                                                                                                                          |
| `email given up`             | 12 hours went by without the mail server taking it, there was no `LMS_WEB_URL` for so long (`NO_WEB_ADDRESS`), its company is closed (`CLOSED`), or its person is deactivated (`DEACTIVATED`) |
| `email not written`          | A fault in the LMS. It is tried again                                                                                                                                                         |
| `mail queue not looked at`   | The database did not answer. The next look is a minute later                                                                                                                                  |

[Due date reminders](due-reminders.md) have two lines of their own.

## For developers

Add a row in the same transaction as what it tells of, with a `kind`, a `key` and a `send_at`. The
`key` names what is told, so that it is not added twice in a company while the row is there.
What comes with time and not with a change, as a reminder does, is added by `fill` in
`apps/api/src/mail-queue/writers.ts`, before each round.

Then add a writer for the kind in the same file. It is called at the moment of
sending, reads what is true then, and answers nothing when there is nothing left to say.

All that waits for one person, and is of one kind, goes into one email, except changes to a sign-in:
each has its own (`OWN_SIGN_IN`), and they wait for each other by account and not by person. Only
what failed before waits for its own next try. While one is on its way, nothing else of that kind is
taken for the same person: what the next one says can depend on how the first one went. The writer
reads what it says through `readForEmail`, as `readCourseLetter` does. That first puts back what may
not be sent any more since the email was taken, as its course is not published now. The writer finds
the rest by `claim`, and nothing changes in between.

A row that is over stays for 90 days, so the table is mostly those. Read it through the index of what
can be sent (`ended_at is null and not held`), and look up what else a row needs by its key, as `sendable` does. A
join can be planned for a queue that was empty a minute ago.

`mail_queue_look` tells a database that was put back from a dump by the transaction that wrote its
row. A migration that writes that table anew looks the same, so it has to delete the row.
