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
} as const satisfies Readonly<Record<string, Section>>;
