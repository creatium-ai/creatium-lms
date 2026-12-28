# Desktop Test files

Use **Actions → Desktop Test files → Run workflow**. Select a reviewed branch. Each run keeps separate Windows, Apple silicon and Intel artifacts for 14 days. Compare the files with the SHA-256 list in the same artifact. These checks detect accidental damage. They do not establish a publisher's identity.

For a local build, install the workspace using the repository's Node and pnpm versions. On Windows or macOS run `pnpm --filter @open-lms/desktop package:test`. The timestamped folder under `apps/desktop/dist` contains the files for this machine. Keep these Test files off download pages. They have a separate app ID and profile. Windows may warn about an unknown publisher. macOS may block an internet download.

The workflow installs a fresh copy, starts it with `--sample-lesson`, checks a bundled lesson over loopback in a separate session and quits. Windows also uninstalls it and runs the portable file. The test mode accepts no site address and opens no debugger. Use a clean runner for the installer check.

## Before a signed build

Signing and publication are off. Obtain explicit owner approval for the first signed build and for any release. Use a separate protected release environment with required human review, a restricted release ref and no pull request access. Never add signing settings to the Test workflow or the checkout.

1. Use the release name **Your LMS** and reserve `org.openlms.yourlms` for it. Remove the Test entry point and its sample. Check the app ID, upgrade path, sandbox and fuses before signing.
2. On Windows, confirm the certificate type and publisher. For an exportable Authenticode certificate use the protected settings `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD`. For hardware or cloud signing use the provider's signing service. Require signing, timestamp the app and installer, and verify their signer and trust chain on a clean machine.
3. On macOS use a Developer ID Application identity with `MAC_CSC_LINK` and `MAC_CSC_KEY_PASSWORD`. Enable hardened runtime and review the entitlements. Notarize with `APPLE_API_KEY`, `APPLE_API_KEY_ID` and `APPLE_API_ISSUER`. Staple and verify both disk images. Test Gatekeeper on both chips.
4. Test installation, sign-in, restart, update and removal on fresh machines. Only then prepare signed download metadata for those exact files. Keep the Test workflow independent of the release environment.
