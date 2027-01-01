import { type Section } from './section.js';

/** What a person made with the progress of others. */
export const REPORT_SECTIONS = {
  saved_reports: {
    title: 'Reports they made',
    columns: [
      ['name', 'Name'],
      ['shared', 'Shared'],
      ['created_at', 'Made'],
    ],
  },
  reports_by_email: {
    title: 'Reports they get by email',
    columns: [
      ['every', 'Every'],
      ['created_at', 'Since'],
    ],
  },
} as const satisfies Readonly<Record<string, Section>>;
