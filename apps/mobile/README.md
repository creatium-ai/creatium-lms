# Your LMS for phones

The app keeps a package list of its own: run `pnpm install` here, and once in the repository for the lint rules. From `apps/mobile`, run `pnpm android` or `pnpm ios` (macOS). Use `pnpm start` for later sessions. Use a native build. Expo Go skips the WebView protections. After changing native settings or the pinned WebView, regenerate with `pnpm exec expo prebuild --clean`. The config plugin adapts generated WebView sources for frame navigation, capture, downloads and script isolation.

Set `APP_NAME` (Your LMS), `APP_ICON` (./assets/icon.png) and `APP_ID` (org.openlms.yourlms) before building. Set `LMS_URL` to an HTTPS home before starting Metro or building to show **Use my work email**. Restart Metro after changes.

Open `yourlms://setup?site=https%3A%2F%2Flearn.example%2Fharbor` or scan that link or the HTTPS home. A different home requires confirmation. The app remembers one LMS. Sign-in and the learner menu come from the site. Third-party cookies stay off. Browser downloads may require signing in again.

Run `pnpm test`, `pnpm lint` and `pnpm typecheck`. Reminders, notifications and app settings come later.
