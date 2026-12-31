import type { PageDoc, PageVersions } from '@open-lms/contracts';
import { VERSION_COPY as C } from '../../_copy/course-page';

type Dated = PageVersions['versions'][number] & { pageId: string; number?: number };
export type Version = Dated | { pageId: string; id: 'saved'; doc: PageDoc };

/** Number only entries that would show the same date, time and author. */
export function distinguish(versions: Dated[]) {
  const groups = new Map<string, Dated[]>();
  for (const version of versions) {
    const key = versionLabel(version) + '/' + (version.authorName || C.unknown);
    const group = groups.get(key) ?? [];
    group.push(version);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    if (group.length > 1) {
      group.forEach((version, index) => {
        version.number = index + 1;
      });
    }
  }
  return versions;
}

export function restoredMessage(version: Version) {
  return 'doc' in version ? C.savedRestored : C.restored(versionDate(version.writtenAt));
}

export function versionLabel(version: Version | null) {
  if (!version) {
    return C.now;
  }
  if ('doc' in version) {
    return C.saved;
  }
  const date = versionDate(version.writtenAt, true);
  return version.number ? `${date} (${version.number})` : date;
}

function dayOf(date: Date, today: Date, relative: boolean) {
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (relative && date.toDateString() === today.toDateString()) {
    return C.today;
  }
  if (relative && date.toDateString() === yesterday.toDateString()) {
    return C.yesterday;
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
}

export function versionDate(writtenAt: string, relative = false, today = new Date()): string {
  const date = new Date(writtenAt);
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${dayOf(date, today, relative)}, ${time}`;
}
