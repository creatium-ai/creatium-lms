import {
  CALENDAR_LINK_DETAILS,
  CALENDAR_LINK_TARGETS,
  type CalendarLinkAudit,
} from './audit-calendar-link.js';
import {
  OWN_SIGN_IN_DETAILS,
  OWN_SIGN_IN_TARGETS,
  type OwnSignInAudit,
} from './audit-own-sign-in.js';

/** How a person joins, changes their sign-in or links their calendar. */
export interface OwnAudit extends OwnSignInAudit, CalendarLinkAudit {
  'person.joined_by_domain': Record<string, never>;
}

export const OWN_DETAILS = {
  ...OWN_SIGN_IN_DETAILS,
  ...CALENDAR_LINK_DETAILS,
  'person.joined_by_domain': (): Record<string, never> => ({}),
};
export const OWN_TARGETS = {
  ...OWN_SIGN_IN_TARGETS,
  ...CALENDAR_LINK_TARGETS,
  'person.joined_by_domain': 'person',
} as const;
