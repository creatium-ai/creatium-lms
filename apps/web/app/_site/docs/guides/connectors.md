# Connectors

Let learners connect the tools they already use. The LMS then sees the names of their files, meetings, tickets and deals. It only reads, and it never keeps what is inside them, except a file that an author copies into a course.

**Status:** built and tested with stand-ins. Not yet tried with a real account at each provider.

## What it reads

| Tool                              | What the LMS sees                                     |
| --------------------------------- | ----------------------------------------------------- |
| Google Drive, OneDrive            | Names of recent files                                 |
| Google Calendar, Outlook Calendar | Names of meetings, two weeks back and two weeks ahead |
| Notion                            | Names of the pages they pick                          |
| Jira, Linear                      | Names of their issues                                 |
| GitHub                            | Names of their issues and pull requests               |
| Salesforce, HubSpot               | Names of their accounts, companies and deals          |

Each learner connects their own account, and only that learner sees what comes from it.

## Turn it on

1. Create a key, and keep it apart from your database backup.

```bash
openssl rand -base64 32
```

2. Add these settings, then start the API again.

| Setting                 | What it is          |
| ----------------------- | ------------------- |
| `CONNECTORS_ENABLED`    | `true`              |
| `CONNECTOR_SECRETS_KEY` | The key from step 1 |

The API also needs the web address of your LMS in `LMS_WEB_URL`, starting with https. People come back to it after they connect. Set `CONNECTOR_RETURN_URL` only if they should come back to another address. Without either one, admins see no tools to connect.

## Offer a tool

1. Create your company's own app at the provider. The steps for each one are in `docs/connectors.md`.
2. In the LMS, open **Settings**, then **Connections** and **Connectors**.
3. Choose **Connect** on the tool's card, then enter the client ID and the client secret.

Learners only see the tools you added.

## Copy a file into a course, or hand it in

With Google Drive or OneDrive set up, people who make courses can copy a PDF, Word or PowerPoint file from it. They sign in for that one file, and the LMS keeps its own copy. People who learn can pick a file the same way when they hand in work. A Google document comes as a PDF. `docs/connectors.md` says what to add at Google.

## Take it away

A learner can disconnect at any time. That deletes the token and everything that was read. When an admin removes a tool, it is disconnected for everyone.
