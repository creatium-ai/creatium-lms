# Community

People of one company write posts and reply to each other in the LMS: questions, tips, news. **It is
off until an admin turns it on** in **Settings > Community**. Then it is in the top menu of the
learner pages, and each course has a discussion of its own.

## Who sees it

- **Community:** everybody who is active in the company.
- **The discussion of a course:** the people who have the course now, and everybody who may change
  courses. Somebody who loses the course loses the discussion too, with their own posts in it.

Nobody else. Two companies never see each other's posts, and a search finds only posts of the space
that is open.

Everybody sees the name of who wrote something, never an email address.

## What each person can do

- **Write a post:** a title of up to 120 characters and a text of up to 5,000.
- **Reply** to a post. A reply has no replies of its own.
- **Change or delete** their own posts and replies. A changed one says "Edited". Deleting a post
  deletes its replies too. Nothing of a deleted text is kept, unless a report of it still waits: see
  below.
- **Report** a post or a reply of somebody else.
- **Search** the titles, texts and replies.

Text is plain, with line breaks. Web and mail addresses in it become links. There are no pictures,
files, likes or HTML. The post with the newest reply is first.

## What admins can do

Whoever may change the settings of the company runs Community. Whoever may change courses runs the
discussions of the courses, and nothing in Community itself. They also see, on the same page, what
was reported, and "Edited" when it was changed after the first report. They can keep it or
remove it. They can also remove any post or reply, close a post for new replies, and pin up to three
posts to the top. Nobody is told who reported something, and an admin does not see a report about
their own post: another admin has to. Each of these is in the audit log, without the text and
without the name of the writer. One in the discussion of a course says which course.

### Deleted while a report waits

When the writer deletes a reported post or reply, it is gone at once for everybody else: in the
lists, the search, the counts and the notices. Only the admins who see the reports still have its
text, until one of them has dealt with it. It then says "Deleted by its writer", or "Deleted with its
post" for a reply that somebody else deleted with their post. There is nothing to keep, so there is
one button, **Done**, and nobody can report it any more.

- **Done** deletes the text for good. The audit log says that something was removed, without the text.
- The text goes too when the writer or everybody who reported it is deleted, or the course.
- The writer is not told about the report. **Download my data** does not have the text either, for
  them or for an admin.
- Until somebody presses **Done**, it stays in the list.
- An admin who deletes or removes their own reported text does not end the report: another admin has
  to.

## The switch of a course

The discussion of a course is on as soon as Community is on. It is turned off for one course in
**Courses > the course > Details > Discussion**. Then nobody can read or write in it. Its posts are
kept, and are there again when it is turned on. A copy of the course has the same switch and no posts.
The file of a course has neither.

## Notices

Somebody gets a notice in the bell when there is a new reply to their post, or in a post where they
replied. A post has one notice, which becomes new again with the next reply. There are no emails,
and no notice for somebody who can't open the post any more. Each person can turn these notices off
under **Settings > Emails and alerts**.

Like every new notice in the bell, it also counts in the [alert on the phone](deploy.md#phone-alerts)
of somebody who has the phone app. The alert says only how many notices are new. The phone switch on
the same page, **Alert my phone about new messages**, turns those alerts off, also for replies.

## Limits

One person can write 5 posts and replies a minute and 100 a day, 20 of them posts, and report 20 times
a day. Deleted ones count too.

## How long it is kept

Until somebody deletes it, or for a reported text until an admin has dealt with it. Nothing is deleted
on its own.

- **Turned off for the company:** nobody can read or write. What was written is kept, and is there
  again when Community is turned on.
- **A course is not published:** only those who may change courses can open its discussion.
- **A course is deleted:** nobody can. Its posts go for good with the course, a month later.
- **Somebody is deactivated:** they can't open it. Their posts stay, with their name.
- **Somebody is deleted:** their posts stay, and say "Former member". A text they had deleted, and that
  only waits for an admin, goes.
- **Download my data** has the posts and replies the person wrote, and when they reported something.
- **Moving the company to another server** takes the posts and the reports with it.

## In the API

| Call                                                               | Who                                                                |
| ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `GET`, `POST /me/community`                                        | Everybody: the posts, and a new one. `courseId`: those of a course |
| `GET`, `PUT`, `DELETE /me/community/{id}`                          | Everybody reads. The writer changes                                |
| `POST /me/community/{id}/replies`, `/report`                       | Everybody                                                          |
| `GET`, `PUT /admin/community`                                      | `platform.manage`: the switch                                      |
| `GET`, `PUT /courses/{courseId}/discussion`                        | `courses.manage`: the switch of a course                           |
| `GET /community/reports`, `DELETE /community/reports/{id}`         | Who runs the space: see and close them                             |
| `DELETE /community/posts/{id}`, `PUT .../closed`, `PUT .../pinned` | Who runs the space                                                 |

`platform.manage` runs Community, `courses.manage` the discussion of a course.

The writer of a post makes its `id`, so sending it again after a lost answer adds nothing. Somebody
who can't read a post gets `404`, the same as for one that does not exist.
