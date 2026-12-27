# Private company fonts

The local integration uses an isolated database. Both the API and web server require `LMS_COMPANY_FONT_LOCAL=true` and an explicit development or test environment. A production build cannot enable it. The separate `LMS_FONT_PREVIEW` card still keeps files on the device when storage is disabled.

## Local Brand workflow

Select the license checkbox, choose a regular face, inspect the sample and select **Save font**. Cancel discards the preview. Bold and italic choices appear after the regular file has loaded. Each save replaces only the chosen style and uses a separate request from the other Brand changes. Positions 1, 2 and 3 correspond to Regular, Bold and Italic. The remaining storage positions have no web control.

The signed-in admin and learner layouts fetch the file through same-origin handlers. The tab sends its company identifier and the API verifies membership. Files are kept in page memory only. When the company changes, pending reads are canceled and previously registered faces are released. A page uses Inter until the company font has loaded. An open page in another tab picks up a change on reload.

## What a company administrator needs to know

Only upload a font you have a license to use on the web. A signed-in person who can see a page in this font can also retrieve the file their browser receives. A private response and the absence of a download button cannot prevent copying.

Each company can keep up to eight files of up to 2 MiB each. We accept individual WOFF2, WOFF, TTF and OTF files. Use Inter on the sign-in page, in identity-provider screens and in email. Keep it as the fallback for missing characters and failed loads on signed-in pages.

A move to another installation should leave the font files behind. Ask the administrator to confirm the license and upload them again. Keep company fonts out of course archives, sample data, container images and deployment packages. Restrict access to database backups, which can contain these bytes.

## How the isolated routes work

- A caller with `org.manage` can put an octet stream at `/admin/brand/fonts/:slot?licensed=true`. The explicit confirmation is required on every write. The response gives a new version. The slot is an integer from 1 to 8.
- A signed-in member can request `/me/brand/fonts/:slot`. The organization comes from the authenticated principal. There is no listing endpoint. The response carries the verified font type, a version header, same-origin resource policy, no shared cache and no MIME sniffing.
- Removing a file requires `org.manage` and the current version. The database removes the bytes and records the event together. An old browser tab cannot remove a newer replacement.
- The audit trail records who confirmed the license or removed the font, when, and which slot and version. It contains no original filename or font bytes.
- The service checks sizes, required tags, ranges and compressed directory structure. It never expands font data on the server. These checks do not guarantee usable glyphs. The browser must still validate the file before displaying it.

## Before enabling uploads

1. Coordinate a migration number and generate the schema migration. The SQL fixture under `packages/db/src/brand-fonts/__tests__` is for the isolated tests only.
2. Switch the local-only quota calculation to the migrated schema. The operator view and all upload checks must continue to count font bytes once and credit only the replaced slot. The isolated tests cover shared space with the company logo.
3. Verify the move and export policies with a populated font slot. Check isolation, quota, rollback and concurrent replacements against the migrated database.
4. Verify the complete browser, proxy and API path together before any deployment. Check automatic sign-out, changes between companies, expired sessions, fallback metrics and private caching. Keep anonymous pages on Inter. The local UI supports replacement. It does not expose the storage removal endpoint.
