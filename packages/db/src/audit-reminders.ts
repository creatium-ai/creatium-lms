import { oneOf } from './audit-roles.js';

const ON_OFF = ['on', 'off'] as const;

/** When a company reminds learners of a due date, as it is after the change. */
export interface RemindersChange {
  reminders: (typeof ON_OFF)[number];
  daysBefore: string[];
  daysAfter: string[];
}
export interface RemindersAudit {
  'reminders.changed': RemindersChange;
}

function aDay(day: string): string {
  if (!/^[1-9][0-9]?$/.test(day)) {
    throw new Error('audit: expected a number of days');
  }
  return day;
}

export const REMINDERS_DETAILS = {
  'reminders.changed': ({ reminders, daysBefore, daysAfter }: RemindersChange) => ({
    reminders: oneOf(ON_OFF, reminders, 'on or off'),
    daysBefore: daysBefore.map(aDay),
    daysAfter: daysAfter.map(aDay),
  }),
};

export const REMINDERS_TARGETS = {
  'reminders.changed': 'organisation',
} as const satisfies Record<keyof RemindersAudit, string>;
