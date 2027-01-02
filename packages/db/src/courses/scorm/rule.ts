import { type ScormVersionName } from './packages.js';

/** How a lesson that plays a package is done. Nothing in a content package reports: opening it is all. */
export const ruleOfPackage = (version?: ScormVersionName) =>
  version === 'ims' ? ('on_open' as const) : ('content_reports' as const);

/** What a course or a lesson opens once a package is uploaded to it. Left out for cmi5: its version. */
export const contentOfPackage = <Kind extends 'scorm' | 'cmi5'>(uploaded: {
  kind: Kind;
  scormVersion?: ScormVersionName;
}) => ({
  kind: uploaded.kind,
  contentUrl: null,
  completionRule: ruleOfPackage(uploaded.scormVersion),
});
