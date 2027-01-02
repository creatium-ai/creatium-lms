/** The words of the learner's card about coach memory. */
export const COPY = {
  title: 'What coaches and roleplays remember',
  on: 'Coaches and roleplays can see your last five lessons with summaries and scores when available, your completed courses and their dates, and when and how often you practiced. Coaches also see your strengths, areas to work on and practice history. Session notes expire after 180 days. Admins cannot see them.',
  off: 'Coaches and roleplays no longer receive your session history through memory.',
  unavailable:
    'Memory is disabled. You can still delete saved session notes before they expire after 180 days.',
  turnOn: 'Turn on',
  turnOff: 'Turn off',
  forget: 'Delete notes',
  turnedOff: 'Turned off. Session notes deleted.',
  turnedOn: 'Turned on.',
  forgotten: 'Deleted your session notes. Your completed courses stay.',
  failed: 'That did not work. Try again in a moment.',
} as const;

export const QUESTIONS = {
  turnOff: {
    title: 'Turn off coach memory?',
    message: 'This deletes your session notes. Your scores and completed courses stay.',
  },
  forget: {
    title: 'Delete your session notes?',
    message: 'Your lesson scores and completed courses stay. You cannot undo this.',
  },
} as const;
