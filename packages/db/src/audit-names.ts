/** What a deletion keeps: the name the thing had at that moment. */
export interface Deleted {
  name: string;
}

// The longest name a course, a learning path, a unit, a group or a field can have.
const MAX_NAME = 200;

/**
 * Only for a course, a learning path, an event, a unit, a group, and a field, a policy or a badge
 * of the company's own. A person's name has no place here.
 */
export function deleted({ name }: Deleted): Deleted {
  if (typeof name !== 'string' || name === '') {
    throw new Error('audit: a deletion is recorded with the name of what was deleted');
  }
  return { name: [...name].slice(0, MAX_NAME).join('') };
}
