import assert from 'node:assert/strict';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { icon } from '../brand.mjs';

// Preserve the checkout layout for relative font and cover URLs.
const desktop = [
  icon,
  'brand.mjs',
  'chrome/picture.mjs',
  'company-links.mjs',
  'look.mjs',
  'identity.mjs',
  'build-home.mjs',
  'provision.mjs',
  'waiting.html',
  'chrome/status.css',
  'chrome/actions.mjs',
  'chrome/bar.cjs',
  'chrome/bar.css',
  'chrome/bar.html',
  'chrome/bar.js',
  'chrome/bar.mjs',
  'chrome/base.css',
  'chrome/covers.mjs',
  'chrome/frame.mjs',
  'chrome/page.mjs',
  'chrome/settings.css',
  'chrome/settings.js',
  'chrome/site.mjs',
  'chrome/start.mjs',
  'navigation.mjs',
  'background/popover.mjs',
  'background/presentation.mjs',
  'background/settings.mjs',
  'background/restore.mjs',
  'background/track.mjs',
  'quick/windows.mjs',
  'today/dates.mjs',
  'today/size.js',
  'address.mjs',
  'auth.mjs',
  'background/account.mjs',
  'background/company.mjs',
  'background/badge.mjs',
  'background/base.css',
  'background/book-dark.png',
  'background/book-dark@2x.png',
  'background/book-light.png',
  'background/book-light@2x.png',
  'background/desktop.mjs',
  'background/link.mjs',
  'background/links.mjs',
  'background/monitor.mjs',
  'background/notice.cjs',
  'background/notice.css',
  'background/notice.html',
  'background/notice.js',
  'background/notice.mjs',
  'background/notifications.html',
  'background/open.mjs',
  'background/overdue.mjs',
  'background/panels.mjs',
  'background/planner.mjs',
  'background/poll.mjs',
  'background/preferences.cjs',
  'background/preferences.css',
  'background/preferences.html',
  'background/preferences.js',
  'background/preferences.mjs',
  'background/quick.mjs',
  'background/reader.mjs',
  'background/request.mjs',
  'background/schedule.css',
  'background/schedule.html',
  'background/startup.mjs',
  'background/store.mjs',
  'background/times.mjs',
  'background/tray.mjs',
  'calendar/calendar.css',
  'calendar/calendar.html',
  'calendar/calendar.js',
  'calendar/desktop.mjs',
  'calendar/event.mjs',
  'calendar/link.mjs',
  'calendar/time.mjs',
  'downloads.mjs',
  'lessons.mjs',
  'main.mjs',
  'packaging/entry.mjs',
  'packaging/profile.mjs',
  'packaging/sample.mjs',
  'permissions.mjs',
  'permissions/frames.mjs',
  'quick/desktop.mjs',
  'quick/quick.cjs',
  'quick/quick.css',
  'quick/quick.html',
  'quick/quick.js',
  'quick/search.mjs',
  'quick/settings.html',
  'quick/settings.js',
  'quick/settings.mjs',
  'quick/shortcut.mjs',
  'reminders/learner.mjs',
  'reminders/policy.mjs',
  'reminders/settings.js',
  'settings-file.mjs',
  'site-name.mjs',
  'today/today.cjs',
  'today/today.js',
  'tokens.css',
  'unload.mjs',
  'updates/cache.mjs',
  'updates/desktop.mjs',
  'updates/publisher.mjs',
  'updates/rules.mjs',
  'windows.mjs',
];
const photos = 'web/app/admin/(shell)/courses/_cover/photos/';
const appFiles = [
  ...desktop.map((file) => 'desktop/' + file),
  'web/public/assets/site/fonts/inter.woff2',
  'web/public/assets/site/fonts/LICENSE.txt',
  'web/public/entry/sample.html',
  'web/public/entry/sample.webp',
  photos + 'desk-forest.webp',
  photos + 'desk-sunset.webp',
  photos + 'laptop-window.webp',
  photos + 'notebook-window.webp',
  photos + 'phone-notes.webp',
  photos + 'team-table.webp',
  photos + 'two-people-notes.webp',
  photos + 'two-people-plans.webp',
];

const files = [
  ...appFiles.map((file) => 'apps/' + file),
  'packages/contracts/desktop-address.mjs',
  'packages/contracts/desktop.mjs',
];

export async function stage(source, metadata, productName) {
  await mkdir(source, { recursive: true });
  const manifest = {
    name: 'your-lms-test',
    productName,
    description: metadata.description,
    version: metadata.version,
    author: 'Your LMS contributors',
    type: 'module',
    main: 'apps/desktop/packaging/entry.mjs',
  };
  await writeFile(join(source, 'package.json'), JSON.stringify(manifest));
  for (const file of files) {
    await cp(join(import.meta.dirname, '../../..', file), join(source, file));
  }
}

export function checkArchive(archive, asar) {
  const contents = asar
    .listPackage(archive)
    .map((path) => path.slice(1))
    .filter((file) => !asar.statFile(archive, file).files)
    .map((file) => file.replaceAll(sep, '/'));
  assert.deepEqual(contents.sort(), ['package.json', ...files].sort());
}
