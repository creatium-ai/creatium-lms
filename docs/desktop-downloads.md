# Desktop downloads

Admins with settings access always see Settings → Desktop app. Learners see it only when the company enables a signed release. Configure the **web server** at runtime after obtaining an approved signed release. Restart the web server after changing the settings.

| Variable                | Value                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| `DESKTOP_DOWNLOADS_URL` | HTTPS directory serving the exact signed files. Omit it or set it to `off` to hide downloads.               |
| `DESKTOP_PUBLIC_KEY`    | Trusted publisher's Ed25519 verification key in base64 DER SPKI form, obtained independently of the mirror. |
| `DESKTOP_RELEASE`       | Contents of the signed release.json envelope from that publisher.                                           |

For Compose, set all three variables in `.env` and recreate the web container. Put the JSON envelope on one line inside single quotes to preserve its double quotes. For Helm, set the same three names under `config` in your values file. Use a quoted string or a YAML block scalar for the envelope. Never put a signing key in these files.

The envelope contains `payload`, base64 UTF-8 JSON, and `signature`, a base64 Ed25519 signature of those decoded bytes. The manifest can set an optional display name in `name` (default Your LMS). It contains a stable three-part `version` and three file objects named `windows`, `apple` and `intel`. Each contains a distinct file name in `name`, its positive size in `bytes` and its lowercase hexadecimal SHA-256 in `sha256`. Only simple names ending in .exe or .dmg are accepted. A missing file entry, invalid signature or bad setting hides the links.

Operators may mirror the three files without changing their names or contents. Verify the publisher's operating system signatures and compare the checksums before making the mirror available. The web server verifies the signed metadata and streams the selected file from that fixed mirror. Serve each file directly, without redirects or compression. The server checks the byte count and SHA-256 as it streams. It sends the final chunk only when both match the manifest. Do not point it at Test builds. Changing this page does not change the installed app's update source.

An admin with company settings access can turn on **Show to learners** for their LMS. It starts off. The page and download route check access on every request. Page links open a company on your account. File links require that company to be open. Responses are private and never cached. Each web process allows three attempts per person in ten minutes across platforms. A transfer has one hour to finish. Hiding the page does not revoke access to a file someone already has or make a public mirror private.

## Connecting the app

Set `LMS_WEB_URL` to the public HTTPS origin. With `COMPANY_ADDRESSES=true`, the home includes the open company's current path, such as `https://learn.example.org/my-school`. Otherwise it is the root, such as `https://learn.example.org/`.

The server puts the company name and encoded home in the download filename. The installer bytes stay the same. Keep the filename intact. If the address is too long for the filename, the server uses the original release name. If the file was renamed or the app needs help connecting, choose **Open the app** on the computer and confirm the address in the app. If the server cannot determine a valid home, it offers the original file without a setup link.

## Emailing the page from a phone

For **Send me the link**, give the API the same three signed-release settings as the web server, configure its outgoing mail and set `LMS_WEB_URL` to the public web origin. Use the same `COMPANY_ADDRESSES` setting on both servers. Missing settings or an unverified account leave **Copy link** available.

The API rechecks page access and sends only the settings page address to the signed-in person's verified email. The message contains no installer or sign-in token. The two pages share a limit of three attempts per sign-in account per hour on each API process, including failed sends. A process restart resets that counter.
