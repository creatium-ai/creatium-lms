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

1. Open **Settings**, then **Connections** and **Outside tools**, and choose **Add tool**. You need the Admin role.
2. Enter the login address, the launch address and the key from whoever runs the tool.
3. Copy **Our addresses** back to them.
4. Choose **Test connection**.

## Use it in a course

1. In the course's content, choose **Add lesson**, then **Outside tool**.
2. Choose the tool. A name and a link in the tool are optional.
3. Choose **Add tool**, then save the course.

The lesson opens in a new tab. It is done when the tool sends back a result.

To assign a tool on its own, open **Library**, choose **Add to library**, then **Assessment**, and choose the tool.

## What a tool learns about people

For LTI tools, set `CONTEXT_INSTALL_MODE=connected`, then tick name, email or role for each tool. A course that opens a coach or a roleplay has **What it may read** on its page. There you choose which profile fields and connected app records it may read. Memory is separate. When enabled, coaches and roleplays can also see the last five lessons with summaries and scores, completed courses and dates, and practice history.
