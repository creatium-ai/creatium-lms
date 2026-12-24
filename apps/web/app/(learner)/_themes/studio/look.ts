import { ChartIcon } from '@open-lms/maker-ui';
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
  accountLink: { href: '/analytics', label: 'Analytics', Icon: ChartIcon },
  progressTitle: 'Analytics',
  hasBars: false,
  connectors: { list: `${ui.rows} ${settings.pairs}`, row: ui.row, none: ui.empty },
  assistants: { card: mcp.panel, lead: ui.lead },
};
