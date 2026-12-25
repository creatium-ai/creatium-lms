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

## Create their sign-in account too

An invite can also create the account, so people pick their password from the link. Add these settings and start the LMS again. Leave this off if people sign in through a school, a company or LDAP.

```dotenv
SIGN_IN_ACCOUNTS_URL=http://keycloak:8080
SIGN_IN_ACCOUNTS_CLIENT_ID=lms-accounts
SIGN_IN_ACCOUNTS_CLIENT_SECRET=your-client-secret
```

Run `openssl rand -hex 32` and put what it prints in place of `your-client-secret`.

## Teams or groups?

|                       | Teams                            | Groups                |
| --------------------- | -------------------------------- | --------------------- |
| Shape                 | Divisions with teams inside them | A flat list           |
| Good for              | Who reports where, and managers  | A cohort or a project |
| Can be kept by a sync | Yes                              | Yes                   |

Both can be given a course, and people who join later get it too.

## When someone leaves

Choose **Deactivate**. They can no longer sign in, and their history is kept. You can turn the account on again at any time.
