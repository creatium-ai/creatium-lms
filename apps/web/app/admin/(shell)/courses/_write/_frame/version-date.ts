import type { PageDoc, PageVersions } from '@open-lms/contracts';
import { VERSION_COPY as C } from '../../_copy/course-page';

export type Version = PageVersions['versions'][number] | { id: 'saved'; doc: PageDoc };

export function restoredMessage(version: Version) {
  return 'doc' in version ? C.savedRestored : C.restored(versionDate(version.writtenAt));
}

export function versionLabel(version: Version | null) {
  if (!version) {
    return C.now;
  }
  return 'doc' in version ? C.saved : versionDate(version.writtenAt, true);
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
