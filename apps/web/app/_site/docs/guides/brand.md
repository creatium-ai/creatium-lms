# Name, logo and coach

Put your organization's name and logo on every page. Admins change the logo, colors and pictures under **Brand** in the admin area. Colors and the learner theme save themselves, with **Undo** beside them. The logo and pictures go live with **Publish**. The settings below are what shows until they do.

## Your name and logo

1. Open `.env` and add these lines.

```dotenv
LMS_NAME="Example School"
LMS_ICON=/icon.png
LMS_LOGO=https://example.org/logo-white.svg
LMS_LOGO_ON_LIGHT=https://example.org/logo-dark.svg
```

2. Restart the LMS with the lines under [After a change](settings.md#after-a-change).

| Setting             | Where it shows                                               |
| ------------------- | ------------------------------------------------------------ |
| `LMS_NAME`          | The menu, the footer and the browser tab                     |
| `LMS_ICON`          | The browser tab, including sign-in                           |
| `LMS_LOGO`          | The learner pages, which are dark. Use a white or light logo |
| `LMS_LOGO_ON_LIGHT` | Admin sign-in, sign-up and setup, which are light            |

Use an `https` address or a path on this site for the logos and icon. Set `LMS_ICON` on Keycloak too.
The front page uses `LMS_FRONT_PAGE_MARK` first.

Under **Brand**, select the **Tab icon** row or use **Get my brand** to try your website’s icon.
Choose **Publish** to make it live. **Reset** brings back the company logo when it is about square, or else the installation icon.

## The password page

Keycloak draws this page. Open the `lms` realm's settings in its console and set **HTML Display name**:

```text
<img src="https://example.org/logo-dark.svg" alt="Example School">
```

## A coach on the home page

Learners see a coach with a **Talk to your coach** button. It opens your coach beside the page.

| Setting           | What it is                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------- |
| `LMS_COACH_URL`   | The https address the button opens. Without it, the coach says that it is not connected yet |
| `LMS_COACH_NAME`  | The coach's name                                                                            |
| `LMS_COACH_IMAGE` | The https address of the coach's picture                                                    |

On Kubernetes, these are `learner.name`, `learner.logo`, `learner.icon`, `learner.logoOnLight` and `learner.coach` in the chart.
