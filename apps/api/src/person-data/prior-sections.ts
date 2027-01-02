import { type Section } from './section.js';

const TITLE = ['title', 'Certificate'] as const;

/** What a person brought from elsewhere. The files themselves are in the JSON. */
export const PRIOR_SECTIONS: Readonly<Record<string, Section>> = {
  learning_from_elsewhere: {
    title: 'Learning from elsewhere',
    columns: [
      TITLE,
      ['issuer', 'From'],
      ['issued_on', 'Issued'],
      ['expires_on', 'Ends'],
      ['state', 'Status'],
    ],
  },
  files_from_elsewhere: {
    title: 'Files of learning from elsewhere',
    columns: [TITLE, ['content_type', 'Kind']],
  },
};
