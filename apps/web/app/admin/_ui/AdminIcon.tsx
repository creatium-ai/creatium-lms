'use client';

import { createIcon, MakerIcon, type MakerIconComponent } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { AdminIconName, AdminOwnIconName } from '../_menu/menu';

// Glyphs the design system lacks, or draws in a way that misreads at rail size (its gear is a
// ring of rays). Each is one path on the same 24px grid.
const OWN_GLYPHS: Record<AdminOwnIconName, string> = {
  orgTree: 'M9 3h6v4H9z M3 17h6v4H3z M15 17h6v4h-6z M12 7v5 M6 17v-5h12v5',
  cog: 'M10.4 5.2L10.7 2.6L13.3 2.6L13.6 5.2L15.7 6.1L17.7 4.4L19.6 6.3L17.9 8.3L18.8 10.4L21.4 10.7L21.4 13.3L18.8 13.6L17.9 15.7L19.6 17.7L17.7 19.6L15.7 17.9L13.6 18.8L13.3 21.4L10.7 21.4L10.4 18.8L8.3 17.9L6.3 19.6L4.4 17.7L6.1 15.7L5.2 13.6L2.6 13.3L2.6 10.7L5.2 10.4L6.1 8.3L4.4 6.3L6.3 4.4L8.3 6.1z M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0z',
  bars: 'M6 19v-5M12 19V6M18 19v-8',
  bookOpen:
    'M12 6.5C10.5 5 8 4.5 4 4.5v13c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2v-13c-4 0-6.5.5-8 2zM12 6.5v13',
  books: 'M4 5h4v14H4zM8 5h4v14H8zM13.6 6.2l3.8-1.1 3.5 13.4-3.8 1.1z',
  building: 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  signOut: 'M10 5H5v14h5M14 8l4 4-4 4M18 12H9',
  sparkle: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8zM18.5 16v4M16.5 18h4',
  talk: 'M5 5h14v11h-7l-4 3.5V16H5zM9 10.5h.01M12 10.5h.01M15 10.5h.01',
  plug: 'M9 4v5M15 4v5M6.5 9h11v3a5.5 5.5 0 0 1-11 0zM12 17.5V21',
  chip: 'M8 8h8v8H8zM10 4v4M14 4v4M10 16v4M14 16v4M4 10h4M4 14h4M16 10h4M16 14h4',
  openOut: 'M14 5h5v5M19 5l-8 8M10 6H5v13h13v-5',
  help: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9.8 9.7a2.3 2.3 0 1 1 3.3 2.1c-.7.35-1.1.8-1.1 1.6M12 16.2h.01',
  ask: 'M5 5h14v11h-7l-4 3.5V16H5zM9 9h6M9 12h4',
  lifeRing:
    'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6.5 6.5l3.3 3.3M14.2 14.2l3.3 3.3M17.5 6.5l-3.3 3.3M9.8 14.2l-3.3 3.3',
  shieldCheck: 'M12 3L5 6v5.5c0 4.5 3 7.7 7 9c4-1.3 7-4.5 7-9V6zM9 12l2.2 2.2L15 10',
};

const OWN_ICONS = Object.fromEntries(
  Object.entries(OWN_GLYPHS).map(([name, path]) => [name, createIcon(name, path)]),
) as Record<AdminOwnIconName, MakerIconComponent>;

const isOwn = (name: AdminIconName): name is AdminOwnIconName => name in OWN_ICONS;

export function AdminIcon({ name, size }: { name: AdminIconName; size?: number }): JSX.Element {
  if (isOwn(name)) {
    const Own = OWN_ICONS[name];
    return <Own size={size} />;
  }
  return <MakerIcon name={name} size={size} />;
}
