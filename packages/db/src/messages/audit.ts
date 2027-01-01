/** Changes to messages between people. A record never says who wrote to whom, or what. */
export interface MessagesAudit {
  'messages.turned_on': Record<string, never>;
  'messages.turned_off': Record<string, never>;
  'messages.reports_read': Record<string, never>;
  'messages.report_closed': Record<string, never>;
}

const none = (): Record<string, never> => ({});

export const MESSAGES_DETAILS = {
  'messages.turned_on': none,
  'messages.turned_off': none,
  'messages.reports_read': none,
  'messages.report_closed': none,
};

const COMPANY = 'organisation';
export const MESSAGES_TARGETS = {
  'messages.turned_on': COMPANY,
  'messages.turned_off': COMPANY,
  'messages.reports_read': COMPANY,
  'messages.report_closed': COMPANY,
} as const;
