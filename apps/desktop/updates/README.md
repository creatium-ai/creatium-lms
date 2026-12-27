# Desktop updates

Updates are off. `release` in `desktop.mjs` is null. Neither the LMS nor a runtime environment variable can turn them on. A development checkout and the unsigned Test files are ineligible.

After explicit approval for a signed release, a separate reviewed release build must set these public values.

| Setting       | Meaning                                                              |
| ------------- | -------------------------------------------------------------------- |
| `base`        | HTTPS directory with release.json and versioned files. No redirects. |
| `publicKey`   | Base64 DER SPKI for the Ed25519 release authority.                   |
| `certificate` | Uppercase SHA-256 fingerprint of the Windows publisher certificate.  |
| `team`        | Apple developer team ID for the signed disk image and app.           |

The feed uses the same envelope as the desktop download page. `payload` holds the base64 UTF-8 JSON manifest. `signature` is the base64 Ed25519 signature over the exact decoded bytes. The manifest contains a stable three-part `version` and `windows`, `apple` and `intel` objects. Each has a unique `name`, byte count `bytes` and lowercase hexadecimal `sha256`. Keep the signing key offline. Sign only after the native signatures and release tests have passed. Coordinate key rotation with installed clients before changing publishers.

The app first verifies its own identity. It checks a pending file on startup and otherwise checks for updates immediately and every 24 hours. **Later** waits for the next launch. Closing the app never installs a new version. Both staging and installation check the manifest, file and publisher. An inaccessible source, a bad signature or a non-increasing version leaves the current app running.

For Windows, use a per-user NSIS release that supports silent upgrades and restart. For Mac, sign the DMG as well as the notarized app and install in a writable Applications folder. Validate a real upgrade, restart and refused publisher on both platforms before enabling this channel. No release identity or signed fixture is part of these tests.
