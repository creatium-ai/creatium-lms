import { type ScormVersionName } from './packages.js';

/** How a lesson that plays a package is done. Nothing in a content package reports: opening it is all. */
export const ruleOfPackage = (version?: ScormVersionName) =>
  version === 'ims' ? ('on_open' as const) : ('content_reports' as const);
