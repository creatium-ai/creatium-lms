# Desktop Test files

Use **Actions → Desktop Test files → Run workflow**. Select a reviewed branch. Each run keeps separate Windows, Apple silicon and Intel artifacts for 14 days. Compare the files with the SHA-256 list in the same artifact. These checks detect accidental damage. They do not establish a publisher's identity.

For a local build, install the workspace using the repository's Node and pnpm versions. On Windows or macOS run `pnpm --filter @open-lms/desktop package:test`. The timestamped folder under `apps/desktop/dist` contains the files for this machine. Keep these Test files off download pages. They have a separate app ID and profile. Windows may warn about an unknown publisher. macOS may block an internet download.

The workflow installs a fresh copy, starts it with `--sample-lesson`, checks a bundled lesson over loopback in a separate session and quits. Windows also uninstalls it and runs the portable file. The test mode accepts no site address and opens no debugger. Use a clean runner for the installer check.

## Company downloads

The download route can import `downloadName` from `@open-lms/contracts/desktop` (`packages/contracts/desktop.mjs`). Call `downloadName('Acme', 'https://learn.example.org/acme', 'exe')` or use `dmg`. Send this basename in Content-Disposition and keep the original bytes. The readable part is cosmetic. The versioned token encodes the canonical home in base64url and includes a short SHA-256 check for accidental changes. Anyone can rename a file and compute a check. Distribute files only through a trusted LMS page and verify the publisher separately.

If the name is too long or unsupported the function returns `null`. Keep the generic name and offer **Open the app** with `yourlms://setup?site=https%3A%2F%2Flearn.example.org%2Facme`. Use encodeURIComponent on the exact HTTPS home. Every setup link requires confirmation, including links for a saved site. The prompt shows the full host, port and home. New setup inputs reject disguised hosts, including internationalized domains. Existing saved homes keep their original rules.

- Windows Setup leaves its own filename as data for the app to consume once. Installed builds create company shortcuts in the Start menu and on the desktop on launch. Uninstall removes them. Portable builds read PORTABLE_EXECUTABLE_FILE and leave shortcuts and protocol registration alone.
- On Mac, first launch from the mounted image can read its filename if there is no saved site. A copy opened from Applications cannot identify the original disk. Use the setup link there and for a second company. The running Dock icon, menus and windows can change. The signed name in Applications stays fixed.
- The public `/learner-api/companies/{company}/look` response already supplies the name, colors and versioned icon. The app fetches just that company's public icon without cookies or redirects. PNG, JPEG and WebP images up to 600 KiB and 256 pixels per side are redrawn in a sandbox. Each profile keeps its last valid PNG offline. An explicit removal restores the book.

For local testing, set `DESKTOP_LMS_URL` before starting from source or running `package:test`. This sets a Test default before signing. Leave it unset for a common download. The sample always opens its own temporary loopback lesson.

## Before a signed build

Signing and publication are off. Obtain explicit owner approval for the first signed build and for any release. Use a separate protected release environment with required human review, a restricted release ref and no pull request access. Never add signing settings to the Test workflow or the checkout.

1. Use the release name **Your LMS** and reserve `org.openlms.yourlms` for it. Remove the Test entry point and its sample. Check the app ID, upgrade path, sandbox and fuses before signing.
2. On Windows, confirm the certificate type and publisher. For an exportable Authenticode certificate use the protected settings `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD`. For hardware or cloud signing use the provider's signing service. Require signing, timestamp the app and installer, and verify their signer and trust chain on a clean machine.
3. On macOS use a Developer ID Application identity with `MAC_CSC_LINK` and `MAC_CSC_KEY_PASSWORD`. Enable hardened runtime and review the entitlements. Notarize with `APPLE_API_KEY`, `APPLE_API_KEY_ID` and `APPLE_API_ISSUER`. Staple and verify both disk images. Test Gatekeeper on both chips.
4. Test installation, sign-in, restart, update and removal on fresh machines. Only then prepare signed download metadata for those exact files. Keep the Test workflow independent of the release environment.
