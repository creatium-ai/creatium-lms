# Desktop downloads on staging

Company administrators with company settings access can open **Settings → Desktop app** even when there is no download. The page says when no build has been set up. A valid [signed release](desktop-downloads.md) takes precedence everywhere. The **Show to learners** setting applies to signed releases only.

## Windows test builds

Test downloads are off by default. Only the dedicated staging deployment supports them. To opt in, the web server must have all of the following settings.

| Variable               | Required value                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| `LMS_DEPLOYMENT_TIER`  | `staging`                                                                                |
| `LMS_WEB_URL`          | `https://staging.example.org`                                                            |
| `DESKTOP_TEST_ORIGIN`  | `https://staging.example.org` (the exact allowed HTTPS origin, without a trailing slash) |
| `DESKTOP_TEST_ENABLED` | `true`                                                                                   |
| `DESKTOP_TEST_FILE`    | Absolute path to a regular, nonempty Windows .exe file up to 1 GiB                       |
| `DESKTOP_TEST_NAME`    | App display name, up to 60 characters                                                    |
| `DESKTOP_TEST_VERSION` | Three numeric parts such as `0.1.0`                                                      |

Replace both example addresses with the same dedicated staging origin. In Compose set these environment variables in your environment file. In Helm use `webUrl` for `LMS_WEB_URL` and put the other six settings under `desktopTest` as strings. Signed release settings belong under `config` for both services.

Mount the verified artifact in a private, read-only directory outside the public web root. Do not expose it from a public mirror. The web server streams the file only through a protected company settings route. Each request checks the same admin permission and staging configuration. The download response is private and cannot be cached. The same [company filename and setup rules](desktop-downloads.md#connecting-the-app) apply. The staging home uses the staging origin and, when enabled, the open company's path. If the name cannot carry that home, the file keeps the name `LMS-Test-<version>.exe`. On a computer, choose **Open the app** and confirm the staging address to connect.

The administrator sees **Test version** and a warning about the unsigned Windows build. Learners cannot see a test download. The test build has no email action or learner visibility switch. To disable it, unset `DESKTOP_TEST_ENABLED` and restart the web service.
