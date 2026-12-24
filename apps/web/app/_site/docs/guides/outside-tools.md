# Coaches and outside tools

Open an AI coach, a roleplay or any other learning tool from a course. It uses LTI 1.3, the standard most learning tools speak.

## Turn it on

1. Create a key, and keep it with your database password.

```bash
openssl rand -base64 32
```

2. Add these settings, then start the LMS again.

| Setting                  | What it is                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `LMS_PUBLIC_URL`         | The https address where tools reach the LMS. Choose it once: after a change, every tool has to be set up again |
| `LTI_KEY_ENCRYPTION_KEY` | The key from step 1                                                                                            |

3. Send `/lti` on that address to the API.

## Add a tool

1. Open **Settings**, then **Outside tools**, and choose **Add tool**. You need the Admin role.
2. Enter the login address, the launch address and the key from whoever runs the tool.
3. Copy **Our addresses** back to them.
4. Choose **Test connection**.

A course opens the tool, and the tool sends back when a learner is done. To use one, make a new course and leave it empty. Its page then has a link to make the course from an outside tool.

## What a tool learns about people

Nothing, until you allow it. Set `CONTEXT_INSTALL_MODE=connected`, then tick name, email or role for each tool. For coaches and roleplays, **Settings**, **AI and data** decides whether they may read a learner's job role, teams and skills.
