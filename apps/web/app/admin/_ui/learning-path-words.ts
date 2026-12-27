/** What the activity says was done to a learning path. */
export const LEARNING_PATH_DID: Readonly<Record<string, string>> = {
  'learning_path.created': 'created',
  'learning_path.updated': 'changed',
  'learning_path.deleted': 'deleted',
  'learning_path.courses_set': 'changed the courses of',
  'learning_path.assigned': 'assigned',
  'learning_path.assignment_changed': 'changed a due date of',
  'learning_path.unassigned': 'removed an assignment of',
};
