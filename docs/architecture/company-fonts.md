# Private company fonts

The Brand page preview stays local. This draft exercises the storage routes against an isolated test database. The running LMS does not register them. No production schema or feature switch changes.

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
2. Include the stored bytes in the shared company total and credit the replaced slot in the same transaction. Replace the draft writer's separate sum at that point to avoid counting twice. Test other uploads against the combined limit.
3. Verify the move and export policies with a populated font slot. Check isolation, quota, rollback and concurrent replacements against the migrated database.
4. Register the routes and verify the authenticated web proxy preserves same-origin access, private caching and content types. Connect the existing preview only after these checks. Keep anonymous pages on Inter.
