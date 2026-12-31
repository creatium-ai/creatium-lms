# Your LMS for phones

The app keeps a package list of its own: run `pnpm install` here, and once in the repository for the lint rules. From `apps/mobile`, run `pnpm android` or `pnpm ios` (macOS). Use `pnpm start` for later sessions. Use a native build. Expo Go skips the WebView protections. After changing native settings or the pinned WebView, regenerate with `pnpm exec expo prebuild --clean`. The config plugin adapts generated WebView sources for frame navigation, capture, downloads and script isolation.

Set `APP_NAME` (Your LMS), `APP_ICON` (./assets/icon.png) and `APP_ID` (org.openlms.yourlms) before building. Set `LMS_URL` to an HTTPS home before starting Metro or building to show **Use my work email**. Restart Metro after changes.

Open `yourlms://setup?site=https%3A%2F%2Flearn.example%2Fteam-1` or scan that link or the HTTPS home. Links and scans outside the origin set by `LMS_URL` ask before opening, even the first time. The app remembers one LMS after its first page opens and goes straight to it from then on. A small button at the top opens the way to another LMS; the one in use stays until another opens. Sign-in and the learner menu come from the site. Third-party cookies stay off. Android downloads lesson files from the LMS with the learner's cookies. iOS opens supported files in the page.

Run `pnpm test`, `pnpm lint` and `pnpm typecheck`.

## Phone alerts

For Android alerts, a company needs a Firebase project. Set `GOOGLE_SERVICES_JSON` to the path to its `google-services.json` when building the mobile app. Set up the server with a service account key from the same project. Without the file, alerts stay off. The Google Play workflow does not pass the file yet, so a build from there has alerts off. iPhone support comes later; until then an iPhone build leaves the notifications package out.

## What is not there yet

Google sign-in and a company's own sign-in system need a server change. Reminders and app settings come later. On Android, **Download my data** does not save its file yet.
