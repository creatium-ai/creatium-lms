# Claude and ChatGPT for learners

Learners can ask an assistant "Which courses do I have?" or "How far am I?" It reads only their own data. It changes nothing unless you let it work on draft courses. For people who make courses, it can also read your company's courses.

## Before you start

The assistant gets the learner's name, email, skills, courses and progress. From people who make courses it also gets the courses of your company, drafts too. Once you turn on the tools for people, admins, managers and auditors also share other people's names, emails, roles, groups and teams. Once you turn on the tools for progress, they share other people's results, and whose they are: the name, or the email of someone without a name. That is so with the tools for people off, too. Turn this on only if your organization allows that. Your LMS needs a public https address, and you need access to [Keycloak's console](own-server.md#open-the-keycloak-console).

## Turn it on

1. Follow **Connector setup** in `docs/architecture/mcp-server.md`. It sets the address and turns on `MCP_ENABLED`.
2. Register the assistant with your sign-in service. For Claude:

```bash
node scripts/register-mcp-client.mjs --client lms-claude --redirect https://claude.ai/api/mcp/auth_callback
```

3. Add the connector in your workspace.

|           | Claude                                         | ChatGPT                                     |
| --------- | ---------------------------------------------- | ------------------------------------------- |
| Where     | **Organization settings**, then **Connectors** | **Plugins**, then **Add custom MCP server** |
| Address   | The address of your LMS, ending in `/mcp`      | The same                                    |
| Client ID | `lms-claude`, no secret                        | `lms-chatgpt`, no secret                    |

For ChatGPT, copy the redirect address it shows and register `lms-chatgpt` with that one.

## What learners do

They choose **Connect**, sign in with their LMS account and allow access. The steps are also under **Settings** in the LMS.

## What it can read

- Their name, email and roles
- Their job role, teams and skills
- Their courses and progress

People who make courses can ask "What is in our fire safety course?" Their assistant can also read:

- The courses of your company, published or not
- The modules and lessons in them, and the pages written here
- The full address of each lesson that is a link. Some addresses open a document for anyone who has them

Learners and team managers don't get this.

Admins, managers and auditors can ask "Who still has to finish the fire course?" An admin turns this on first, under **Settings**, **Connections**, **MCP**. Their assistant can then also read, only for the people they may see:

- With **People** on: names, emails, roles, groups and teams
- With **Progress** on: how each person does in their courses, with dates, time spent and scores, and their name, or their email when they have no name

A manager of a team gets this for their own team only. Each group of tools has a switch there.

## Let it work on draft courses

People who manage courses can ask for a new course, or have a draft changed: its details, its modules, its links and the pages written here. Someone still checks and publishes it.

It can change every draft of your company, not only the ones that person made. It never publishes, assigns or deletes. The audit log says which assistant was used.

In a published course, a change waits. The course page shows old and new, and learners get it only after someone presses **Apply**.

1. Run the registration command above again for each assistant. Without this, nobody can connect.
2. Set `MCP_WRITE_ENABLED=true` for new drafts. Set `MCP_EDIT_ENABLED=true` beside it to allow changes too.
3. Restart the API.
4. Turn on **Create and change draft courses** in **Settings**, then **Claude and ChatGPT**. Without the second setting it is called **Create drafts**.
5. Ask people who are already connected to connect again. Until then their assistant does only what they agreed to before.

The full guides are `docs/connect-claude.md` and `docs/connect-chatgpt.md`.
