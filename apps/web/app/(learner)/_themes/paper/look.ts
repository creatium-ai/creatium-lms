import { SlidersIcon } from '@open-lms/maker-ui';
import { SETTINGS_PATH, SETTINGS_TITLE } from '../../_ui/routes';
import type { Look } from '../_shared/look';
import accountMenu from './account-menu.module.css';
import analytics from './analytics.module.css';
import coachTalk from './coach-talk.module.css';
import courses from './courses.module.css';
import emptyCard from './empty-card.module.css';
import loading from './loading/loading.module.css';
import mcp from './mcp-connections.module.css';
import person from './person.module.css';
import settings from './settings.module.css';
import shell from './shell.module.css';
import ui from './ui.module.css';

/** How the shared parts look in this theme. */
export const LOOK: Look = {
  ui,
  shell,
  accountMenu,
  person,
  coachTalk,
  emptyCard,
  courses,
  analytics,
  mcp,
  settings,
  loading,
  accountLink: { href: SETTINGS_PATH, label: SETTINGS_TITLE, Icon: SlidersIcon },
  progressTitle: 'Your progress',
  hasBars: true,
  connectors: { list: settings.list, row: settings.app, none: settings.none },
  assistants: { card: `${settings.card} ${settings.about} ${mcp.panel}` },
};
