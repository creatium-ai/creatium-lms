# Your LMS for desktop

A development build for Windows and macOS. The launcher opens the existing LMS website in an Electron window. No new server API or fixed provider is required.

From the repository root, install the workspace dependencies and the Electron runtime for this computer.

```sh
pnpm install --frozen-lockfile
pnpm --filter @open-lms/desktop exec install-electron
pnpm --filter @open-lms/desktop start
```

Enter the site address from your organization, such as `learn.example.org/team`. A bare host uses HTTPS. Include `https://` for single-label intranet hosts. Local development also allows `http://localhost:3000` and loopback IP addresses. Use a site address without credentials, a query or a fragment.

Use **File → Open or switch LMS** (Ctrl+L on Windows, Cmd+L on Mac) to open another site or return to an open window. Each saved address has a separate Chromium profile. Closing its window keeps the session and reminders on this computer. Choose **Settings → Remove** to clear that site's local data, or **Quit** to stop the background app. See [Background settings and email links](background/README.md).

The launcher uses the app's product name. Site labels use the learner tab title, which reflects the server's `LMS_NAME` and company settings. The window title also shows the host. The website supplies its own theme. Local panels use the shared Maker design tokens.

## Verify

```sh
pnpm --filter @open-lms/desktop test
pnpm --filter @open-lms/desktop lint
pnpm --filter @open-lms/desktop typecheck
pnpm --filter @open-lms/desktop test:desktop
```

The desktop check needs a graphical session and the Electron runtime. It starts an ephemeral loopback server, serves the LMS sample lesson from this repository, and checks navigation, bad addresses, unreachable pages, embedded frames and session isolation. Set `DESKTOP_EVIDENCE` to a folder to save launcher and lesson screenshots.

## Build installers

`pnpm --filter @open-lms/desktop package:test` makes unsigned Test files. Use a clean environment without signing settings. Windows builds are always unsigned.

For a Mac release, install a Developer ID Application certificate with its private key in your Mac keychain. Set `APPLE_API_KEY` to the absolute path of the .p8 file and set `APPLE_API_KEY_ID` and `APPLE_API_ISSUER`. Keep these outside the checkout. Run `pnpm --filter @open-lms/desktop package:mac-release` on macOS.

The defaults are `Your LMS` and `org.openlms.yourlms`. To change them, set `DESKTOP_APP_NAME` (letters, numbers, spaces and hyphens) and `DESKTOP_APP_ID` (a lowercase reverse domain). The name determines the profile folder. Test data stays separate. Email links still use `yourlms://`.

The build signs, notarizes and checks the apps and disk images for Apple silicon and Intel. Find both images and `SHA256SUMS` under `apps/desktop/dist/mac-release`. Automatic updates and publishing stay off.

## Today and next

Choose **File → Today and next** from a signed-in LMS window. The schedule opens on demand and shows overdue and upcoming courses with due dates. Open a course by choosing its title. Use Refresh to see changes. Completed courses and courses without access stay out of the list.

Use **Remind me** to choose a local time for a course. Use **Change** to edit or remove the reminder. Closing the window keeps it set. Signing out stops reminders. Nothing is scheduled by default.

Course due days follow the LMS in UTC. Personal reminders are independent of automatic course notifications. You can also export a calendar event or copy a private calendar subscription link. Anyone with the link can read course titles and dates.

## Course reminders

From a signed-in LMS window, choose **File → Course notifications**. Enable desktop notifications, select the events and quiet hours, then save. Notifications start off for each site. The app saves your preferences locally.

The app checks the learner course list using the site's own session and LMS identifier. Background checks work with the window closed. These requests are read-only and redirects are disabled.

New enrollments after opt-in, deadlines three days away or tomorrow, and the first day overdue are supported. Due days follow the LMS in UTC. Quiet hours follow this computer's clock. One notification groups changes, without course names. Clicking it rechecks access before opening the course or course list. The computer's own notification permissions still apply.

The smoke test uses an isolated loopback site, a stub notification sink and the local settings window. No system notification is sent. Unit tests use a fake clock and scheduler.

## Scope of this draft

- Only bundled local pages have preload scripts. Each page gets its own named actions. The main process checks the sender and frame. Remote windows and lesson frames have no native bridge or Node integration.
- Each site uses a sandboxed, isolated session. Outside sign-in and sign-out, redirects stay on the site. Other web destinations require confirmation before opening in the default browser. Same-site popups reuse the current window.
- Lesson windows follow HTTPS links. The title shows the current host.
- Your LMS and the lesson frames it allows can ask for microphone or camera access. Change LMS choices in **Settings**. In a separate lesson window, only the first outside tool can ask. The question shows its address. Choices are saved separately for each LMS and tool.
- Click a full screen control or focus it and press Enter or Space. Every frame around the lesson must allow full screen. Press Esc to leave.
- Start a download in the LMS or lesson window and choose where to save it. Each window can save one file at a time from its current site. Files stay closed after saving.
- Hosted sign-in and sign-out stay in the same window for up to ten minutes. The title shows the sign-in host until you return to the LMS. For Google, choose another sign-in method.
- Startup at login is optional on installed builds. Automatic updates and public downloads are disabled. The [Test packaging guide](../../docs/desktop-builds.md) covers local installers, portable Windows builds and Mac disk images. The packages include the launcher font and picture.
