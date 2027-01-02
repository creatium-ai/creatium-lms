import { type SQL, sql } from 'drizzle-orm';
import { type ScormVersionName } from './packages.js';

/** Whether a package was made with H5P, by the column with its version. */
export const isH5p = (version: SQL): SQL<boolean> =>
  sql<boolean>`${version} in ('h5p', 'h5p_silent')`;

/** Nothing in these says when it is completed. */
const SILENT: readonly (ScormVersionName | undefined)[] = ['ims', 'h5p_silent'];

/** How a lesson that plays a package is done. Where nothing in it reports, opening it is all. */
export const ruleOfPackage = (version?: ScormVersionName) =>
  SILENT.includes(version) ? ('on_open' as const) : ('content_reports' as const);

/** What a course or a lesson opens once a package is uploaded to it. Left out for cmi5: its version. */
export const contentOfPackage = <Kind extends 'scorm' | 'cmi5'>(uploaded: {
  kind: Kind;
  scormVersion?: ScormVersionName;
}) => ({
  kind: uploaded.kind,
  contentUrl: null,
  completionRule: ruleOfPackage(uploaded.scormVersion),
});
