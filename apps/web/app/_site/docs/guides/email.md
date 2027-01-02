# Invites by email

Send invites through your own mail server. Until you set this up, the admin gets a link to copy for each invite.

## In the LMS

This works when your install has one company, company sign-up is off, and email is not set on the server. You need the Admin role.

1. Open **Settings**, then **Company** and **Email**.
2. Choose **Google Workspace or Gmail**, **Microsoft 365** or **Another provider**, and enter the account and the sender.
3. Choose **Send me a test email**, then **Save**.

If the page says that email can't be set up yet, `CONNECTOR_SECRETS_KEY` is missing. Make one with `openssl rand -base64 32`, add it to the API's settings and start the API again. Keep a copy apart from your database backup.

**Forgot password?** and emailed sign-in codes do not use this account. They need the settings below.

## On the server

These settings win over what is saved in the LMS. An install that several companies share needs them.

1. Add your mail settings. On your own server they go in `.env`.

```dotenv
SMTP_HOST=smtp.example.org
SMTP_PORT=587
SMTP_USER=lms-mailer
SMTP_PASSWORD='your-mail-password'
MAIL_FROM="Example School <no-reply@example.org>"
LMS_WEB_URL=https://learn.example.org
```

2. Let only the account that runs the LMS read that file.

```bash
chmod 600 .env
```

3. Restart the LMS with the lines under [After a change](settings.md#after-a-change), so it reads the new settings.

4. Invite an address of your own that is not in the LMS yet. The link in the email works for 7 days.

## Emails about sign-in changes

Once email is set up, the LMS emails people when they add or change a password under **Your account**, turn two-step sign-in on or off, or disconnect Google. There is no separate setting.

Each change takes effect right away. The LMS sends one email per change, in order. If the mail server is down, the LMS tries again for up to 12 hours.

Each email names the company, shows when the change happened in UTC and has no links. See [what to do if you don’t recognize a change](learner-guide.md#if-you-get-an-email-about-a-sign-in-change).

## Emails about new courses

Once email works, learners can get an email when they get a course.

1. Open **Settings**, then **Email**.
2. Turn on **Course emails**.

It is off until you do. Nobody gets an email about courses they had before, and people you invite get their invite first.

The email goes out about 10 minutes after the course is given, so courses given together are in one email. If the mail server is down, it is tried again for 12 hours. The page says when emails have not gone out.

## Due date reminders

Learners can also get an email before and after the due date of a course.

1. Open **Settings**, then **Email**.
2. Turn on **Due date reminders**.
3. Choose the days. At first these are 7 days and 1 day before, and 1 day and 7 days after.

Each change is saved at once. Learners get one reminder a day at most. It has all of their courses that are due soon or late, with a button for each.

Nobody gets a reminder about days before you turned it on, or about a course they completed.

A day ends at midnight UTC, so an email can arrive in the evening of the day before in America.

## Weekly emails to team managers

With **Due date reminders** on, choose what team managers hear once a week: **Who is late**, **Who finished a course**, or both. Both start off unchecked. Turning reminders off stops all of these emails and keeps your choices.

The settings must be on when the week starts on Monday at midnight UTC. In America that is Sunday evening. Each manager gets one email of each kind for all the teams they manage and the teams below them. Managers never appear on their own lists. If there is no one to name, they get no email.

If a sign-in group makes someone a manager, they get the email if they signed in on the web in the last 7 days. A manager role given directly always counts.

The email about who is late lists up to 20 people with overdue courses, starting with those who are furthest behind, and up to 5 courses for each. It links to **Analytics**. A learning path's due date counts even if the course has no due date of its own.

The email about who finished a course lists the people who did from Monday to Sunday of the week before, with the course and the day. It also lists up to 20 people and 5 courses for each.

## If an email does not arrive

The invite is still made, and the admin can copy its link. The API log has a line `invite mail failed` with a reason.

| Reason starts with             | What to check                                    |
| ------------------------------ | ------------------------------------------------ |
| `EDNS`, `ESOCKET`, `ETIMEDOUT` | The host, the port, and the network between them |
| `ETLS`                         | The mail server's certificate                    |
| `EAUTH`                        | The user name and password                       |
| `ESENDER`                      | The sender address                               |
| `EENVELOPE`                    | The address on the invite                        |
