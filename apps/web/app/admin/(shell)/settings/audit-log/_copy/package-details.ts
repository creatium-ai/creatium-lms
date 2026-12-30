/** What the audit log says of an uploaded package. */
export const PACKAGE_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  version: ([version]) => `Package version ${version}`,
  scormVersion: ([version]) => `SCORM ${version}`,
  prerequisite: ([result]) =>
    result === 'followed' ? 'Lesson rule followed' : 'Lesson rule not supported',
};
