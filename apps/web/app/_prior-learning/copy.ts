import { PRIOR_LEARNING_LIMITS, type PriorLearning } from '@open-lms/contracts';

export const PRIOR = {
  title: 'Learning from elsewhere',
  about: 'Certificates you earned outside this LMS. They do not change your skill levels.',
  failed: 'These could not be loaded. Reload to try again.',
  add: 'Add a certificate',
  open: 'Open',
  close: 'Close',
  cancel: 'Cancel',
  save: 'Save',
  saving: 'Saving',
  link: 'Open the link',
  opens: '(opens in a new tab)',
} as const;

const MIB = 1024 ** 2;
const MOST = `${PRIOR_LEARNING_LIMITS.fileBytes / MIB} MB`;

export const FORM = {
  title: 'Certificate',
  titlePlaceholder: 'First aid at work',
  titleWrong: 'Give the name of the certificate.',
  issuer: 'From',
  issuerPlaceholder: 'The school or company that gave it',
  issuerWrong: 'Say who gave it.',
  issuedOn: 'Date',
  issuedOnWrong: 'Choose a day that has been.',
  expiresOn: 'Ends (optional)',
  expiresOnWrong: 'Choose a day after the first one.',
  link: 'Link',
  linkPlaceholder: 'https://',
  linkWrong: 'Give an address that starts with https://',
  file: 'File',
  fileHint: `PDF, PNG or JPEG, up to ${MOST}`,
  noProof: 'Add a link or a file.',
} as const;

export const FILE = {
  add: 'Add a file',
  replace: 'Replace the file',
  type: 'Choose a PDF, PNG or JPEG file.',
  size: `Choose a file of ${MOST} or less.`,
  none: 'Choose a file first.',
  send: 'Save file',
} as const;

export const REMOVE = {
  ask: 'Remove',
  message: 'It goes for good, with its file.',
} as const;
export const removeTitle = (title: string): string => `Remove “${title}”?`;

export const SENT = {
  full: `You can add up to ${PRIOR_LEARNING_LIMITS.items} certificates. Remove one first.`,
  failed: 'That was not saved. Try again.',
  lost: 'The connection was lost. Reload to see whether it was saved.',
  reviewed: 'This was just reviewed, so it stays as it is.',
} as const;

const FILE_REFUSED: Readonly<Record<string, string>> = {
  unsupported_file: FILE.type,
  payload_too_large: 'Your files take too much room together. Remove one first.',
  company_storage_limit: 'This LMS has no room for more files. Tell whoever runs it.',
  conflict: SENT.reviewed,
};
export const fileRefused = (code: string | undefined): string =>
  FILE_REFUSED[code ?? ''] ?? 'The file was not saved. Try again.';

const STATE: Record<PriorLearning['state'], string> = {
  waiting: 'Waiting for review',
  accepted: 'Accepted',
  declined: 'Declined',
};
export const stateText = ({ state, reviewedBy }: PriorLearning): string =>
  reviewedBy === null ? STATE[state] : `${STATE[state]} by ${reviewedBy}`;

const KINDS: Record<NonNullable<PriorLearning['file']>['type'], string> = {
  'application/pdf': 'PDF',
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
};
export const downloadText = ({ type }: NonNullable<PriorLearning['file']>): string =>
  `Download the file (${KINDS[type]})`;
