import { ScormPackage, UploadedScormItem } from '@open-lms/contracts';
import {
  addScormLessons,
  addScormPackage,
  type AuditActor,
  type Database,
  type LessonGroup,
  type NewScormLesson,
  type ScormPackageRow,
} from '@open-lms/db';
import { type Api } from '../http/route.js';
import { checkH5pPlays } from '../scorm/h5p/taken.js';
import { type ScormContent } from '../scorm/launch.js';
import { type FoundPackage } from '../scorm/package/import.js';
import { type Lesson, type PackageLaunch, SCORM_MANIFEST } from '../scorm/package/manifest.js';
import { refuse } from '../scorm/package/problems.js';
import { iso } from './course-shapes.js';
import { type PackageUpload, type StoredPackage } from './package-import.js';
import { type Place } from './package-place.js';
import { registerPackageUpload, uploadedCourseId } from './package-upload.js';

const toPackage = (row: ScormPackageRow): ScormPackage => ({
  id: row.id,
  courseId: uploadedCourseId(row),
  version: row.version,
  scormVersion: row.scormVersion,
  title: row.title,
  fileCount: row.fileCount,
  totalBytes: row.totalBytes,
  warnings: row.warnings,
  createdAt: iso(row.createdAt),
});

const lessonsOf = (groups: readonly LessonGroup<Lesson>[]): LessonGroup<NewScormLesson>[] =>
  groups.map(({ title, lessons }) => ({
    title,
    lessons: lessons.map(({ settings, launchHref, title: name, lessonOrder }) => ({
      title: name,
      lessonOrder,
      launchHref,
      settings: { ...settings },
    })),
  }));

/** Every lesson has a list of all the files, so a big package can have only so many lessons. */
const MAX_LISTED_FILES = 100_000;

/** What the whole course plays is one lesson. */
export const refuseSeveral = (count: number): never =>
  refuse(
    'multi_sco_unsupported',
    `The package has ${count} lessons, and there is place for one here. Add it to a module of a course, where each lesson becomes an item.`,
  );

export function checkScormLessonFiles(count: number, fileCount: number): void {
  if (count * fileCount > MAX_LISTED_FILES) {
    refuse(
      'too_many_lessons',
      `The package has ${count} lessons and ${fileCount} files, which is too much for one upload. Split it into smaller packages.`,
    );
  }
}

/** Several lessons need a module, where each becomes an item. */
function checkLessons({ launch, fileCount }: FoundPackage<PackageLaunch>, { target }: Place): void {
  const count = 1 + (launch.otherLaunchFiles?.length ?? 0);
  if (count === 1) {
    return;
  }
  if (!target || !('moduleId' in target)) {
    refuseSeveral(count);
  }
  checkScormLessonFiles(count, fileCount);
}

const added = (
  db: Database,
  actor: AuditActor,
  { target, ...stored }: StoredPackage,
  { title, launchHref, settings, warnings, groups, lessonOrder }: PackageLaunch,
  mayRecord = false,
) => {
  const all = { ...stored, scormVersion: settings.scormVersion, warnings };
  if (groups && target && 'moduleId' in target) {
    return addScormLessons(db, actor, {
      ...all,
      moduleId: target.moduleId,
      wasPublished: target.wasPublished,
      groups: lessonsOf(groups),
    });
  }
  return addScormPackage(db, actor, {
    ...all,
    target,
    lessonOrder,
    title,
    launchHref,
    mayRecord,
    settings: { ...settings },
  });
};

const SCORM_UPLOAD: PackageUpload<PackageLaunch, ScormPackageRow, ScormPackage> = {
  kind: 'scorm',
  label: 'SCORM',
  manifest: SCORM_MANIFEST,
  check: checkLessons,
  add: (db, actor, stored, launch) => added(db, actor, stored, launch),
  shape: ScormPackage,
  itemShape: UploadedScormItem,
  toShape: toPackage,
};

/** A lesson fetched from Creatium. Nobody can upload one as this, so its frame may be trusted more. */
export const CREATIUM_LESSON: typeof SCORM_UPLOAD = {
  ...SCORM_UPLOAD,
  add: (db, actor, stored, launch) => added(db, actor, stored, launch, true),
};

export function registerScormPackageRoutes(api: Api, db: () => Database, scorm?: ScormContent) {
  registerPackageUpload(api, db, scorm?.store, {
    ...SCORM_UPLOAD,
    check: (found, place) => {
      checkH5pPlays(found.launch, scorm?.playsH5p);
      checkLessons(found, place);
    },
  });
}
