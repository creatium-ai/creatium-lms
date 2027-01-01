import { parseManifest, readPackageBody, type PackageBody } from '../shared/package.js';
import { type PackageItem, type ReadManifestOptions } from '../shared/package-types.js';
import {
  type ManifestProblemOf,
  type PackageErrorCode,
  type PackageProblems,
  type PackageWarningCode,
  Problems,
} from '../shared/problems.js';
import { child, type XmlElement } from '../shared/xml.js';

/** What a content package has of its own beside the titles and files every manifest has: nothing. */
type NoSettings = Record<never, never>;

export type ImsItem = PackageItem<NoSettings>;
export type ImsManifest = PackageBody<NoSettings>;
export type ImsManifestProblem = ManifestProblemOf<
  PackageErrorCode | 'not-ims-content',
  PackageWarningCode
>;
export type ImsManifestResult =
  | { ok: true; manifest: ImsManifest; warnings: ImsManifestProblem[] }
  | { ok: false; problems: ImsManifestProblem[] };

const SCHEMA = 'ims content';
const ADL_NAMESPACE = /adlnet\.org|adlcp|adlseq|adlnav|imsss/i;
const SCORM_TYPE = /(^|:)scormtype$/i;

/** SCORM adds to this same format, and says so somewhere in the manifest. */
function saysScorm({ attributes, children }: XmlElement): boolean {
  for (const [name, value] of attributes) {
    if (SCORM_TYPE.test(name) || (name.startsWith('xmlns') && ADL_NAMESPACE.test(value))) {
      return true;
    }
  }
  return children.some(saysScorm);
}

/** A package of another standard names it in its schema. One that names none can be of this. */
function isImsContent(root: XmlElement): boolean {
  const metadata = child(root, 'metadata');
  const schema = (metadata && child(metadata, 'schema')?.text)?.toLowerCase() ?? '';
  return (schema === '' || schema === SCHEMA) && !saysScorm(root);
}

/** The shared reader looks for what only SCORM has, and its absence is no news here. */
const withoutScormType = (problems: PackageProblems): PackageProblems => ({
  error: (...told) => problems.error(...told),
  warning: (code, ...told) => {
    if (code !== 'scormtype-missing' && code !== 'scormtype-invalid') {
      problems.warning(code, ...told);
    }
  },
});

/**
 * Reads the `imsmanifest.xml` of an IMS content package: pages and the menu to them, without
 * anything that tracks. Returns every problem found when the package cannot be used, and only
 * `not-ims-content` for a manifest of SCORM or of another standard.
 */
export function readImsManifest(xml: string, options: ReadManifestOptions = {}): ImsManifestResult {
  const problems = new Problems<PackageErrorCode | 'not-ims-content', PackageWarningCode>();
  const root = parseManifest(xml, options, problems);
  if (root === undefined) {
    return { ok: false, problems: problems.list };
  }
  if (!isImsContent(root)) {
    problems.error('not-ims-content', 'The manifest is not that of an IMS content package.');
    return { ok: false, problems: problems.list };
  }
  const manifest = readPackageBody<NoSettings>(root, withoutScormType(problems), {
    scormType: { name: 'scormtype', namespaces: [] },
    settings: () => ({}),
  });
  return problems.hasErrors
    ? { ok: false, problems: problems.list }
    : { ok: true, manifest, warnings: problems.list };
}
