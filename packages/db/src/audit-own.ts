import {
  CALENDAR_LINK_DETAILS,
  CALENDAR_LINK_TARGETS,
  type CalendarLinkAudit,
} from './audit-calendar-link.js';
import {
  NOTICE_CHOICES_DETAILS,
  NOTICE_CHOICES_TARGETS,
  type NoticeChoicesAudit,
} from './audit-notice-choices.js';
import {
  OWN_SIGN_IN_DETAILS,
  OWN_SIGN_IN_TARGETS,
  type OwnSignInAudit,
} from './audit-own-sign-in.js';

/**
 * What a person changes of their own account: how they sign in, the link of their calendar, and
 * which notices they get.
 */
export interface OwnAudit extends OwnSignInAudit, CalendarLinkAudit, NoticeChoicesAudit {}

export const OWN_DETAILS = {
  ...OWN_SIGN_IN_DETAILS,
  ...CALENDAR_LINK_DETAILS,
  ...NOTICE_CHOICES_DETAILS,
};
export const OWN_TARGETS = {
  ...OWN_SIGN_IN_TARGETS,
  ...CALENDAR_LINK_TARGETS,
  ...NOTICE_CHOICES_TARGETS,
};
