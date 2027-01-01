/** Course changes, followed by the name of the course or company. */
export const COURSE_DID: Readonly<Record<string, string>> = {
  'course.created': 'created',
  'course.updated': 'changed',
  'course.published': 'published',
  'course.unpublished': 'unpublished',
  'course.deleted': 'deleted',
  'course.restored': 'restored',
  'course.deleted_for_good': 'deleted',
  'course.scorm_package_added': 'added a SCORM package to',
  'course.cmi5_package_added': 'added a cmi5 package to',
  'course.modules_changed': 'changed the modules of',
  'course.item_restored': 'brought a lesson back into',
  'course.exported': 'exported',
  'course.backup_downloaded': 'downloaded an automatic file of',
  'course.backup_deleted': 'deleted an automatic file of',
  'course.learners_exported': 'exported the learners of',
  'course.category_renamed': 'renamed a course category of',
};
