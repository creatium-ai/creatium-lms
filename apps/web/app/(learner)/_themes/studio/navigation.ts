import {
  COMMUNITY_PATH,
  LEARNER_HOME,
  MY_COURSES_PATH,
  SETTINGS_PATH,
  SETTINGS_TITLE,
} from '../../_ui/routes';
import { openSection, type MenuItem, type OpenSection } from '../navigation';

/** This theme has Settings in its menu, and opens the progress from the account menu. */
export const ROOM_MENU: readonly MenuItem[] = [
  { section: 'home', label: 'Home', href: LEARNER_HOME },
  { section: 'courses', label: 'Courses', href: MY_COURSES_PATH },
  { section: 'community', label: 'Community', href: COMMUNITY_PATH },
  { section: 'settings', label: SETTINGS_TITLE, href: SETTINGS_PATH },
];

export function openInRoom(pathname: string): OpenSection | null {
  // Where a provider sends the person back to, after a sign-in that Settings started.
  return pathname.startsWith('/connections/')
    ? { section: 'settings', current: 'true' }
    : openSection(pathname, ROOM_MENU);
}
