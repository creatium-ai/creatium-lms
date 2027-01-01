# Messages between people

Two people of the same company can write to each other in the LMS: text only, up to 2,000
characters, no files and no groups. **It is off until an admin turns it on** in **Settings >
Messages**.

## Who can write to whom

- People who have the same course now.
- A person and the manager of their team, or of the unit above it.
- A learner and the people who run their course: whoever may change courses in the whole company and,
  by the audit log, has changed this one. Downloading it or giving it to people is no change. The
  learner can begin. Who runs the course finds its people with the right to see the progress of the
  whole company, and can otherwise answer.

It is asked again for every message. When a course ends for one of them, or someone changes teams,
they can still read what they wrote but not write more. Nobody can search the whole company: the way
to somebody starts at one of your courses or your team. Only names are shown, never email addresses.

## What each person can do

- **Turn messages off** for themselves. Nobody can write to them then.
- **Block** the other person. That person is not told.
- **Delete** a message of their own. It goes away for both.
- **Report** a message of the other person.

Somebody who can't be written to gives the same answer for every reason.

## What admins see

**Only reported messages.** A report copies the message and up to five before it. The copy stays when
the sender deletes the message, until an admin closes the report. An admin does not see a report about
their own message: another admin has to. Every conversation says this above the field to write in.

There is no page, file or API call that shows an admin anything else. Whoever runs the server can read
the database and its backups, as with everything in the LMS. The audit log says that messages were
turned on or off, that an admin read the reported messages and that a report was closed, never who
wrote or what.

## Notices

A conversation has one notice in the bell until it is read. Once it is marked as read there, the next
message makes it new again. It sends no email. Phone alerts only say how many notices there are, and
none come in quiet hours.

## Limits

One person can send 20 messages a minute and 300 a day, begin conversations with 20 new people a day,
and report 20 messages a day. Deleted messages count too.

## How long it is kept

Messages are kept until somebody deletes them. Nothing is deleted on its own.

- **Turned off for the company:** nobody can read or write, and the notices go. What was written is
  kept, and is there again when messages are turned on.
- **Download my data** has the messages the person sent. Not those they got, which are the other
  person's. A file an admin makes about somebody has no messages.
- **When somebody is deactivated,** their conversations stay. The other person can still read them,
  and nobody can write in them. Reports by or about them stay until an admin closes them. The LMS has
  no way yet to delete a person.
