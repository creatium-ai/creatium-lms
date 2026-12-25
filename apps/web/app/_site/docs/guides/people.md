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
