import type { LibraryItem } from '../../../../_api/library';

export type PackageChoice = Pick<LibraryItem, 'id' | 'title' | 'createdAt'>;

const uploadDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

/** Keep the same reference across pages, even if the selected title is cut short. */
export function packageInfo({ id, createdAt }: PackageChoice, title?: string): string {
  const uploaded = new Date(createdAt);
  const time = uploaded.toISOString().slice(11, 16);
  const reference = '#' + id.slice(-8).toUpperCase();
  const when = `${uploadDate.format(uploaded)}, ${time} UTC`;
  return [reference, title, when].filter(Boolean).join(' · ');
}
