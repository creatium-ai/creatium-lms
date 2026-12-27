# How it works

A few services on your own infrastructure. People only ever see one web address.

## The parts

| Part       | What it does                                      |
| ---------- | ------------------------------------------------- |
| Web app    | The pages learners and admins open                |
| API        | The rules, the data and every connection          |
| Postgres   | Courses, people and progress                      |
| File store | Uploaded videos, lesson files and course packages |
| Keycloak   | Sign-in, passwords and one-time codes             |
| Valkey     | A cache for short-lived data                      |

## Two areas, one install

- **Learners** open your web address and see their courses, skills and progress.
- **Admins and creators** add `/admin` to that address for courses, people, analytics and settings.

## Your data

Everything is stored in your own database and file store. Data leaves only when you turn on something that sends it, such as email, an outside tool or an AI assistant. Nothing about a learner goes to a coach until you allow it.

## Where to go next

- Choose a platform, such as [your own server](own-server.md)
- Follow [After the install](after-install.md)
- See [what is ready and what is coming](status.md)
