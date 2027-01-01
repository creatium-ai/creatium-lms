import { type PackagePage } from '@open-lms/contracts';
import { fileOfHref, type LessonGroup } from '@open-lms/db';
import { scorm } from '@open-lms/standards';
import { readContentPackage } from './content-package.js';
import { H5P_JSON, readH5p } from './h5p.js';
import { type PackageManifest } from './import.js';
import { allScos, lessonGroups, type Sco, type Tree } from './lessons.js';
import { addRules } from './prerequisites.js';
import { type PackageLimits } from './limits.js';
import { refuseManifest } from './manifest-text.js';
import { refuse } from './problems.js';
import { shortTitle } from './title.js';

const MANIFEST = 'imsmanifest.xml';

/** What the SCO's manifest item gives every session. */
export type LaunchSettings =
  | {
      scormVersion: '1.2';
      masteryScore: number | null;
      maxTimeAllowed: string | null;
      timeLimitAction: scorm.TimeLimitAction | null;
      launchData: string | null;
    }
  | ({ scormVersion: '2004' } & scorm.Scorm2004ItemLaunch)
  // Not SCORM at all: an IMS content package, which has a menu and reports nothing.
  | { scormVersion: 'ims'; menu: PackagePage[] }
  // Made with H5P. The silent ones never say that they are completed.
  | { scormVersion: 'h5p' | 'h5p_silent' };

/** One SCO, and the settings its item gives. */
export interface Lesson {
  title: string;
  itemIdentifier: string;
  lessonOrder?: { identifier: string; note?: string; rule?: scorm.Prerequisite };
  /** The SCO's file, as stored: decoded and normalised. */
  launchFile: string;
  /** The launch address inside the package, as the manifest gives it, with its parameters. */
  launchHref: string;
  settings: LaunchSettings;
}

/** What a launch needs from the manifest: the only SCO, or the first of several. */
export interface PackageLaunch extends Lesson {
  warnings: string[];
  /** The selected organization title when the package contains several lessons. */
  packageTitle?: string;
  /** Every lesson, the first one too. Only for a package with more than one. */
  groups?: LessonGroup<Lesson>[];
  otherLaunchFiles?: string[];
  /** The pages of a content package, which is one lesson however many it has. */
  menuFiles?: string[];
}

/** All its lessons, in the order of the manifest. */
export const lessonsIn = ({ groups, ...only }: PackageLaunch): Lesson[] =>
  groups?.flatMap((group) => group.lessons) ?? [only];

type Problem = scorm.ManifestProblem | scorm.Scorm2004ManifestProblem;

const OTHER_VERSION = 'unsupported-schema-version';
const OTHER_SCHEMA = 'unsupported-schema';

function refusedManifest(problems: readonly Problem[], maxLength: number): never {
  const errors = problems.filter((problem) => problem.severity === 'error');
  if (errors.some((problem) => problem.code === OTHER_VERSION)) {
    refuse('scorm_version_unsupported', 'Only SCORM 1.2 and SCORM 2004 packages are supported');
  }
  return refuseManifest(errors, MANIFEST, maxLength);
}

interface Organizations<T> {
  defaultOrganizationId: string;
  organizations: T[];
}

const presented = <T extends { identifier: string }>(manifest: Organizations<T>): T =>
  manifest.organizations.find((org) => org.identifier === manifest.defaultOrganizationId) ??
  manifest.organizations[0];

type Settings<T> = (item: Sco<T>) => LaunchSettings;

const HIDDEN_LEFT_OUT = 'hidden-lesson-left-out';
function launchOf<T extends Tree<T>>(
  organization: { title: string; items: readonly T[] },
  settingsOf: Settings<T>,
  problems: readonly Problem[],
  rules?: (lessons: Lesson[]) => string[],
): PackageLaunch {
  const groups = lessonGroups(organization).map(({ title, lessons }) => ({
    title: title && shortTitle(title),
    lessons: lessons.map((item) => ({
      title: shortTitle(item.title || organization.title),
      itemIdentifier: item.identifier,
      launchFile: fileOfHref(item.launchHref),
      launchHref: item.launchHref,
      settings: settingsOf(item),
    })),
  }));
  const lessons = groups.flatMap((group) => group.lessons);
  const isAnyLeftOut = allScos(organization.items).length > lessons.length;
  const warnings = [
    ...new Set(problems.map(({ code }) => code)),
    ...(isAnyLeftOut ? [HIDDEN_LEFT_OUT] : []),
    ...(rules?.(lessons) ?? []),
  ];
  if (lessons.length === 0) {
    return refuse('no_sco', 'The package has no SCO, so nothing would record progress');
  }
  const [first, ...others] = lessons;
  if (others.length === 0) {
    return { ...first, warnings };
  }
  return {
    ...first,
    warnings,
    packageTitle: shortTitle(organization.title.trim()),
    groups,
    otherLaunchFiles: others.map(({ launchFile }) => launchFile),
  };
}

const settings2004 = (item: scorm.Scorm2004Item): LaunchSettings => ({
  scormVersion: '2004',
  ...scorm.scorm2004ItemLaunchSettings(item),
});

const settings12 = (item: scorm.Scorm12Item): LaunchSettings => ({
  scormVersion: '1.2',
  masteryScore: item.masteryScore,
  maxTimeAllowed: item.maxTimeAllowed,
  timeLimitAction: item.timeLimitAction,
  launchData: item.dataFromLms,
});

function readAs2004(xml: string, maxLength: number): PackageLaunch {
  const result = scorm.readScorm2004Manifest(xml, { maxLength });
  return result.ok
    ? launchOf(presented(result.manifest), settings2004, result.warnings)
    : refusedManifest(result.problems, maxLength);
}

/** A manifest that is not of SCORM 1.2 can be of SCORM 2004 or of a content package. */
function readAsOther(xml: string, problems: readonly Problem[], maxLength: number): PackageLaunch {
  const has = (code: string) => problems.some((problem) => problem.code === code);
  if (has(OTHER_VERSION)) {
    return readAs2004(xml, maxLength);
  }
  const content = has(OTHER_SCHEMA) ? readContentPackage(xml, maxLength) : undefined;
  return content ?? refusedManifest(problems, maxLength);
}

/** Reads the manifest, of either SCORM version or none, and finds the lessons in it. */
function readPackageManifest(xml: string, limits: PackageLimits): PackageLaunch {
  const maxLength = limits.maxManifestLength;
  const result = scorm.readScorm12Manifest(xml, { maxLength });
  if (!result.ok) {
    return readAsOther(xml, result.problems, maxLength);
  }
  const org = presented(result.manifest);
  // One that names no standard reads as SCORM 1.2. Without a SCO it can be a content package.
  const content = allScos(org.items).length === 0 && readContentPackage(xml, maxLength);
  if (content) {
    return content;
  }
  return launchOf(org, settings12, result.warnings, (lessons) => addRules(org.items, lessons));
}

export const SCORM_MANIFEST: PackageManifest<PackageLaunch> = {
  name: MANIFEST,
  read: readPackageManifest,
  other: { name: H5P_JSON, read: readH5p },
};
