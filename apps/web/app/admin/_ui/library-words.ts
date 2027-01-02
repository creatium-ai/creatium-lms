/** What was done to an item of the library, or to a question of the question bank. */
export const LIBRARY_DID: Readonly<Record<string, string>> = {
  'library_item.created': 'added',
  'library_item.updated': 'changed',
  'library_item.archived': 'archived',
  'library_item.restored': 'restored',
  'question.created': 'added',
  'question.updated': 'changed',
  'question.archived': 'archived',
  'question.restored': 'restored',
};

const inTheLibrary = (): string => 'in the library';
const inTheBank = (): string => 'in the question bank';

/** What follows the name: "added Welcome video to the library". */
export const LIBRARY_AFTER = {
  'library_item.created': () => 'to the library',
  'library_item.updated': inTheLibrary,
  'library_item.archived': inTheLibrary,
  'library_item.restored': inTheLibrary,
  'question.created': () => 'to the question bank',
  'question.updated': inTheBank,
  'question.archived': inTheBank,
  'question.restored': inTheBank,
} as const;
