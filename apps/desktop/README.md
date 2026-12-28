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

## Scope of this draft

- The local chooser alone has a preload script. The main process checks its sender and frame, validates addresses and exposes two named actions. Remote windows and lesson frames have no native bridge or Node integration.
- Each site uses a sandboxed, isolated session. Downloads and permission requests are disabled. Top-level redirects outside the site are blocked. Other web destinations require confirmation before opening in the default browser. Same-site popups reuse the current window.
- Use sites with same-origin sign-in. Company or Google sign-in with a return link requires a separate browser handoff and secure credential storage. There is no native token store in this draft.
- No notifications, calendar access, auto-start, updates or installers. Keep distribution and download links disabled until signed releases are available for the supported systems. This development launcher loads the existing web font and picture directly from the checkout.
