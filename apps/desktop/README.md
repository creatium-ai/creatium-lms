# Your LMS for desktop

A development build for Windows and macOS. The launcher opens the existing LMS website in an Electron window. No new server API or fixed provider is required.

From the repository root, install the workspace dependencies and the Electron runtime for this computer.

```sh
pnpm install --frozen-lockfile
pnpm --filter @open-lms/desktop exec install-electron
pnpm --filter @open-lms/desktop start
```

Enter the site address from your organization, such as `learn.example.org/team`. A bare host uses HTTPS. Include `https://` for single-label intranet hosts. Local development also allows `http://localhost:3000` and loopback IP addresses. Use a site address without credentials, a query or a fragment.

Use **File → Open or switch LMS** (Ctrl+L on Windows, Cmd+L on Mac) to open another site or return to an open window. Each address has a separate in-memory browser session. Closing the last site brings the address screen back. Relaunching the app starts with an empty list.

## Verify

```sh
pnpm --filter @open-lms/desktop test
pnpm --filter @open-lms/desktop lint
pnpm --filter @open-lms/desktop test:desktop
```

The desktop check needs a graphical session and the Electron runtime. It starts an ephemeral loopback server, serves the LMS sample lesson from this repository, and checks navigation, bad addresses, unreachable pages, embedded frames and session isolation. Set `DESKTOP_EVIDENCE` to a folder to save launcher and lesson screenshots.

## Today and next

Choose **File → Today and next** from a signed-in LMS window. The schedule opens on demand and shows overdue and upcoming courses with due dates. Open a course by choosing its title. Use Refresh to see changes. Completed courses and courses without access stay out of the list.

Use **Remind me** to choose a local time for a course. The schedule reopens at that time and highlights the course after checking access again. Use **Change** to edit or remove the reminder. Closing the schedule keeps it set. Closing the LMS, switching companies or signing out clears it. Nothing is scheduled by default.

Course due days follow the LMS in UTC. These personal reminders stay in the app and do not require desktop notifications, a tray icon, a system shortcut or calendar access.

## Course reminders

From a signed-in LMS window, choose **File → Course notifications**. Enable desktop notifications, select the events and quiet hours, then save. Each window starts with reminders off. Preferences last only for that window and sign-in. Turning them off cancels the next check, closes the current reminder and ignores pending results.

The app checks the existing learner course list on save and every 15 minutes. It uses the same-origin learner endpoint and the LMS identifier of the open page. Requests run in the main frame's isolated world. Authentication stays with that window. The network request is read-only and redirects are disabled.

New enrolments after opt-in, deadlines three days away or tomorrow, and the first day overdue are supported. Due days follow the LMS in UTC. Quiet hours follow this computer's clock. One notification groups changes, without course names. Clicking it rechecks access before opening the course or course list. The computer's own notification permissions still apply.

The smoke test uses an isolated loopback site, a stub notification sink and the local settings window. No system notification is sent. Unit tests use a fake clock and scheduler.

## Scope of this draft

- Only the bundled chooser and settings pages have preload scripts. Each page gets its own named actions. The main process checks the sender and frame. Remote windows and lesson frames have no native bridge or Node integration.
- Each site uses a sandboxed, isolated session. Outside sign-in and sign-out, redirects stay on the site. Other web destinations require confirmation before opening in the default browser. Same-site popups reuse the current window.
- Lesson windows follow HTTPS links. The title shows the current host.
- Your LMS and the lesson frames it allows can ask for microphone or camera access. Change LMS choices in **Settings**. In a separate lesson window, only the first outside tool can ask. The question shows its address. Choices are saved separately for each LMS and tool.
- Click a full screen control or focus it and press Enter or Space. Every frame around the lesson must allow full screen. Press Esc to leave.
- Start a download in the LMS or lesson window and choose where to save it. Each window can save one file at a time from its current site. Files stay closed after saving.
- Hosted sign-in and sign-out stay in the same window for up to ten minutes. The title shows the sign-in host until you return to the LMS. For Google, choose another sign-in method.
- Feedback and newly unlocked lessons need a shared event feed. No calendar access, auto-start or updates. Keep distribution and download links disabled until signed releases are available for the supported systems. The [Test packaging guide](../../docs/desktop-builds.md) covers local installers, portable Windows builds and Mac disk images. The packages include the launcher font and picture.
