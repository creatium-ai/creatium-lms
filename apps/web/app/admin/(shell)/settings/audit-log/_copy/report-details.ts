/** The parts of a saved report that can be changed. */
export const REPORT_FIELDS: Readonly<Record<string, string>> = {
  name: 'name',
  status: 'who it shows',
  unitId: 'team',
  groupId: 'group',
  courseId: 'course',
  fields: 'columns',
  shared: 'whether it is shared',
};
