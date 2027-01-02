const LEARNER_FIELDS: Readonly<Record<string, string>> = {
  role: 'job role',
  team: 'teams',
  skills: 'skills to work on',
  docs: 'documents',
  tickets: 'support tickets',
};

/** What an assistant may read about a learner, in words. */
export const learnerFields = (fields: string[]): string =>
  fields.length === 0
    ? 'nothing'
    : fields.map((field) => LEARNER_FIELDS[field] ?? field).join(', ');
