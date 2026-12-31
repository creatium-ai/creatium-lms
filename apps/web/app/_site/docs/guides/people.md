# People, teams and groups

Add people one by one, by invite, or straight from your directory.

## Invite people

1. Open **People** and choose **Invite people**.
2. Paste the email addresses, one per line or with commas.
3. Pick a role and, if you like, a team.
4. Choose **Send invites**.

Without [email](email.md), you get a link for each person to pass on yourself. The links show only once.

## Import a list

Open **People**, choose **Import CSV** and pick your file. It can be up to 5 MB, with up to 20,000 people. The LMS checks the file first and shows what it found. Nothing is saved until you confirm.

Tick **Also update people who are already here** to change them with the same file. They are found by email, and the check lists each change with the old and the new value.

| Column | What it does for someone who is here                                         |
| ------ | ---------------------------------------------------------------------------- |
| name   | Replaces the name they have                                                  |
| team   | Places them, or moves them out of the one team that was set by hand          |
| role   | Is added to the roles they have. Nobody who is here becomes an admin by file |

An empty cell or a missing column changes nothing. Someone who is moved loses the courses they have only through the team they leave.

A line is left out, with the reason, for someone who is deactivated, is in several teams, or whose name or team a directory keeps. A file never changes an email, takes a role away or deactivates anyone. If someone is changed after the check, nothing is saved, and you check the file again.

### Your own fields

Your company can keep fields of its own about people, such as an employee number. An admin makes them in **Settings**, under **Fields for people**. See [how to make a field](https://github.com/creatium-ai/creatium-lms/blob/main/docs/fields-for-people.md#make-a-field).

In an import, a column with the name of a field fills it, for new people and for those you update. Capital letters make no difference. The check names the fields it found, and the columns it does not use.

| Field holds | What to write in a cell                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------- |
| Text        | Any text. In some fields, no two people can have the same                                               |
| Number      | Digits and a point, such as `1234.5`. `1,234` is not read                                               |
| Date        | Best as `2026-12-28`. `3/4/2026` is only read if another date in the column shows which part is the day |
| List        | The name of a choice. A file never adds one to the list                                                 |

A line with a value that cannot be used is left out, with the name of the field and the reason.

If one of these fields is renamed or deleted after the check, nothing is saved, and you check the file again.

## Create their sign-in account too

An invite can also create the account, so people pick their password from the link. Add these settings and start the LMS again. Leave this off if people sign in through a school, a company or LDAP.

```dotenv
SIGN_IN_ACCOUNTS_URL=http://keycloak:8080
SIGN_IN_ACCOUNTS_CLIENT_ID=lms-accounts
SIGN_IN_ACCOUNTS_CLIENT_SECRET=your-client-secret
```

Run `openssl rand -hex 32` and put what it prints in place of `your-client-secret`.

## Teams or groups?

Each new part of your company is a team. Existing divisions stay in place.

|                       | Teams                            | Groups                |
| --------------------- | -------------------------------- | --------------------- |
| Shape                 | Teams can sit inside other teams | A flat list           |
| Good for              | Who reports where, and managers  | A cohort or a project |
| Can be kept by a sync | Yes                              | Yes                   |

Both can be given a course, and people who join later get it too.

## Give someone a copy of their data

1. Open **People** and choose the person.
2. Under **Status**, choose **Download their data**.

You get one ZIP file. `index.html` is a page to read, and the JSON files hold the same in full for other programs.

| In the file                                                                       | Not in the file                          |
| --------------------------------------------------------------------------------- | ---------------------------------------- |
| Details, teams, groups and roles                                                  | Passwords and how they sign in           |
| Enrollments, attempts, scores and skill levels                                    | Names and emails of other people         |
| What lessons saved about them                                                     | What is in the courses                   |
| Connected services by name, and consents                                          | Keys of those services, and what is read |
| Last activity, emails the LMS sent by itself, and what the audit log says of them | Notes of an AI coach                     |

The audit log in the file includes what the person did with their own connected services. It leaves out changes they made to courses, settings and other people.

The LMS removes other people's email addresses and the codes in links that open lessons from saved lesson text. Read it before you pass the file on, as the person may have named others.

People can also download their own data in **Settings**. The [audit log](audit-log.md) keeps who made each file. It is not a backup, and it cannot be imported.

## When someone leaves

Choose **Deactivate**. They can no longer sign in, and their history is kept. You can turn the account on again at any time.
