# Desktop Test files

Use **Actions → Desktop Test files → Run workflow**. Select a reviewed branch. Each run keeps separate Windows, Apple silicon and Intel artifacts for 14 days. Compare the files with the SHA-256 list in the same artifact. These checks detect accidental damage. They do not establish a publisher's identity.

For a local build, install the workspace using the repository's Node and pnpm versions. On Windows or macOS run `pnpm --filter @open-lms/desktop package:test`. The timestamped folder under `apps/desktop/dist` contains the files for this machine. Keep these Test files off download pages. They have a separate app ID and profile. Windows may warn about an unknown publisher. macOS may block an internet download.

The workflow installs a fresh copy, starts it with `--sample-lesson`, checks a bundled lesson over loopback in a separate session and quits. Windows also uninstalls it and runs the portable file. The test mode accepts no site address and opens no debugger. Use a clean runner for the installer check.

## Before a signed build

Signing is off by default. Windows stays unsigned. For a Mac release, follow the [desktop build instructions](../apps/desktop/README.md#build-installers). Keep signing credentials outside this checkout and the Test workflow. Use a protected release environment with human review, a restricted release ref and no pull request access. Obtain owner approval before the first signed build and before any release.

Check the product name, bundle ID, profile, sandbox and fuses. Test installation, sign-in, restart and removal on fresh Apple silicon and Intel Macs. Building the images does not publish them or enable automatic updates.
