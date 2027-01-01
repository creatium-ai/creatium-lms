# Community

People of one company write posts and reply to each other in the LMS: questions, tips, news. **It is
off until an admin turns it on** in **Settings > Community**. Then it is in the top menu of the
learner pages.

## Who sees it

Everybody who is active in the company, and nobody else. Two companies never see each other's posts.
Everybody sees the name of who wrote something, never an email address.

## What each person can do

- **Write a post:** a title of up to 120 characters and a text of up to 5,000.
- **Reply** to a post. A reply has no replies of its own.
- **Change or delete** their own posts and replies. A changed one says "Edited". Deleting a post
  deletes its replies too, and nothing of a deleted text is kept.
- **Report** a post or a reply of somebody else.
- **Search** the titles, texts and replies.

Text is plain, with line breaks. Web and mail addresses in it become links. There are no pictures,
files, likes or HTML. The post with the newest reply is first.

## What admins can do

Whoever may change the settings of the company also sees, on the same page, what was reported. They
can keep it or remove it. They can also remove any post or reply, close a post for new replies, and
pin up to three posts to the top. Nobody is told who reported something, and an admin does not see a
report about their own post: another admin has to. Each of these is in the audit log, without the
text and without the name of the writer.

## Notices

Somebody gets a notice in the bell when there is a new reply to their post, or in a post where they
replied. A post has one notice, which becomes new again with the next reply. There are no emails. Each
person can turn these notices off under **Settings > Emails and alerts**.

## Limits

One person can write 5 posts and replies a minute and 100 a day, 20 of them posts, and report 20 times
a day. Deleted ones count too.

## How long it is kept

Until somebody deletes it. Nothing is deleted on its own.

- **Turned off for the company:** nobody can read or write. What was written is kept, and is there
  again when Community is turned on.
- **Somebody is deactivated:** they can't open it. Their posts stay, with their name.
- **Somebody is deleted:** their posts stay, and say "Former member".
- **Download my data** has the posts and replies the person wrote, and when they reported something.
- **Moving the company to another server** takes the posts and the reports with it.

## In the API

| Call                                                               | Who                                   |
| ------------------------------------------------------------------ | ------------------------------------- |
| `GET`, `POST /me/community`                                        | Everybody: the posts, and a new one   |
| `GET`, `PUT`, `DELETE /me/community/{id}`                          | Everybody reads. The writer changes   |
| `POST /me/community/{id}/replies`, `/report`                       | Everybody                             |
| `GET`, `PUT /admin/community`                                      | `platform.manage`: the switch         |
| `GET /community/reports`, `DELETE /community/reports/{id}`         | `platform.manage`: see and close them |
| `DELETE /community/posts/{id}`, `PUT .../closed`, `PUT .../pinned` | `platform.manage`                     |

The writer of a post makes its `id`, so sending it again after a lost answer adds nothing. Somebody
who can't read a post gets `404`, the same as for one that does not exist.
