# Your LMS for desktop

A development build for Windows and macOS. A company download opens the exact LMS home in an isolated window. Signed-out learners see that company's sign-in page and colors. Returning learners keep their session.

From the repository root, install the workspace dependencies and the Electron runtime for this computer.

```sh
pnpm install --frozen-lockfile
pnpm --filter @open-lms/desktop exec install-electron
DESKTOP_LMS_URL=https://learn.example.org/acme pnpm --filter @open-lms/desktop start
```

Source runs accept `DESKTOP_LMS_URL` at startup. Test builds can set it during packaging. Installed apps ignore the runtime variable. Use an HTTPS home without credentials, a query or a fragment. Only development and Test inputs allow HTTP on localhost or a loopback IP.

With no company or saved home the app waits. In your LMS go to **Settings → Desktop app → Open the app**. Check the full host and path before approving the setup link. This also works for another company. The download page is a separate change.

The title bar offers switching once two sites are saved. **Settings → Your LMSs** shows names and home addresses. **Remove** is available while another site remains. Each site has its own browser session, calendar and reminders. Closing a window keeps these on the computer. See [Background settings and email links](background/README.md).

Press F6 to move between the LMS and title bar, or Ctrl+K (Cmd+K on Mac) to find a course or lesson. The site supplies its sign-in colors. The app reads the public sign-in look for company paths and keeps a local PNG of the last valid icon. Other homes use their tab name or host and the bundled book. The [packaging guide](../../docs/desktop-builds.md) describes the platform limits.

## Verify

```sh
pnpm --filter @open-lms/desktop test
pnpm --filter @open-lms/desktop lint
pnpm --filter @open-lms/desktop typecheck
pnpm --filter @open-lms/desktop test:desktop
```

Run `node packaging/shots.mjs` from the desktop folder to capture the bundled pages off screen without taking focus, using sample data in `dist/shots`.

The desktop check needs a graphical session and the Electron runtime. It starts an ephemeral loopback server, serves the LMS sample lesson from this repository, and checks setup links, navigation, embedded frames and session isolation. Set `DESKTOP_EVIDENCE` to a folder to save first-open and lesson screenshots.

## Today and next

Choose the calendar button in the title bar from a signed-in LMS window. The schedule opens on demand and shows overdue and upcoming courses with due dates. Open a course by choosing its title. Use Refresh to see changes. Completed courses and courses without access stay out of the list.

Use **Remind me** to choose a local time for a course. Use **Change** to edit or remove the reminder. Closing the window keeps it set. Signing out stops reminders. Nothing is scheduled by default.

Course due days follow the LMS in UTC. Personal reminders are independent of automatic course notifications. You can also export a calendar event or copy a private calendar subscription link. Anyone with the link can read the person's events, course titles and dates.

## Course reminders

From a signed-in LMS window, choose **Settings → Notifications**. Enable desktop notifications, select the events and quiet hours, then save. Notifications start off for each site. The app saves your preferences locally.

The app checks the learner course list using the site's own session and LMS identifier. Background checks work with the window closed. These requests are read-only and redirects are disabled.

New enrollments after opt-in, deadlines three days away or tomorrow, and the first day overdue are supported. Due days follow the LMS in UTC. Quiet hours follow this computer's clock. Single-course reminders show the course name when available. Grouped changes show a count. Clicking it rechecks access before opening the course or course list. Use **Remind me later** to pick a new time.

The smoke test uses an isolated loopback site, a stub notification sink and the local settings window. No system notification is sent. Unit tests use a fake clock and scheduler.

## Scope of this draft

- Only bundled local pages have preload scripts. Each page gets its own named actions. The main process checks the sender and frame. Remote windows and lesson frames have no native bridge or Node integration.
- Each site uses a sandboxed, isolated session. Outside sign-in and sign-out, redirects stay on the site. Other web destinations require confirmation before opening in the default browser. Same-site popups reuse the current window.
- Lesson windows follow HTTPS links. The title shows the current host.
- Your LMS and the lesson frames it allows can ask for microphone or camera access. Change LMS choices in **Settings**. In a separate lesson window, only the first outside tool can ask. The question shows its address. Choices are saved separately for each LMS and tool.
- Click a full screen control or focus it and press Enter or Space. Every frame around the lesson must allow full screen. Press Esc to leave.
- Start a download in the LMS or lesson window and choose where to save it. Each window can save one file at a time from its current site. Files stay closed after saving.
- Hosted sign-in and sign-out stay in the same window for up to ten minutes. The title shows the sign-in host until you return to the LMS. For Google, choose another sign-in method.
- Startup at login is optional on installed builds. Automatic updates and public downloads are disabled. The [Test packaging guide](../../docs/desktop-builds.md) covers local installers, portable Windows builds and Mac disk images.
