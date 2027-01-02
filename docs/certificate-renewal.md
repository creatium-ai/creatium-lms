# Renewing a certificate

A course can give a certificate that expires. The person who holds it can take the course again to
get a new one: from 60 days before its last day, the page of the finished course has a **Renew**
button beside the certificate.

`POST /me/courses/:courseId/certificate/renewal` begins it, for whoever asks and nobody else.

## The rules

- **When:** from 60 days before the certificate expires, and any time after. Days are in UTC.
- **The new certificate** comes when the course is finished again. Finished before the old one
  expires, it runs from that day. Finished on that day or later, it runs from the day of finishing. How
  long it runs is what the course says at that moment.
- **The old certificate** stays as it is. Both can be downloaded.
- **One at a time.** The next can begin when this one is finished and the new certificate is due.

It is refused, with the reason, when the person has no certificate from the course, it never expires,
it has more than 60 days left, a renewal has begun already, their access ended or was taken away, the
course is not published, or it gives no certificates any more. The audit log keeps who began one.

When certificates are switched off before the person finishes, the renewal ends and gives none. It
also ends when somebody undoes the completion by hand that the certificate came from, unless the
person had completed the course themselves. So a mark that is given again gives one certificate.

## What "completed" means meanwhile

The course **was** completed, and stays so with its first date: in every count, report and file, for
rules and learning paths, and for reminders. Finishing it again does not move that date.

- **The learner** sees the course as in progress, with their lessons to do again. A place or a wait for
  a classroom date to come ends, and a message asks them to choose a date again.
- **Admins** see it as completed. `renewing: true` beside it says that the person takes it again.
  The API leaves that out for everyone else.
- **Scores, and the history of each lesson,** are those from before until the lesson has a new final
  score, or is completed again.
- **Lessons marked as completed by hand** are to do again too. Who marked them, when and why stays in
  the history of each lesson. An admin can mark the lesson again, and can no longer undo the old mark.
- **Time spent** adds up all rounds, for admins, in files and in the learner's own total. To include
  it in the [single-course CSV](analytics.md), select **Time spent (seconds)** under **CSV columns**.
- **If their access ends,** or the course is unpublished, the course reads as completed for the learner
  too, until it opens again.

## What is kept

No result is deleted. What the person did before is set aside: each attempt keeps its id, result, score
and times. Only its number goes below zero, and its lesson moves from `item_id` to `past_item_id`.
The database refuses every later change to it, so a player that is still open cannot write into it.

An outside tool has one score for each person, which the next one replaces. So the ones there are
copied to `lti_earlier_results` first. A tool does not say which launch a score is for. After a
renewal began, a score from before the person opened the lesson again is ignored.

**Work handed in for an assignment** stays readable for the trainer and the learner, marked as from
before the renewal. Work that still waits can be reviewed. That answer and its score belong to the
earlier round: they complete nothing in the new one, and its own final score goes first. Where other
learners review it, work of an earlier round is given to nobody any more.

A file that was added and never handed in is the one thing that goes: nobody could hand it in or take
it away any more. The learner is told before they confirm. Files that were handed in stay with their
work.

All of it is in the file of a person's data, and moves with the company to another server.
