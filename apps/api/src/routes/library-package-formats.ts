import { MAX_MODULE_ITEMS, type LibraryPackageKind } from '@open-lms/contracts';
import type { Database, LibraryUpload } from '@open-lms/db';
import { CMI5_MANIFEST } from '../cmi5/course-structure.js';
import type { RawBody } from '../http/raw-body.js';
import { lessonsIn, SCORM_MANIFEST, type PackageLaunch } from '../scorm/package/manifest.js';
import type { FoundPackage } from '../scorm/package/import.js';
import { refuse } from '../scorm/package/problems.js';
import { listedFiles, unpackPackage, type PackageDestination } from './package-import.js';
import { checkScormLessonFiles } from './scorm-packages.js';

function checkLessons({ launch, fileCount }: FoundPackage<PackageLaunch>): void {
  const count = lessonsIn(launch).length;
  if (count > MAX_MODULE_ITEMS) {
    refuse('too_many_lessons', `A library package can have at most ${MAX_MODULE_ITEMS} lessons`);
  }
  checkScormLessonFiles(count, fileCount);
}

export async function unpackLibraryPackage(
  db: Database,
  target: PackageDestination,
  kind: LibraryPackageKind,
  raw: RawBody,
): Promise<LibraryUpload> {
  const storagePrefix = target.prefix;
  if (kind === 'scorm') {
    const { files, launch } = await unpackPackage(
      db,
      target,
      { manifest: SCORM_MANIFEST, check: checkLessons },
      raw,
    );
    return {
      kind,
      title: launch.packageTitle || launch.title,
      storagePrefix,
      files: listedFiles(files),
      entries: lessonsIn(launch).map(({ title, launchHref, settings, lessonOrder }) => ({
        title,
        scormVersion: settings.scormVersion,
        launchHref,
        settings: { ...settings },
        lessonOrder,
        warnings: launch.warnings,
      })),
    };
  }
  const { files, launch } = await unpackPackage(db, target, { manifest: CMI5_MANIFEST }, raw);
  return {
    kind,
    title: launch.title,
    storagePrefix,
    files: listedFiles(files),
    entries: [{ title: launch.title, structure: launch.course, warnings: launch.warnings }],
  };
}
