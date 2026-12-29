/** Records of the address a person gave their calendar app say who and when, never the address. */
export interface CalendarLinkAudit {
  'person.calendar_link_made': Record<string, never>;
  'person.calendar_link_renewed': Record<string, never>;
  'person.calendar_link_ended': Record<string, never>;
}

const none = (): Record<string, never> => ({});

export const CALENDAR_LINK_DETAILS = {
  'person.calendar_link_made': none,
  'person.calendar_link_renewed': none,
  'person.calendar_link_ended': none,
};

export const CALENDAR_LINK_TARGETS = {
  'person.calendar_link_made': 'person',
  'person.calendar_link_renewed': 'person',
  'person.calendar_link_ended': 'person',
} as const satisfies Record<keyof CalendarLinkAudit, string>;
