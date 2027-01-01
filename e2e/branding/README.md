# Branding across learner layouts

Run this suite when changing brand settings, theme selection, learner navigation or color tokens.
It stays outside the regular smoke and journey projects.

## Run from the repository root

After the normal workspace install, build the web app and the API's workspace dependencies.
Use Node and pnpm versions supported by the repo.

```sh
pnpm --filter @open-lms/e2e exec playwright install chromium
pnpm turbo run build --filter=@open-lms/web --filter=@open-lms/api^...
pnpm --filter @open-lms/e2e test:e2e:branding
```

Append `--grep "Default / Atlas"` for one case. Leave ports 32480–32482 free.
Use the configured single worker. Each case replaces the fixture's active organization.
Playwright starts all three servers locally and stops them when the run ends.

## What the test proves

1. A fresh organization starts on Paper when there is no installation override.
   Default Paper checks that untouched state. Room and Atlas change only the layout
   for the default palette. Room is stored as `studio`.
2. For custom colors, the admin selects a layout, sets a primary color and uploads
   a generated SVG mark and two pictures from the web app. Colors and the layout save
   themselves, and Publish saves the rest. Both use the real branding routes. The API test fixture reads the saved color and layout from migrated
   PGlite and checks that a second organization still has no color or layout override.
3. Reload checks the selection in Admin. A learner in the same organization opens
   the course dashboard. Paper shows the active course with modules, Room uses its
   course cards, and Atlas puts the active course and totals above the course list.
4. Each case captures Admin Brand and Home at 1440 × 980, Learner Home at 1440 × 980,
   390 × 844 and 768 × 1024, and Courses at 768 × 1024.

The loopback API fixture uses seeded principals for brand requests. The mock server handles
sign-in identities, course data and other non-brand routes. No shared database or identity
provider is required. This suite does not test live authentication or email delivery.

## Review the evidence

Open the Playwright HTML report after the run. Each case attaches six PNGs and writes
`result.json` beside the originals under `e2e/test-results/branding`. Keep generated
artifacts out of Git. Add colors to `matrix.ts` to exercise more palettes.

The suite checks horizontal overflow, visible broken images, learner logo and background
selection, browser errors and axe color contrast. Check inconclusive text over photos,
gradients and translucent surfaces manually. Passing these checks does not certify
accessibility or pixel-perfect rendering.
