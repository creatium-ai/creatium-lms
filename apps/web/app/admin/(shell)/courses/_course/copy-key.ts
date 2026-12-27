import { newId } from '../../../../_ui/new-id';

// In the memory of the tab, so that a key is still there when the page was left and opened again.
const keys = new Map<string, string>();

/**
 * The key to ask for a copy of this course with. The API makes one copy for a key, so the same one
 * is used until the person has been told of a copy.
 */
export function copyKeyOf(courseId: string): string {
  const key = keys.get(courseId) ?? newId();
  keys.set(courseId, key);
  return key;
}

/** The person knows what came of it: the next press is for another copy. */
export const forgetCopyKey = (courseId: string): void => {
  keys.delete(courseId);
};
