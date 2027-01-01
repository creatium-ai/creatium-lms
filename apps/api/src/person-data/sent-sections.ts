/** The parts of the page about what the LMS sent. */
export const SENT_SECTIONS = {
  emails: {
    title: 'Emails the LMS sends by itself',
    columns: [
      ['kind', 'About'],
      ['course', 'Course'],
      ['state', 'Status'],
      ['created_at', 'Added'],
      ['ended_at', 'Done'],
    ],
  },
  webhook_ids: {
    title: 'Made-up ids for other systems of the company',
    columns: [
      ['subject', 'Id'],
      ['created_at', 'Added'],
    ],
  },
  webhooks: {
    title: 'Sent to other systems of the company',
    columns: [
      ['event', 'About'],
      ['course_title', 'Course'],
      ['state', 'Status'],
      ['happened_at', 'When'],
      ['ended_at', 'Done'],
    ],
  },
} as const;
