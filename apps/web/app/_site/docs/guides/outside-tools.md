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

## Add one from a file

Some tools come as one file, called an add-on. Whoever runs the server has to allow its maker first, in `LTI_ADDON_HOSTS`.

1. Choose **Add from a file** and choose the file.
2. Read what it asks for, and tick only what you allow.
3. Choose **Add tool**, and give its maker the addresses, and the secret if there is one.

Its code runs at its maker, never in your LMS.

When its maker sends a newer file, choose **Update from a file** in its menu. You see what changes. If it wants more than before, you are asked again, and it gets nothing new without your tick.

To stop it for a while, choose **Pause** in its menu. Nobody can open it then, and it is told nothing. Its lessons and scores stay.

## Use it in a course

1. In the course's content, choose **Add lesson**, then **Outside tool**. An add-on has a card of its own there, with its name.
2. Choose the tool. A name and a link in the tool are optional.
3. Choose **Add tool**, then save the course.

The lesson opens in a new tab. It is done when the tool sends back a result.

To assign a tool on its own, open **Library**, choose **Add to library**, then **Assessment**, and choose the tool.

## Let another LMS open a course

People who work in another LMS can open one of your courses from there, without a second sign-in.

1. On **Outside tools**, choose **Share a course**. Name the other LMS and choose a published course.
2. Enter our three addresses at the other LMS. Let it open the course in a new window.
3. Choose **Set up** in the menu of the course, and copy what the other LMS shows: issuer, client ID, deployment ID and its three addresses.
4. Tick **Send scores back** if it should know who finished. That includes people who finished before you ticked it.

Each person from there gets an account of their own. It opens only that course, has no role, and is never joined to an account with the same email. Courses for the whole company are not given to it. If somebody else is signed in to the browser, they are asked first. After 8 hours they open the course again from their LMS. **Remove** ends the way in at once and keeps what people finished.

## What a tool learns about people

Nothing, until you allow it. For LTI tools, set `CONTEXT_INSTALL_MODE=connected`, then tick name, email or role for each tool.

A tool can also read who is in a course it is used in, when you tick **Read who is in a course**. It gets names, and email addresses only with a second tick.

A course that opens a coach or a roleplay has **What it may read** on its page. There you choose which profile fields and connected app records it may read. Memory is separate. When enabled, coaches and roleplays can also see the last five lessons with summaries and scores, completed courses and dates, and practice history.
