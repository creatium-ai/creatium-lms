const OTHER_FORMATS: Readonly<Record<string, string>> = {
  ims: 'IMS content package',
  h5p: 'Interactive content (H5P)',
  h5p_silent: 'Interactive content (H5P)',
};

/** What the audit log says of an uploaded package. */
export const PACKAGE_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  version: ([version]) => `Package version ${version}`,
  scormVersion: ([version = '']) => OTHER_FORMATS[version] ?? `SCORM ${version}`,
  prerequisite: ([result]) =>
    result === 'followed' ? 'Lesson rule followed' : 'Lesson rule not supported',
};
