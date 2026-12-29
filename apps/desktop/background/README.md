# Your LMS in the background

Closing the last window leaves the app running. Click the company icon or book by the clock or in the Mac menu bar for **Today and next**. Right-click for **Open LMS**, **Pause notifications for 1 hour**, **Settings** or **Quit**. On Mac you can also use Command-Q.

**Settings → Your LMSs** lists the LMSs on this computer. On installed Windows and Mac apps, **Open when the computer starts** is off until you turn it on. When more than one site is saved, **Remove** clears that LMS's reminders and browser data on this computer. It leaves the server account alone.

**Course notifications** starts off for each LMS. Turning it off stops automatic reminders. Personal times set with **Remind me** are independent. Both use local quiet hours and the tray pause. Due days use UTC. The app groups simultaneous events and checks course access again when you click. Signing out cancels reminders for that account. Open the learner home and sign in to resume checks.

Each saved address gets its own Chromium session. The app keeps a local record of the site address, random partition ID, LMS and course IDs, dates, availability, settings and delivery history. Cookies stay in Chromium. Course names and response links are not stored in the reminder file. The existing `--hidden` smoke run is ephemeral.

## Email links

Use an **Open in Your LMS** link alongside a regular **Open in browser** HTTPS link. The second link also works on a computer without the app.

```text
yourlms://open?site=https%3A%2F%2Flearn.example.org%2Fteam&path=%2Fcourses
https://learn.example.org/courses
```

Encode the exact saved home as `site` and the learner path as `path`. Supported paths are `/learner`, `/courses`, `/courses/{courseId}` and `/courses/{courseId}/items/{itemId}`. IDs are UUIDs. Do not include credentials, return URLs or sign-in codes. Unknown homes and invalid routes open nothing. If the app cannot load a valid destination it offers to open it in the browser.

The installer needs to include this folder and register the `yourlms` scheme, including the URL type in the Mac app bundle. Development runs do not change the default protocol handler.

## Packaging and design

The tray follows the active site's public name and icon. For a custom fallback icon, include `tray-dark.png` and `tray-light.png` as extra resources alongside the app archive. Use a monochrome silhouette for the dark image, which also serves as the macOS template. Missing images fall back to the bundled book.

The panels use the shared Today and notification scripts and sandbox preloads. Regenerate the local stylesheet after changing Maker tokens with `node background/__tests__/tokens.test.mjs --write` from the desktop folder.

## Check on Windows

From the repository root, run the desktop unit tests and both Electron checks after installing the runtime as described in the desktop README.

```sh
pnpm --filter @open-lms/desktop test
pnpm --filter @open-lms/desktop test:desktop
pnpm --filter @open-lms/desktop test:background
```

The last check opens visible windows using a temporary profile, a loopback LMS and the uninstalled Windows reminder window. It waits for real timers and clicks through to the sample lesson. Set `DESKTOP_EVIDENCE` to a folder to capture the local windows. Check the local notices, startup and protocol activation on installed Windows and macOS builds separately.
